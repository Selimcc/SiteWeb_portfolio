// Monitor de selim.ovh : vérifie tous les projets toutes les 10 minutes, envoie un mail en cas de panne,
// de rétablissement ou d'expiration proche du domaine, et publie la page status.selim.ovh.
import { Monitor } from "./monitor.js";
import { SERVICES, DOMAIN_REMINDERS } from "./services.js";
import { runCheck } from "./checks.js";
import { sendMail, layout, esc } from "./mail.js";
import { summarize, renderPage, favicon, SCRIPT } from "./page.js";
import { appFile } from "./app.js";
import { SITES, isBot, device, os, source, parseHit } from "./audience.js";
import inter from "./fonts/inter.woff2"; // police du portfolio, servie par le Worker (la page ne dépend d'aucun autre site)

export { Monitor };

const PAGE = "https://status.selim.ovh";
const HOUR = 3600000;
const byId = Object.fromEntries(SERVICES.map((s) => [s.id, s]));
const monitor = (env) => env.MONITOR.get(env.MONITOR.idFromName("main"));
const fmt = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Paris" });

function duration(ms) {
  const m = Math.max(1, Math.round(ms / 60000));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h < 48) return r ? `${h} h ${r} min` : `${h} h`;
  return `${Math.round(h / 24)} j`;
}

// Jour, heure et semaine à l'heure de Paris (pour le bilan du lundi matin).
function paris(now) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit" })
      .formatToParts(new Date(now))
      .map((x) => [x.type, x.value]),
  );
  return { weekday: p.weekday, hour: Number(p.hour), minute: Number(p.minute), date: `${p.year}-${p.month}-${p.day}` };
}

async function alert(env, ev) {
  const s = byId[ev.id];
  if (!s) return;
  if (ev.type === "down") {
    const lines = [
      `<strong>${esc(s.name)}</strong> ne répond plus correctement depuis le ${esc(fmt.format(new Date(ev.start)))}.`,
      `Détail : ${esc(ev.detail || "inconnu")}`,
      s.url ? `Adresse vérifiée : <a href="${esc(s.url)}">${esc(s.url)}</a>` : "",
      "Tu recevras un autre mail dès que le service sera rétabli.",
    ].filter(Boolean);
    await sendMail(env, {
      subject: `Panne : ${s.name}`,
      text: `${s.name} ne répond plus correctement depuis le ${fmt.format(new Date(ev.start))}.\nDétail : ${ev.detail || "inconnu"}\n${s.url || ""}\n\n${PAGE}`,
      html: layout(`Panne : ${s.name}`, lines, PAGE),
    });
  } else {
    const d = duration(ev.end - ev.start);
    await sendMail(env, {
      subject: `Rétabli : ${s.name} (panne de ${d})`,
      text: `${s.name} est de nouveau en ligne. La panne a duré ${d} (depuis le ${fmt.format(new Date(ev.start))}).\n\n${PAGE}`,
      html: layout(`Rétabli : ${s.name}`, [`<strong>${esc(s.name)}</strong> est de nouveau en ligne.`, `La panne a duré ${esc(d)}, depuis le ${esc(fmt.format(new Date(ev.start)))}.`], PAGE),
    });
  }
}

async function domainReminder(env, m, r) {
  if (r.days == null || !r.expiry) return;
  const threshold = DOMAIN_REMINDERS.filter((d) => r.days <= d).sort((a, b) => a - b)[0];
  if (threshold === undefined) return;
  const key = `remind_${r.expiry.slice(0, 10)}_${threshold}`;
  if ((await m.meta([key]))[key]) return;
  const s = byId[r.id];
  const ok = await sendMail(env, {
    subject: `${s.domain} expire dans ${r.days} jour${r.days > 1 ? "s" : ""}`,
    text: `Le nom de domaine ${s.domain} ${r.info}.\nRenouvelle-le dans l'espace client OVH (Noms de domaine > ${s.domain} > Renouveler), ou active le renouvellement automatique.\n\n${PAGE}`,
    html: layout(`${s.domain} expire dans ${r.days} jour${r.days > 1 ? "s" : ""}`, [
      `Le nom de domaine <strong>${esc(s.domain)}</strong> ${esc(r.info)}.`,
      "S'il expire, le portfolio, les mails contact@ et Ask Selim tombent en même temps.",
      "Renouvelle-le dans l'espace client OVH, ou active le renouvellement automatique pour ne plus y penser.",
    ], PAGE),
  });
  if (ok) await m.setMeta({ [key]: Date.now() });
}

