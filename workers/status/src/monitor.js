// Durable Object (stockage SQLite, inclus dans le plan Free) : état courant de chaque service,
// statistiques par jour, incidents, et le détail des dernières 48 h (chaque passage et chaque
// vérification) pour le tracé et les courbes de temps de réponse. Une seule instance (« main »).
import { DurableObject } from "cloudflare:workers";
import { FAILS_BEFORE_ALERT, SERVICES } from "./services.js";
import { parisTime, sha256hex } from "./audience.js";

const HTTP = new Set(SERVICES.filter((s) => !s.type || s.type === "http").map((s) => s.id));

const DAY = 86400000;
const dayOf = (t) => new Date(t).toISOString().slice(0, 10);

// Fréquentation : plafonds pour qu'un robot ne puisse pas épuiser les écritures gratuites du jour
const PER_IP_PER_DAY = 100; // mesures par adresse IP et par jour
const PER_DAY = 3000; // mesures par jour, tous visiteurs confondus
const SESSION_TTL = 180 * DAY;
const toB64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export class Monitor extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS state (
      id TEXT PRIMARY KEY, ok INTEGER NOT NULL, since INTEGER NOT NULL, fails INTEGER NOT NULL DEFAULT 0,
      fail_start INTEGER, last INTEGER, ms INTEGER, detail TEXT, info TEXT)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS daily (
      id TEXT NOT NULL, day TEXT NOT NULL, total INTEGER NOT NULL, up INTEGER NOT NULL, ms INTEGER NOT NULL,
      PRIMARY KEY (id, day))`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS incidents (
      n INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL, start INTEGER NOT NULL, end INTEGER, detail TEXT)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS runs (ts INTEGER PRIMARY KEY, up INTEGER NOT NULL, total INTEGER NOT NULL, ms INTEGER)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS checks (
      id TEXT NOT NULL, ts INTEGER NOT NULL, ok INTEGER NOT NULL, ms INTEGER, PRIMARY KEY (id, ts))`);
    // Fréquentation : totaux par jour (aud), compteurs de la journée par empreinte (seen, vidé chaque
    // jour) et sessions de l'espace privé (empreintes des jetons seulement).
    this.sql.exec(`CREATE TABLE IF NOT EXISTS aud (
      day TEXT NOT NULL, site TEXT NOT NULL, dim TEXT NOT NULL, key TEXT NOT NULL, n INTEGER NOT NULL,
      PRIMARY KEY (day, site, dim, key))`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS seen (day TEXT NOT NULL, h TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day, h))`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS sessions (h TEXT PRIMARY KEY, exp INTEGER NOT NULL)`);
  }

  meta(keys) {
    const out = {};
    for (const k of keys) out[k] = this.sql.exec("SELECT v FROM meta WHERE k = ?", k).toArray()[0]?.v ?? null;
    return out;
  }

  setMeta(values) {
    for (const [k, v] of Object.entries(values)) {
      this.sql.exec("INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v", k, String(v));
    }
  }

  // Enregistre un lot de résultats et renvoie les changements d'état (panne confirmée / rétablissement).
  record(results, now) {
    const day = dayOf(now);
    const events = [];
    for (const r of results) {
      const prev = this.sql.exec("SELECT * FROM state WHERE id = ?", r.id).toArray()[0];
      let ok = prev ? prev.ok : 1;
      let since = prev ? prev.since : now;
      let fails = prev ? prev.fails : 0;
      let failStart = prev ? prev.fail_start : null;

      if (r.ok) {
        if (!ok) {
          const inc = this.sql.exec("SELECT n, start FROM incidents WHERE id = ? AND end IS NULL ORDER BY n DESC LIMIT 1", r.id).toArray()[0];
          if (inc) this.sql.exec("UPDATE incidents SET end = ? WHERE n = ?", now, inc.n);
          events.push({ type: "up", id: r.id, start: inc ? inc.start : since, end: now });
          ok = 1;
          since = now;
        }
        fails = 0;
        failStart = null;
      } else {
        fails += 1;
        if (fails === 1) failStart = now;
        if (ok && fails >= FAILS_BEFORE_ALERT) {
          ok = 0;
          since = failStart;
          this.sql.exec("INSERT INTO incidents (id, start, detail) VALUES (?, ?, ?)", r.id, failStart, r.detail ?? null);
          events.push({ type: "down", id: r.id, start: failStart, detail: r.detail ?? "" });
        }
      }

      this.sql.exec(
        `INSERT INTO state (id, ok, since, fails, fail_start, last, ms, detail, info) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET ok = excluded.ok, since = excluded.since, fails = excluded.fails,
           fail_start = excluded.fail_start, last = excluded.last, ms = excluded.ms, detail = excluded.detail,
           info = COALESCE(excluded.info, state.info)`,
        r.id, ok, since, fails, failStart ?? null, now, r.ms ?? null, r.detail ?? null, r.info ?? null,
      );
      this.sql.exec(
        `INSERT INTO daily (id, day, total, up, ms) VALUES (?, ?, 1, ?, ?)
         ON CONFLICT(id, day) DO UPDATE SET total = total + 1, up = up + excluded.up, ms = ms + excluded.ms`,
        r.id, day, r.ok ? 1 : 0, r.ok ? Math.round(r.ms ?? 0) : 0,
      );
      this.sql.exec("INSERT OR REPLACE INTO checks (id, ts, ok, ms) VALUES (?, ?, ?, ?)", r.id, now, r.ok ? 1 : 0, r.ms == null ? null : Math.round(r.ms));
    }
    // Un passage = une pulsation du tracé : nombre de services joignables et temps de réponse moyen (sites seulement).
    const web = results.filter((r) => r.ok && HTTP.has(r.id) && r.ms != null);
    const ms = web.length ? Math.round(web.reduce((a, r) => a + r.ms, 0) / web.length) : null;
    this.sql.exec("INSERT OR REPLACE INTO runs (ts, up, total, ms) VALUES (?, ?, ?, ?)", now, results.filter((r) => r.ok).length, results.length, ms);
    return events;
  }

  snapshot(now, days = 90) {
    const from = dayOf(now - (days - 1) * DAY);
    const since = now - DAY;
    return {
      state: this.sql.exec("SELECT * FROM state").toArray(),
      daily: this.sql.exec("SELECT id, day, total, up, ms FROM daily WHERE day >= ?", from).toArray(),
      incidents: this.sql.exec("SELECT * FROM incidents ORDER BY n DESC LIMIT 10").toArray(),
      started: this.sql.exec("SELECT MIN(day) AS d FROM daily").toArray()[0]?.d ?? null,
      runs: this.sql.exec("SELECT ts, up, total, ms FROM runs WHERE ts >= ? ORDER BY ts", since).toArray(),
      // Dernières 24 h par tranches de 30 minutes : temps de réponse moyen et échecs
      spark: this.sql.exec(
        "SELECT id, CAST((ts - ?) / 1800000 AS INTEGER) AS b, AVG(CASE WHEN ok = 1 THEN ms END) AS ms, SUM(ok) AS up, COUNT(*) AS n FROM checks WHERE ts >= ? GROUP BY id, b",
        since, since,
      ).toArray(),
    };
  }

  // Bilan hebdomadaire : disponibilité sur 7 jours et incidents de la semaine.
  weekly(now) {
    const from = dayOf(now - 6 * DAY);
    return {
      uptime: this.sql.exec("SELECT id, SUM(total) AS total, SUM(up) AS up FROM daily WHERE day >= ? GROUP BY id", from).toArray(),
      incidents: this.sql.exec("SELECT * FROM incidents WHERE start >= ? ORDER BY start", now - 7 * DAY).toArray(),
    };
  }

  prune(now) {
    this.sql.exec("DELETE FROM daily WHERE day < ?", dayOf(now - 120 * DAY));
    this.sql.exec("DELETE FROM incidents WHERE end IS NOT NULL AND start < ?", now - 365 * DAY);
    this.sql.exec("DELETE FROM runs WHERE ts < ?", now - 2 * DAY);
    this.sql.exec("DELETE FROM checks WHERE ts < ?", now - 2 * DAY);
    // Fréquentation : 13 mois de totaux ; les empreintes et le sel ne survivent pas à leur journée
    const today = parisTime(now).day;
    this.sql.exec("DELETE FROM aud WHERE day < ?", parisTime(now - 395 * DAY).day);
    this.sql.exec("DELETE FROM seen WHERE day < ?", today);
    this.sql.exec("DELETE FROM meta WHERE k LIKE 'salt_%' AND k < ?", `salt_${today}`);
    this.sql.exec("DELETE FROM sessions WHERE exp < ?", now);
  }

  // ---------- Fréquentation ----------

  count(day, site, dim, key, n = 1) {
    this.sql.exec(
      "INSERT INTO aud (day, site, dim, key, n) VALUES (?, ?, ?, ?, ?) ON CONFLICT(day, site, dim, key) DO UPDATE SET n = n + excluded.n",
      day, site, dim, key, n,
    );
  }

  bump(day, h) {
    return this.sql.exec("INSERT INTO seen (day, h, n) VALUES (?, ?, 1) ON CONFLICT(day, h) DO UPDATE SET n = n + 1 RETURNING n", day, h).one().n;
  }

  salt(day) {
    const key = `salt_${day}`;
    let salt = this.meta([key])[key];
    if (!salt) {
      salt = toB64url(crypto.getRandomValues(new Uint8Array(18)));
      this.setMeta({ [key]: salt });
    }
    return salt;
  }

  // Une mesure envoyée par une page. Les visites de Selim connecté ne comptent pas.
  async hit(h, now) {
    if (h.session && (await this.sessionOk(h.session, now))) return "owner";
    const { day, hour } = parisTime(now);
    const salt = this.salt(day);
    if (this.bump(day, "*") > PER_DAY) return "cap";
    if (this.bump(day, `ip|${await sha256hex(`${salt}|${h.ip}`)}`) > PER_IP_PER_DAY) return "cap";
    if (h.kind === "view") {
      const visitor = await sha256hex(`${salt}|${h.ip}|${h.ua}`);
      this.count(day, h.site, "views", "");
      if (this.bump(day, `v|${visitor}|${h.site}`) === 1) this.count(day, h.site, "visitors", "");
      if (this.bump(day, `v|${visitor}`) === 1) this.count(day, "*", "visitors", "");
      const dims = { country: h.country, city: h.city, ref: h.ref, device: h.device, os: h.os, hour, page: h.page };
      for (const [dim, key] of Object.entries(dims)) if (key) this.count(day, h.site, dim, key);
    }
    for (const p of h.pages || []) this.count(day, h.site, "page", p);
    for (const e of h.events || []) this.count(day, h.site, "event", e);
    return "ok";
  }

  // Totaux sur 1, 7 ou 30 jours (journées de Paris), prêts à afficher.
  stats(range, now) {
    // Jours du calendrier de Paris (calcul à midi UTC : pas de jour sauté au changement d'heure)
    const [y, mo, d] = parisTime(now).day.split("-").map(Number);
    const days = Array.from({ length: range }, (_, i) => new Date(Date.UTC(y, mo - 1, d - (range - 1 - i), 12)).toISOString().slice(0, 10));
    const from = days[0];
    const rows = this.sql.exec("SELECT site, dim, key, SUM(n) AS n FROM aud WHERE day >= ? GROUP BY site, dim, key", from).toArray();
    const sum = (filter) => rows.filter(filter).reduce((a, r) => a + r.n, 0);
    const totals = (dim) => {
      const acc = {};
      for (const r of rows) if (r.dim === dim && r.site !== "*") acc[r.key] = (acc[r.key] || 0) + r.n;
      return acc;
    };
    const top = (dim) => Object.entries(totals(dim)).map(([key, n]) => ({ key, n })).sort((a, b) => b.n - a.n).slice(0, 12);
    const sites = [...new Set(rows.filter((r) => r.site !== "*").map((r) => r.site))]
      .map((site) => ({ key: site, views: sum((r) => r.site === site && r.dim === "views"), visitors: sum((r) => r.site === site && r.dim === "visitors") }))
      .filter((s) => s.views || s.visitors)
      .sort((a, b) => b.views - a.views);

    let series;
    if (range === 1) {
      const hours = totals("hour");
      const current = Number(parisTime(now).hour);
      series = Array.from({ length: current + 1 }, (_, h) => ({ key: String(h).padStart(2, "0"), views: hours[String(h).padStart(2, "0")] || 0 }));
    } else {
      const perDay = this.sql.exec("SELECT day, SUM(n) AS n FROM aud WHERE day >= ? AND dim = 'views' GROUP BY day", from).toArray();
      const byDay = Object.fromEntries(perDay.map((r) => [r.day, r.n]));
      series = days.map((d) => ({ key: d, views: byDay[d] || 0 }));
    }

    return {
      range,
      from,
      to: days[days.length - 1],
      views: sum((r) => r.dim === "views"),
      visitors: sum((r) => r.dim === "visitors" && r.site === "*"),
      series,
      sites,
      dims: Object.fromEntries(["country", "city", "ref", "device", "os", "page", "event"].map((d) => [d, top(d)])),
    };
  }

  // ---------- Espace privé : code à 6 chiffres envoyé par mail, puis session de 180 jours ----------

  async loginStart(now) {
    const m = this.meta(["login_sent", "login_day", "login_count"]);
    const { day } = parisTime(now);
    const count = m.login_day === day ? Number(m.login_count) : 0;
    if (now - Number(m.login_sent || 0) < 60000) return { error: "wait" };
    if (count >= 8) return { error: "quota" };
    const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, "0");
    this.setMeta({ login_hash: await sha256hex(`code|${code}`), login_exp: now + 10 * 60000, login_tries: 0, login_sent: now, login_day: day, login_count: count + 1 });
    return { code };
  }

  async loginFinish(code, now) {
    const m = this.meta(["login_hash", "login_exp", "login_tries"]);
    if (!m.login_hash || now > Number(m.login_exp) || Number(m.login_tries) >= 5) return { error: "expired" };
    if ((await sha256hex(`code|${code}`)) !== m.login_hash) {
      this.setMeta({ login_tries: Number(m.login_tries) + 1 });
      return { error: "wrong" };
    }
    this.setMeta({ login_hash: "", login_exp: 0 });
    const token = toB64url(crypto.getRandomValues(new Uint8Array(32)));
    this.sql.exec("INSERT INTO sessions (h, exp) VALUES (?, ?)", await sha256hex(`session|${token}`), now + SESSION_TTL);
    return { token };
  }

  async sessionOk(token, now) {
    if (!token || token.length > 100) return false;
    return this.sql.exec("SELECT 1 FROM sessions WHERE h = ? AND exp > ?", await sha256hex(`session|${token}`), now).toArray().length > 0;
  }

  async logout(token) {
    if (token && token.length <= 100) this.sql.exec("DELETE FROM sessions WHERE h = ?", await sha256hex(`session|${token}`));
  }
}
