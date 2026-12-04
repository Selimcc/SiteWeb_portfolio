// Durable Object (stockage SQLite, inclus dans le plan Free) : état courant de chaque service,
// statistiques par jour, incidents, et le détail des dernières 48 h (chaque passage et chaque
// vérification) pour le tracé et les courbes de temps de réponse. Une seule instance (« main »).
import { DurableObject } from "cloudflare:workers";
import { FAILS_BEFORE_ALERT, SERVICES } from "./services.js";
import { MUSIC, parisTime, sha256hex, splitRoute } from "./audience.js";

const HTTP = new Set(SERVICES.filter((s) => !s.type || s.type === "http").map((s) => s.id));

const DAY = 86400000;
const dayOf = (t) => new Date(t).toISOString().slice(0, 10);

// Fréquentation : plafonds pour qu'un robot ne puisse pas épuiser les écritures gratuites du jour
// (le plan Free en permet 100 000 ; la surveillance des services en utilise environ 10 000)
const PER_IP_PER_DAY = 500; // mesures par adresse IP et par jour (une écoute envoie ses secondes toutes les 15 s)
const WRITES_PER_DAY = 60000; // lignes écrites par jour pour la fréquentation, tous sites confondus
const LIVE_TTL = 40000; // un auditeur sans nouvelle mesure depuis 40 s n'est plus compté « en écoute »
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
    // Auditeurs en cours (en mémoire seulement, perdus quand l'objet se met en veille) : empreinte → fin de validité
    this.live = new Map();
    this.written = 0;
    // Le tableau de bord envoie « ping » pour garder sa connexion : réponse sans réveiller l'objet
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  // ---------- En direct : le tableau de bord connecté reçoit chaque mesure comptée (WebSocket) ----------

  async fetch(req) {
    if ((req.headers.get("upgrade") || "").toLowerCase() !== "websocket") return new Response("WebSocket attendu", { status: 426 });
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1], ["live"]);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  webSocketMessage() {
    // rien à recevoir : le tableau de bord ne fait qu'écouter
  }

  webSocketClose(ws, code) {
    try {
      ws.close(code, "fin");
    } catch {
      // déjà fermé
    }
  }

  broadcast(data) {
    const sockets = this.ctx.getWebSockets("live");
    if (!sockets.length) return;
    const text = JSON.stringify(data);
    for (const ws of sockets) {
      try {
        ws.send(text);
      } catch {
        // connexion perdue : le navigateur se reconnecte seul
      }
    }
  }

  // Auditeurs en cours : [début de l'empreinte du jour, temps restant en ms]. Le tableau de bord garde
  // sa propre liste, ce qui couvre la mise en veille de l'objet entre deux mesures.
  presence(now) {
    const out = [];
    for (const [k, until] of this.live) {
      if (until <= now) this.live.delete(k);
      else out.push([k.slice(0, 12), until - now]);
    }
    return out;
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

  // Les écritures de la mesure en cours sont comptées (this.written) pour le plafond du jour
  wrote(cursor) {
    this.written += cursor.rowsWritten > 0 ? cursor.rowsWritten : 1;
  }

  count(day, site, dim, key, n = 1) {
    this.wrote(this.sql.exec(
      "INSERT INTO aud (day, site, dim, key, n) VALUES (?, ?, ?, ?, ?) ON CONFLICT(day, site, dim, key) DO UPDATE SET n = n + excluded.n",
      day, site, dim, key, n,
    ));
  }

  bump(day, h, n = 1) {
    const cursor = this.sql.exec("INSERT INTO seen (day, h, n) VALUES (?, ?, ?) ON CONFLICT(day, h) DO UPDATE SET n = n + excluded.n RETURNING n", day, h, n);
    const total = cursor.one().n;
    this.wrote(cursor);
    return total;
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
  // Dimensions enregistrées (table aud) : views/visitors par site ; country, city, ref, device, os,
  // hour à l'arrivée ; sv/su/st = vues, visiteurs et secondes par rubrique ; pv/pu/pt = idem par
  // projet, avec p.ref, p.country et p.device (« projet|valeur ») ; event = actions.
  // Site de musique : listeners = auditeurs uniques du jour ; lu = auditeurs par morceau ; lt = secondes
  // écoutées par morceau ; ph = heure des lectures ; l.ref, l.country, l.device = origine des lectures
  // (« morceau|valeur ») ; les lectures et les écoutes jusqu'au bout sont des actions (play:…, done:…).
  async hit(h, now) {
    if (h.session && (await this.sessionOk(h.session, now))) return "owner";
    const { day, hour } = parisTime(now);
    const salt = this.salt(day);
    const ip = `ip|${await sha256hex(`${salt}|${h.ip}`)}`;
    const visitor = await sha256hex(`${salt}|${h.ip}|${h.ua}`);
    // Plus aucune attente jusqu'à la fin : les mesures ne s'entremêlent pas et this.written reste juste.
    // Plafonds lus avant d'écrire, pour qu'une mesure refusée n'écrive rien.
    const used = Object.fromEntries(this.sql.exec("SELECT h, n FROM seen WHERE day = ? AND h IN ('*w', ?)", day, ip).toArray().map((r) => [r.h, r.n]));
    if ((used["*w"] || 0) >= WRITES_PER_DAY || (used[ip] || 0) >= PER_IP_PER_DAY) return "cap";
    this.written = 0;
    this.bump(day, ip);
    const first = (key) => this.bump(day, `${key}|${visitor}`) === 1; // premier passage du jour pour ce visiteur
    const site = h.site;
    // Ce qui est envoyé en direct au tableau de bord : de quoi mettre ses chiffres à jour sans relire la base
    const ev = { s: site, day, h: hour, r: h.ref, c: h.country, dev: h.device };
    if (h.kind === "view") {
      this.count(day, site, "views", "");
      ev.v = 1;
      ev.nv = first(`v|${site}`);
      if (ev.nv) this.count(day, site, "visitors", "");
      if (site !== MUSIC && first("v|*")) this.count(day, "*", "visitors", "");
      const dims = { country: h.country, city: h.city, ref: h.ref, device: h.device, os: h.os, hour };
      for (const [dim, key] of Object.entries(dims)) if (key) this.count(day, site, dim, key);
      if (h.city) ev.city = h.city;
      if (h.os) ev.os = h.os;
    }
    for (const route of h.pages) {
      const { section, project } = splitRoute(route);
      if (project) {
        this.count(day, site, "pv", project);
        if (first(`pv|${site}|${project}`)) this.count(day, site, "pu", project);
        for (const [dim, key] of [["p.ref", h.ref], ["p.country", h.country], ["p.device", h.device]]) {
          if (key) this.count(day, site, dim, `${project}|${key}`);
        }
      } else {
        this.count(day, site, "sv", section);
        if (first(`sv|${site}|${section}`)) this.count(day, site, "su", section);
      }
    }
    for (const [route, seconds] of h.time) {
      const { section, project } = splitRoute(route);
      this.count(day, site, project ? "pt" : "st", project || section, seconds);
    }
    for (const e of h.events) this.count(day, site, "event", e);
    ev.p = [];
    ev.nlt = [];
    ev.d = [];
    ev.a = [];
    for (const e of h.events) {
      const [base, track] = e.split(":");
      if (base !== "play" || !track) {
        if (base === "done") {
          if (track) ev.d.push(track);
        } else if (base !== "play") ev.a.push(base);
        continue;
      }
      ev.p.push(track);
      if (first(`l|${site}`)) {
        this.count(day, site, "listeners", "");
        ev.nl = true;
      }
      if (first(`lu|${site}|${track}`)) {
        this.count(day, site, "lu", track);
        ev.nlt.push(track);
      }
      this.count(day, site, "ph", hour);
      for (const [dim, key] of [["l.ref", h.ref], ["l.country", h.country], ["l.device", h.device]]) {
        if (key) this.count(day, site, dim, `${track}|${key}`);
      }
    }
    for (const [track, seconds] of h.listen || []) this.count(day, site, "lt", track, seconds);
    ev.l = h.listen || [];

    // Site de musique : qui écoute en ce moment (un son lancé ou des secondes reçues, jusqu'au signal de fin)
    if (site === MUSIC) {
      if (h.active === false) {
        this.live.delete(visitor);
        ev.off = visitor.slice(0, 12);
      } else if (ev.p.length || h.active === true) this.live.set(visitor, now + LIVE_TTL);
      ev.live = this.presence(now);
    }
    this.bump(day, "*w", this.written + 1); // + 1 : cette ligne elle-même
    this.broadcast(ev);
    return "ok";
  }

  // Fréquentation sur 1, 7, 30 ou 90 jours (journées de Paris), comparée à la période précédente.
  stats(range, now) {
    // Jours du calendrier de Paris (calcul à midi UTC : pas de jour sauté au changement d'heure)
    const [y, mo, d] = parisTime(now).day.split("-").map(Number);
    const dayAgo = (n) => new Date(Date.UTC(y, mo - 1, d - n, 12)).toISOString().slice(0, 10);
    const days = Array.from({ length: range }, (_, i) => dayAgo(range - 1 - i));
    const from = days[0];
    const to = days[range - 1];
    const totalsBetween = (a, b, only = "") =>
      this.sql.exec(`SELECT site, dim, key, SUM(n) AS n FROM aud WHERE day BETWEEN ? AND ?${only} GROUP BY site, dim, key`, a, b).toArray();
    const rows = totalsBetween(from, to);
    // Comparaison avec la période précédente seulement si elle a été mesurée en entier
    const since = this.sql.exec("SELECT MIN(day) AS d FROM aud WHERE site != ?", MUSIC).toArray()[0]?.d ?? null;
    const compare = range > 1 && since !== null && since <= dayAgo(2 * range - 1);
    const prevRows = compare ? totalsBetween(dayAgo(2 * range - 1), dayAgo(range), " AND dim IN ('views', 'visitors', 'pv', 'event')") : [];

    // Outils de calcul : « site » vide = tous les sites (hors la ligne « * » des visiteurs uniques et hors
    // le site de musique, qui a son propre tableau)
    const pick = (list, dim, site) => list.filter((r) => r.dim === dim && (site ? r.site === site : r.site !== "*" && r.site !== MUSIC));
    const total = (list, dim, site) => pick(list, dim, site).reduce((a, r) => a + r.n, 0);
    const byKey = (list, dim, site) => {
      const acc = {};
      for (const r of pick(list, dim, site)) acc[r.key] = (acc[r.key] || 0) + r.n;
      return acc;
    };
    const ranked = (obj, limit = 12) => Object.entries(obj).map(([key, n]) => ({ key, n })).sort((a, b) => b.n - a.n).slice(0, limit);
    const byProject = (dim) => {
      const acc = {};
      for (const r of pick(rows, dim)) {
        const i = r.key.indexOf("|");
        const id = r.key.slice(0, i);
        const value = r.key.slice(i + 1);
        acc[id] ??= {};
        acc[id][value] = (acc[id][value] || 0) + r.n;
      }
      return acc;
    };
    const kpis = (list) => {
      const ev = byKey(list, "event");
      return {
        visitors: total(list, "visitors", "*"),
        views: total(list, "views"),
        projects: total(list, "pv"),
        cv: ev.cv || 0,
        contacts: (ev.contact || 0) + (ev.linkedin || 0),
        questions: ev.question || 0,
      };
    };

    // Courbe : par heure aujourd'hui, sinon par jour
    let series;
    if (range === 1) {
      const hours = byKey(rows, "hour");
      const current = Number(parisTime(now).hour);
      series = Array.from({ length: current + 1 }, (_, h) => {
        const key = String(h).padStart(2, "0");
        return { key, views: hours[key] || 0 };
      });
    } else {
      const perDay = this.sql.exec(
        "SELECT day, site, dim, SUM(n) AS n FROM aud WHERE day BETWEEN ? AND ? AND dim IN ('views', 'visitors') GROUP BY day, site, dim",
        from, to,
      ).toArray();
      series = days.map((day) => ({
        key: day,
        views: perDay.filter((r) => r.day === day && r.dim === "views" && r.site !== MUSIC).reduce((a, r) => a + r.n, 0),
        visitors: perDay.find((r) => r.day === day && r.dim === "visitors" && r.site === "*")?.n || 0,
      }));
    }

    // Projets du portfolio : consultations, visiteurs, temps passé, démos et code, tendance, origine
    const events = byKey(rows, "event");
    const pv = byKey(rows, "pv");
    const pu = byKey(rows, "pu");
    const pt = byKey(rows, "pt");
    const refs = byProject("p.ref");
    const countries = byProject("p.country");
    const devices = byProject("p.device");
    const perProjectDay = range > 1
      ? this.sql.exec("SELECT day, key, SUM(n) AS n FROM aud WHERE day BETWEEN ? AND ? AND dim = 'pv' AND site != ? GROUP BY day, key", from, to, MUSIC).toArray()
      : [];
    const ids = new Set([...Object.keys(pv), ...Object.keys(pt)]);
    for (const k of Object.keys(events)) {
      const m = k.match(/^(demo|code):(.+)$/);
      if (m) ids.add(m[2]);
    }
    const projects = [...ids]
      .map((id) => ({
        key: id,
        views: pv[id] || 0,
        visitors: pu[id] || 0,
        seconds: pt[id] || 0,
        demo: events[`demo:${id}`] || 0,
        code: events[`code:${id}`] || 0,
        series: days.length > 1 ? days.map((day) => perProjectDay.find((r) => r.day === day && r.key === id)?.n || 0) : [],
        sources: ranked(refs[id] || {}, 5),
        countries: ranked(countries[id] || {}, 5),
        devices: ranked(devices[id] || {}, 3),
      }))
      .sort((a, b) => b.views - a.views || b.seconds - a.seconds);

    // Rubriques du portfolio
    const sv = byKey(rows, "sv", "portfolio");
    const su = byKey(rows, "su", "portfolio");
    const st = byKey(rows, "st", "portfolio");
    const sections = Object.keys({ ...sv, ...st }).map((key) => ({ key, views: sv[key] || 0, visitors: su[key] || 0, seconds: st[key] || 0 }));

    // Actions (les démos et le code sont additionnés sur tous les projets) et types de questions
    const actions = {};
    const questionTypes = {};
    for (const [k, n] of Object.entries(events)) {
      const [base, detail] = k.split(":");
      if (base === "question" && detail) questionTypes[detail] = (questionTypes[detail] || 0) + n;
      else actions[base] = (actions[base] || 0) + n;
    }

    return {
      range,
      from,
      to,
      since,
      kpis: kpis(rows),
      prev: compare ? { from: dayAgo(2 * range - 1), to: dayAgo(range), ...kpis(prevRows) } : null,
      series,
      sites: ["portfolio", "ask", "status"].map((site) => ({ key: site, views: total(rows, "views", site), visitors: total(rows, "visitors", site) })),
      sections,
      projects,
      sources: ranked(byKey(rows, "ref")),
      countries: ranked(byKey(rows, "country")),
      cities: ranked(byKey(rows, "city")),
      devices: ranked(byKey(rows, "device")),
      systems: ranked(byKey(rows, "os")),
      actions: ranked(actions),
      questionTypes: ranked(questionTypes),
    };
  }

  // Site de musique sur 1, 7, 30 ou 90 jours : visites, auditeurs, lectures, temps d'écoute et écoutes
  // jusqu'au bout, par morceau, avec l'origine des écoutes ; comparé à la période précédente.
  music(range, now) {
    const [y, mo, d] = parisTime(now).day.split("-").map(Number);
    const dayAgo = (n) => new Date(Date.UTC(y, mo - 1, d - n, 12)).toISOString().slice(0, 10);
    const days = Array.from({ length: range }, (_, i) => dayAgo(range - 1 - i));
    const from = days[0];
    const to = days[range - 1];
    const between = (a, b) => this.sql.exec("SELECT dim, key, SUM(n) AS n FROM aud WHERE site = ? AND day BETWEEN ? AND ? GROUP BY dim, key", MUSIC, a, b).toArray();
    const rows = between(from, to);
    const since = this.sql.exec("SELECT MIN(day) AS d FROM aud WHERE site = ?", MUSIC).toArray()[0]?.d ?? null;
    const compare = range > 1 && since !== null && since <= dayAgo(2 * range - 1);

    const byKey = (list, dim) => {
      const acc = {};
      for (const r of list) if (r.dim === dim) acc[r.key] = (acc[r.key] || 0) + r.n;
      return acc;
    };
    const total = (list, dim) => list.reduce((a, r) => a + (r.dim === dim ? r.n : 0), 0);
    const ranked = (obj, limit = 12) => Object.entries(obj).map(([key, n]) => ({ key, n })).sort((a, b) => b.n - a.n).slice(0, limit);
    // Actions « play:morceau » → { morceau: n }
    const perTrack = (list, action) => {
      const acc = {};
      for (const [k, n] of Object.entries(byKey(list, "event"))) {
        if (k.startsWith(`${action}:`)) acc[k.slice(action.length + 1)] = (acc[k.slice(action.length + 1)] || 0) + n;
      }
      return acc;
    };
    const sum = (obj) => Object.values(obj).reduce((a, n) => a + n, 0);
    const actionTotal = (list, action) => {
      let n = 0;
      for (const [k, v] of Object.entries(byKey(list, "event"))) if (k === action || k.startsWith(`${action}:`)) n += v;
      return n;
    };
    const kpis = (list) => ({
      visitors: total(list, "visitors"),
      views: total(list, "views"),
      listeners: total(list, "listeners"),
      plays: sum(perTrack(list, "play")),
      seconds: total(list, "lt"),
      done: sum(perTrack(list, "done")),
      shares: actionTotal(list, "share"),
      instagram: actionTotal(list, "instagram") + actionTotal(list, "dm"),
    });

    // Courbe : lectures et visites par heure aujourd'hui, sinon par jour (avec le temps d'écoute)
    let series;
    if (range === 1) {
      const views = byKey(rows, "hour");
      const plays = byKey(rows, "ph");
      const current = Number(parisTime(now).hour);
      series = Array.from({ length: current + 1 }, (_, h) => {
        const key = String(h).padStart(2, "0");
        return { key, views: views[key] || 0, plays: plays[key] || 0 };
      });
    } else {
      const perDay = this.sql.exec(
        "SELECT day, dim, SUM(n) AS n FROM aud WHERE site = ? AND day BETWEEN ? AND ? AND (dim IN ('views', 'visitors', 'lt') OR (dim = 'event' AND key LIKE 'play:%')) GROUP BY day, dim",
        MUSIC, from, to,
      ).toArray();
      const at = (day, dim) => perDay.find((r) => r.day === day && r.dim === dim)?.n || 0;
      series = days.map((day) => ({ key: day, views: at(day, "views"), visitors: at(day, "visitors"), plays: at(day, "event"), seconds: at(day, "lt") }));
    }

    // Morceaux : lectures, auditeurs, temps écouté, écoutes jusqu'au bout, tendance et origine des lectures
    const plays = perTrack(rows, "play");
    const done = perTrack(rows, "done");
    const lu = byKey(rows, "lu");
    const lt = byKey(rows, "lt");
    const split = (dim) => {
      const acc = {};
      for (const r of rows) {
        if (r.dim !== dim) continue;
        const i = r.key.indexOf("|");
        const id = r.key.slice(0, i);
        acc[id] ??= {};
        acc[id][r.key.slice(i + 1)] = (acc[id][r.key.slice(i + 1)] || 0) + r.n;
      }
      return acc;
    };
    const refs = split("l.ref");
    const countries = split("l.country");
    const devices = split("l.device");
    const perTrackDay = range > 1
      ? this.sql.exec("SELECT day, key, SUM(n) AS n FROM aud WHERE site = ? AND day BETWEEN ? AND ? AND dim = 'event' AND key LIKE 'play:%' GROUP BY day, key", MUSIC, from, to).toArray()
      : [];
    const tracks = [...new Set([...Object.keys(plays), ...Object.keys(lt)])]
      .map((id) => ({
        key: id,
        plays: plays[id] || 0,
        listeners: lu[id] || 0,
        seconds: lt[id] || 0,
        done: done[id] || 0,
        series: days.length > 1 ? days.map((day) => perTrackDay.find((r) => r.day === day && r.key === `play:${id}`)?.n || 0) : [],
        sources: ranked(refs[id] || {}, 5),
        countries: ranked(countries[id] || {}, 5),
        devices: ranked(devices[id] || {}, 3),
      }))
      .sort((a, b) => b.plays - a.plays || b.seconds - a.seconds);

    // Heures des lectures (journées de Paris) et actions autres que les lectures
    const ph = byKey(rows, "ph");
    const hours = Array.from({ length: 24 }, (_, h) => ph[String(h).padStart(2, "0")] || 0);
    const actions = {};
    for (const [k, n] of Object.entries(byKey(rows, "event"))) {
      const base = k.split(":")[0];
      if (base !== "play" && base !== "done") actions[base] = (actions[base] || 0) + n;
    }

    return {
      range,
      from,
      to,
      since,
      kpis: kpis(rows),
      prev: compare ? { from: dayAgo(2 * range - 1), to: dayAgo(range), ...kpis(between(dayAgo(2 * range - 1), dayAgo(range))) } : null,
      series,
      tracks,
      hours,
      sources: ranked(byKey(rows, "ref")),
      countries: ranked(byKey(rows, "country")),
      cities: ranked(byKey(rows, "city")),
      devices: ranked(byKey(rows, "device")),
      systems: ranked(byKey(rows, "os")),
      actions: ranked(actions),
      live: this.presence(now),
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