async function hello(env, results) {
  const list = results
    .map((r) => `${r.ok ? "OK" : "À surveiller"} · ${byId[r.id]?.name || r.id}${r.info ? ` (${r.info})` : ""}`)
    .join("\n");
  return sendMail(env, {
    subject: "Le monitor de selim.ovh est en ligne",
    text: `Le monitor vérifie désormais ${SERVICES.length} services toutes les 10 minutes.\n\n${list}\n\nTu recevras un mail en cas de panne, au rétablissement, avant l'expiration du domaine, et un bilan chaque lundi matin.\n\n${PAGE}`,
    html: layout("Le monitor est en ligne", [
      `Je vérifie désormais <strong>${SERVICES.length} services</strong> toutes les 10 minutes :`,
      results.map((r) => `${r.ok ? "🟢" : "🟠"} ${esc(byId[r.id]?.name || r.id)}${r.info ? ` <span style="color:#64748B">(${esc(r.info)})</span>` : ""}`).join("<br>"),
      "Tu recevras un mail en cas de panne, au rétablissement, avant l'expiration du domaine, et un bilan chaque lundi matin.",
    ], PAGE),
  });
}

async function weeklyDigest(env, m, now) {
  const w = await m.weekly(now);
  const rows = SERVICES.map((s) => {
    const u = w.uptime.find((x) => x.id === s.id);
    const pct = u && u.total ? Math.round((u.up / u.total) * 1000) / 10 : null;
    return { name: s.name, pct };
  });
  const incidents = w.incidents.map((i) => `${byId[i.id]?.name || i.id} : ${fmt.format(new Date(i.start))}${i.end ? `, ${duration(i.end - i.start)}` : ", en cours"}`);
  const fmtPct = (p) => (p === null ? "pas de données" : `${String(p).replace(".", ",")} %`);
  return sendMail(env, {
    subject: `Bilan de la semaine : ${incidents.length ? `${incidents.length} incident${incidents.length > 1 ? "s" : ""}` : "aucun incident"}`,
    text: `Disponibilité sur 7 jours :\n${rows.map((r) => `- ${r.name} : ${fmtPct(r.pct)}`).join("\n")}\n\nIncidents :\n${incidents.length ? incidents.join("\n") : "aucun"}\n\n${PAGE}`,
    html: layout("Bilan de la semaine", [
      "Disponibilité sur les 7 derniers jours :",
      rows.map((r) => `${esc(r.name)} : <strong>${fmtPct(r.pct)}</strong>`).join("<br>"),
      incidents.length ? `Incidents :<br>${incidents.map(esc).join("<br>")}` : "Aucun incident cette semaine.",
    ], PAGE),
  });
}

async function runAll(env, now) {
  const m = monitor(env);
  const meta = await m.meta(["domain_at", "hello", "digest_day", "pruned_day"]);
  const domainDue = !meta.domain_at || now - Number(meta.domain_at) > 6 * HOUR;
  const due = SERVICES.filter((s) => s.type !== "domain" || domainDue);
  const results = await Promise.all(due.map(runCheck));
  const events = await m.record(results, now);
  for (const ev of events) await alert(env, ev);

  const updates = {};
  const dom = results.find((r) => byId[r.id]?.type === "domain");
  if (dom?.ok && dom.days != null) {
    updates.domain_at = now; // sinon on réessaie au prochain passage
    await domainReminder(env, m, dom);
  }
  if (!meta.hello && (await hello(env, results))) updates.hello = now;

  const p = paris(now);
  if (p.weekday === "Mon" && p.hour === 8 && meta.digest_day !== p.date) {
    if (await weeklyDigest(env, m, now)) updates.digest_day = p.date;
  }
  if (meta.pruned_day !== p.date) {
    await m.prune(now);
    updates.pruned_day = p.date;
  }
  if (Object.keys(updates).length) await m.setMeta(updates);
  return { results, events };
}

async function status(env, now) {
  return summarize(await monitor(env).snapshot(now), now);
}

