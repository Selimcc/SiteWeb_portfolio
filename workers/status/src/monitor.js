// Durable Object (stockage SQLite, inclus dans le plan Free) : état courant de chaque service,
// statistiques par jour et incidents. Une seule instance (« main ») suffit.
import { DurableObject } from "cloudflare:workers";
import { FAILS_BEFORE_ALERT } from "./services.js";

const DAY = 86400000;
const dayOf = (t) => new Date(t).toISOString().slice(0, 10);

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
    }
    return events;
  }

  snapshot(now, days = 30) {
    const from = dayOf(now - (days - 1) * DAY);
    return {
      state: this.sql.exec("SELECT * FROM state").toArray(),
      daily: this.sql.exec("SELECT id, day, total, up, ms FROM daily WHERE day >= ?", from).toArray(),
      incidents: this.sql.exec("SELECT * FROM incidents ORDER BY n DESC LIMIT 8").toArray(),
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
  }
}