// Empreinte du script de la page pour la CSP (calculée une fois par instance).
let scriptHash;
async function scriptCsp() {
  if (!scriptHash) {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(SCRIPT));
    scriptHash = btoa(String.fromCharCode(...new Uint8Array(digest)));
  }
  return `'sha256-${scriptHash}'`;
}

const json = (data, headers = {}, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", ...headers } });

// Morceaux en ligne sur le site de musique (titre, style, durée, pochette), lus sur son site.json.
const MUSIC_SITE = "https://miles.selim.ovh";
async function musicCatalog() {
  try {
    const res = await fetch(`${MUSIC_SITE}/site.json`, { cf: { cacheTtl: 300, cacheEverything: true }, signal: AbortSignal.timeout(4000) });
    if (!res.ok) return [];
    const site = await res.json();
    return (site.sons || []).map((s) => ({
      id: String(s.id || ""),
      title: String(s.titre || s.id || ""),
      style: String(s.style || ""),
      bpm: Number(s.bpm) || null,
      duration: Number(s.duree) || null,
      cover: s.pochette ? `${MUSIC_SITE}/${String(s.pochette).replace(/^\/+/, "")}` : null,
    }));
  } catch {
    return [];
  }
}

// ---------- Fréquentation et espace privé (/app/api/…) ----------
const SESSION = "__Host-statut"; // jeton de session, illisible par la page
const FLAG = "__Host-statut-ui"; // indique seulement à la page qu'il faut charger l'espace privé
const NO_STORE = { "cache-control": "no-store" };
const cookie = (req, name) =>
  (req.headers.get("cookie") || "").split(/;\s*/).find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1) || null;
const cookies = (token, maxAge) => [
  `${SESSION}=${token}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${maxAge}`,
  `${FLAG}=1; Path=/; Secure; SameSite=Strict; Max-Age=${maxAge}`,
];

async function loginMail(env, code) {
  return sendMail(env, {
    subject: `Code de connexion : ${code}`,
    text: `Ton code pour l'espace Fréquentation de la page de statut : ${code}\nIl reste valable 10 minutes.\n\nSi ce n'est pas toi, ignore ce mail : sans ce code, personne ne peut se connecter.`,
    html: layout("Ton code de connexion", [
      `<span style="font-size:28px;font-weight:700;letter-spacing:.18em;color:#0F172A">${esc(code)}</span>`,
      "Il reste valable 10 minutes, pour l'espace Fréquentation de la page de statut.",
      "Si ce n'est pas toi, ignore ce mail : sans ce code, personne ne peut se connecter.",
    ], PAGE),
  });
}

async function api(req, env, url, now) {
  const m = monitor(env);
  const route = url.pathname.slice("/app/api/".length);

  // Mesure envoyée par une page (navigator.sendBeacon) : réponse vide, rien n'est renvoyé au visiteur
  if (route === "hit" && req.method === "POST") {
    const site = SITES[req.headers.get("origin")];
    const ua = req.headers.get("user-agent") || "";
    const hit = site && !isBot(ua) ? parseHit(await req.text()) : null;
    if (hit) {
      const cf = req.cf || {};
      const view = hit.kind === "view";
      await m.hit({
        ...hit,
        site,
        ip: req.headers.get("cf-connecting-ip") || "",
        ua,
        // pays, provenance et appareil servent aussi au détail par projet et par morceau ; ville et système à l'arrivée seulement
        country: cf.country || "XX",
        ref: source(hit.referrer, site),
        device: device(ua),
        city: view && cf.city ? `${cf.country || "XX"}|${String(cf.city).slice(0, 60)}` : null,
        os: view ? os(ua) : null,
        session: cookie(req, SESSION),
      }, now);
    }
    return new Response(null, { status: 204, headers: NO_STORE });
  }

  // En direct : WebSocket ouvert par le tableau de bord (même origine, session valide), relayé au Durable Object
  if (route === "live" && req.method === "GET") {
    if ((req.headers.get("upgrade") || "").toLowerCase() !== "websocket") return json({ error: "websocket" }, NO_STORE, 426);
    if (req.headers.get("origin") !== url.origin) return json({ error: "origin" }, NO_STORE, 403);
    if (!(await m.sessionOk(cookie(req, SESSION), now))) return json({ error: "login" }, NO_STORE, 401);
    return m.fetch(req);
  }

  // Espace privé : requêtes de la page elle-même uniquement (protection CSRF), jamais mises en cache
  if (req.method === "POST" && req.headers.get("origin") !== url.origin) return json({ error: "origin" }, NO_STORE, 403);

  if (route === "login" && req.method === "POST") {
    const body = await req.json().catch(() => ({}));
    if (body.action === "send") {
      const r = await m.loginStart(now);
      if (r.error) return json(r, NO_STORE, 429);
      return (await loginMail(env, r.code)) ? json({ ok: true }, NO_STORE) : json({ error: "mail" }, NO_STORE, 502);
    }
    if (body.action === "verify") {
      const r = await m.loginFinish(String(body.code || "").replace(/\D/g, "").slice(0, 6), now);
      if (r.error) return json(r, NO_STORE, 401);
      const headers = new Headers({ "content-type": "application/json; charset=utf-8", ...NO_STORE });
      for (const c of cookies(r.token, 180 * 86400)) headers.append("set-cookie", c);
      return new Response(JSON.stringify({ ok: true }), { headers });
    }
    return json({ error: "action" }, NO_STORE, 400);
  }

  if (route === "logout" && req.method === "POST") {
    await m.logout(cookie(req, SESSION));
    const headers = new Headers({ "content-type": "application/json; charset=utf-8", ...NO_STORE });
    for (const c of cookies("", 0)) headers.append("set-cookie", c);
    return new Response(JSON.stringify({ ok: true }), { headers });
  }

  if (route === "stats" && req.method === "GET") {
    if (!(await m.sessionOk(cookie(req, SESSION), now))) return json({ error: "login" }, NO_STORE, 401);
    const asked = Number(url.searchParams.get("range"));
    const range = [1, 7, 30, 90].includes(asked) ? asked : 7;
    if (url.searchParams.get("site") === "musique") {
      const [stats, catalog] = await Promise.all([m.music(range, now), musicCatalog()]);
      return json({ ...stats, catalog }, NO_STORE);
    }
    return json(await m.stats(range, now), NO_STORE);
  }

  return json({ error: "introuvable" }, NO_STORE, 404);
}

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(runAll(env, event.scheduledTime).catch((e) => console.error("Échec du cycle de vérification :", e)));
  },

  // Une nouvelle route doit aussi être ajoutée à la règle WAF « pages et méthodes connues » de la zone
  // selim.ovh (Security → Security rules), sinon Cloudflare la bloque avant le Worker.
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const now = Date.now();
    if (url.pathname.startsWith("/app/api/")) return api(req, env, url, now);
    if (req.method !== "GET" && req.method !== "HEAD") return new Response("Méthode non autorisée", { status: 405 });

    if (url.pathname === "/api/health") return json({ ok: true });
    if (url.pathname.startsWith("/app/")) return appFile(url.pathname) || new Response("Introuvable", { status: 404 });
    if (url.pathname === "/favicon.svg") {
      return new Response(favicon(url.searchParams.get("s")), { headers: { "content-type": "image/svg+xml", "cache-control": "public, max-age=86400" } });
    }
    if (url.pathname === "/inter.woff2") {
      return new Response(inter, { headers: { "content-type": "font/woff2", "cache-control": "public, max-age=31536000, immutable", "access-control-allow-origin": "*" } });
    }
    if (url.pathname === "/robots.txt") return new Response("User-agent: *\nAllow: /\n", { headers: { "content-type": "text/plain" } });

    if (url.pathname === "/api/status") {
      const data = await status(env, now);
      return json(data, { "access-control-allow-origin": "*", "cache-control": "public, max-age=60" });
    }

    if (url.pathname === "/") {
      const cache = caches.default;
      const key = new Request(url.origin + "/", { method: "GET" });
      const hit = await cache.match(key);
      if (hit) return hit;
      const res = new Response(renderPage(await status(env, now), now, SCRIPT), {
        headers: {
          "content-type": "text/html; charset=utf-8",
          "cache-control": "public, max-age=60",
          "x-content-type-options": "nosniff",
          "referrer-policy": "strict-origin-when-cross-origin",
          "content-security-policy": `default-src 'none'; script-src ${await scriptCsp()} 'self'; style-src 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
        },
      });
      ctx.waitUntil(cache.put(key, res.clone()));
      return res;
    }

    return new Response("Introuvable", { status: 404 });
  },
};
