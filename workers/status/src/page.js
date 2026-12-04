// Page status.selim.ovh : données publiques (aussi servies en JSON sur /api/status) et rendu HTML.
// Le HTML est complet dès le serveur ; le script du client ajoute les temps relatifs, les infobulles,
// le dépliage des services et la mise à jour en direct après chaque vérification.
import { SERVICES } from "./services.js";
import { esc } from "./util.js";

const DAY = 86400000;
const HOUR = 3600000;
const SLOT = 600000; // une vérification toutes les 10 minutes
const HISTORY = 90;
const GROUPS = [...new Set(SERVICES.map((s) => s.group))];
const isoDay = (t) => new Date(t).toISOString().slice(0, 10);
const tz = { timeZone: "Europe/Paris" };
const fmtLong = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric", ...tz });
const fmtDayTime = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", ...tz });
const fmtTime = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", ...tz });

const ratio = (up, total) => (total ? Math.round((up / total) * 10000) / 100 : null);
const pct = (v) => (v === null || v === undefined ? "—" : `${String(v).replace(".", ",")} %`);
const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;

function duration(ms) {
  const m = Math.max(1, Math.round(ms / 60000));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h < 48) return r ? `${h} h ${r} min` : `${h} h`;
  return `${Math.round(h / 24)} jours`;
}

function ago(ms) {
  const m = Math.round(ms / 60000);
  if (m < 1) return "à l'instant";
  if (m < 60) return `il y a ${m} min`;
  const h = Math.floor(m / 60);
  return h < 24 ? `il y a ${h} h` : `il y a ${Math.round(h / 24)} j`;
}

// ---------------------------------------------------------------------------------------------
// Données publiques
// ---------------------------------------------------------------------------------------------
export function summarize(snap, now) {
  const state = Object.fromEntries(snap.state.map((s) => [s.id, s]));
  const dayKeys = Array.from({ length: HISTORY }, (_, i) => isoDay(now - (HISTORY - 1 - i) * DAY));
  const spark = {};
  for (const b of snap.spark || []) (spark[b.id] ||= [])[b.b] = b;

  const services = SERVICES.map((s) => {
    const st = state[s.id];
    const byDay = Object.fromEntries(snap.daily.filter((d) => d.id === s.id).map((d) => [d.day, d]));
    const over = (n) => {
      let up = 0;
      let total = 0;
      for (const k of dayKeys.slice(-n)) if (byDay[k]) (up += byDay[k].up), (total += byDay[k].total);
      return ratio(up, total);
    };
    const buckets = Array.from({ length: 48 }, (_, i) => spark[s.id]?.[i] || null);
    const seen = buckets.filter(Boolean);
    const msValues = buckets.filter((b) => b && b.ms != null).map((b) => b.ms);
    const days = /dans (\d+) j/.exec(st?.info || "")?.[1];
    return {
      id: s.id,
      name: s.name,
      desc: s.desc || "",
      group: s.group,
      type: s.type || "http",
      link: s.link || null,
      status: !st ? "pending" : st.ok ? "up" : "down",
      since: st?.since ?? null,
      lastCheck: st?.last ?? null,
      detail: st?.detail ?? null,
      info: st?.info ?? null,
      responseMs: msValues.length ? Math.round(msValues.reduce((a, b) => a + b, 0) / msValues.length) : st?.ok ? (st.ms ?? null) : null,
      uptime30: over(30),
      uptime: {
        d1: ratio(seen.reduce((a, b) => a + b.up, 0), seen.reduce((a, b) => a + b.n, 0)),
        d7: over(7),
        d30: over(30),
        d90: over(90),
      },
      expiresInDays: days ? Number(days) : null,
      days: dayKeys.map((k) => (byDay[k] ? [byDay[k].up, byDay[k].total] : null)),
      spark: buckets.map((b) => (b && b.ms != null ? Math.round(b.ms) : null)),
      sparkFail: buckets.map((b) => Boolean(b && b.up < b.n)),
    };
  });

  const down = services.filter((s) => s.status === "down");
  const pending = services.filter((s) => s.status === "pending").length;
  const lastCheck = Math.max(0, ...services.map((s) => s.lastCheck || 0)) || null;
  let up30 = 0;
  let total30 = 0;
  for (const d of snap.daily) if (d.day >= dayKeys[HISTORY - 30]) (up30 += d.up), (total30 += d.total);
  const runMs = (snap.runs || []).filter((r) => r.ms != null).map((r) => r.ms);

  return {
    overall: down.length ? "down" : pending === services.length ? "pending" : "up",
    down: down.length,
    downNames: down.map((s) => s.name),
    lastCheck,
    nextCheck: lastCheck ? Math.floor(lastCheck / SLOT) * SLOT + SLOT + 30000 : null,
    started: snap.started,
    uptime30: ratio(up30, total30),
    avgMs: runMs.length ? Math.round(runMs.reduce((a, b) => a + b, 0) / runMs.length) : null,
    incidents30: snap.incidents.filter((i) => i.start >= now - 30 * DAY).length,
    runs: (snap.runs || []).map((r) => [r.ts, r.up, r.total, r.ms]),
    services,
    incidents: snap.incidents.map((i) => ({
      service: SERVICES.find((s) => s.id === i.id)?.name || i.id,
      start: i.start,
      end: i.end,
      detail: i.detail,
    })),
  };
}

// ---------------------------------------------------------------------------------------------
// Tracé du héros : une pulsation par vérification, comme un moniteur cardiaque.
// La hauteur de chaque pic suit le temps de réponse moyen ; un pic rouge = un service en échec.
// ---------------------------------------------------------------------------------------------
function trace(runs, now, hours, width, height) {
  const span = hours * HOUR;
  const start = now - span;
  const base = Math.round(height * 0.66);
  const x = (t) => ((t - start) / span) * width;
  const beats = runs.filter(([ts]) => ts >= start && ts <= now + SLOT);
  const spacing = (SLOT / span) * width;
  const w = Math.min(28, spacing * 0.92);
  const f = (n) => Math.round(n * 10) / 10;

  const beat = ([, up, total, ms]) => {
    const speed = ms ? Math.min(1, Math.max(0, (Math.log(ms) - Math.log(60)) / (Math.log(1500) - Math.log(60)))) : 0.3;
    const amp = height * (0.36 + 0.34 * speed) * (up < total ? 1.15 : 1);
    return amp;
  };
  const shape = (cx, amp) =>
    `L${f(cx - w * 0.5)} ${base} Q${f(cx - w * 0.36)} ${f(base - amp * 0.13)} ${f(cx - w * 0.24)} ${base} ` +
    `L${f(cx - w * 0.12)} ${f(base + amp * 0.16)} L${f(cx)} ${f(base - amp)} L${f(cx + w * 0.11)} ${f(base + amp * 0.3)} ` +
    `L${f(cx + w * 0.2)} ${base} Q${f(cx + w * 0.36)} ${f(base - amp * 0.2)} ${f(cx + w * 0.5)} ${base}`;

  const first = beats.length ? x(beats[0][0]) - w * 0.5 : width;
  let line = `M${f(Math.max(0, first))} ${base}`;
  let fail = "";
  for (const b of beats) {
    const cx = x(b[0]);
    const s = shape(cx, beat(b));
    line += ` ${s}`;
    if (b[1] < b[2]) fail += ` M${f(cx - w * 0.5)} ${base} ${s}`;
  }
  line += ` L${width} ${base}`;
  const nodata = first > 1 ? `M0 ${base} L${f(first)} ${base}` : "";
  return { line, fail, nodata, base, count: beats.length, failed: beats.filter((b) => b[1] < b[2]).length };
}

function traceSvg(id, t, width, height) {
  return `<svg class="trace-svg" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" aria-hidden="true" focusable="false">
    <defs><filter id="glow-${id}" x="-5%" y="-30%" width="110%" height="160%"><feGaussianBlur stdDeviation="4"/></filter></defs>
    ${t.nodata ? `<path class="nodata" d="${t.nodata}"/>` : ""}
    <path class="glow" d="${t.line}" filter="url(#glow-${id})"/>
    <path class="line" d="${t.line}"/>
    ${t.fail ? `<path class="fail" d="${t.fail}"/>` : ""}
  </svg>`;
}

// ---------------------------------------------------------------------------------------------
// Courbe de temps de réponse (24 h, tranches de 30 min) pour le détail d'un service
// ---------------------------------------------------------------------------------------------
function sparkSvg(s) {
  const values = s.spark.filter((v) => v !== null);
  if (values.length < 2) return `<p class="empty">La courbe apparaîtra après quelques heures de mesures.</p>`;
  const W = 480;
  const H = 96;
  const max = Math.max(...values) * 1.15;
  const pts = s.spark.map((v, i) => (v === null ? null : [(i / 47) * W, H - 6 - (v / max) * (H - 16)]));
  let d = "";
  let area = "";
  let seg = [];
  const flush = () => {
    if (seg.length > 1) {
      const p = seg.map(([px, py]) => `${px.toFixed(1)} ${py.toFixed(1)}`);
      d += `M${p.join(" L")} `;
      area += `M${seg[0][0].toFixed(1)} ${H} L${p.join(" L")} L${seg.at(-1)[0].toFixed(1)} ${H} Z `;
    }
    seg = [];
  };
  for (const p of pts) (p ? seg.push(p) : flush());
  flush();
  const fails = s.sparkFail.map((f, i) => (f ? `<rect x="${((i / 47) * W - 3).toFixed(1)}" y="${H - 4}" width="6" height="4" rx="1"/>` : "")).join("");
  const min = Math.min(...values);
  const avg = Math.round(values.reduce((a, b) => a + b, 0) / values.length);
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Temps de réponse sur 24 heures : de ${min} à ${Math.max(...values)} ms, ${avg} ms en moyenne">
      <path class="spark-area" d="${area}"/><path class="spark-line" d="${d}"/><g class="spark-fail">${fails}</g>
    </svg>
    <p class="spark-legend"><span>il y a 24 h</span><span>maintenant</span></p>
    <p class="spark-stats">${min} ms au plus rapide, ${avg} ms en moyenne, ${Math.max(...values)} ms au plus lent.</p>`;
}

// ---------------------------------------------------------------------------------------------
// Rendu
// ---------------------------------------------------------------------------------------------
const GLYPH = {
  up: '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="10"/><path d="M5.8 10.4l2.7 2.7 5.7-6" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  down: '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="10"/><path d="M10 5.5v5.2" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/><circle cx="10" cy="14.2" r="1.3" fill="#fff"/></svg>',
  pending: '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="8.6" fill="none" stroke-width="2" stroke-dasharray="3.4 3"/></svg>',
};
const STATUS_LABEL = { up: "Opérationnel", down: "En panne", pending: "En attente" };
const CHEVRON = '<svg class="chev" viewBox="0 0 20 20" aria-hidden="true"><path d="M6 8l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';

// Une barre par jour ; la date se déduit de la position (data-end = dernier jour), pour garder la page légère.
function strip(s, dayKeys) {
  const cells = s.days
    .map((d) => {
      if (!d) return "<i></i>";
      const cls = d[0] / d[1] >= 0.995 ? "ok" : d[0] / d[1] >= 0.95 ? "warn" : "bad";
      return `<i class="${cls}" data-u="${d[0]}" data-t="${d[1]}"></i>`;
    })
    .join("");
  return `<div class="strip" data-end="${dayKeys.at(-1)}" role="img" aria-label="Disponibilité jour par jour sur ${HISTORY} jours : ${pct(s.uptime.d90)}">${cells}</div>`;
}

function figure(s) {
  if (s.type === "domain") return s.expiresInDays === null ? "" : `<span class="fig"><b>${s.expiresInDays} j</b><small>avant expiration</small></span>`;
  if (s.responseMs === null) return "";
  return `<span class="fig"><b>${s.responseMs} ms</b><small>temps de réponse</small></span>`;
}

function details(s, now) {
  const rows = [];
  if (s.status === "down") rows.push(["En panne depuis", `${esc(fmtDayTime.format(new Date(s.since)))}, ${esc(duration(now - s.since))}`]);
  if (s.lastCheck) rows.push(["Dernière vérification", `<span data-ago="${s.lastCheck}">${esc(ago(now - s.lastCheck))}</span>, à ${esc(fmtTime.format(new Date(s.lastCheck)))}`]);
  if (s.detail) rows.push(["Résultat", esc(s.detail)]);
  if (s.info && s.type !== "domain") rows.push(["Version", esc(s.info.replace(/^version /, ""))]);
  if (s.link) rows.push(["Adresse", `<a href="${esc(s.link)}" target="_blank" rel="noopener">${esc(s.link.replace(/^https?:\/\//, "").replace(/\/$/, ""))}</a>`]);

  const gauge =
    s.type === "domain" && s.expiresInDays !== null
      ? `<div class="gauge"><p>${esc(s.info.replace(/ \(dans \d+ j\)$/, "").replace(/^expire/, "Expire"))}, dans ${s.expiresInDays} jours.</p>
          <div class="gauge-bar"><span style="width:${Math.min(100, (s.expiresInDays / 365) * 100).toFixed(1)}%"></span></div>
          <p class="muted">Un rappel part par e-mail 60, 30, 14, 7, 3 et 1 jours avant l'échéance.</p></div>`
      : "";
  const chart = s.type === "domain" ? gauge : `<h4>Temps de réponse sur 24 heures</h4>${sparkSvg(s)}`;
  const up = [["24 h", s.uptime.d1], ["7 jours", s.uptime.d7], ["30 jours", s.uptime.d30], ["90 jours", s.uptime.d90]];

  return `<div class="more-grid">
      <div class="more-chart">${chart}</div>
      <div class="more-facts">
        <h4>Disponibilité</h4>
        <div class="avail">${up.map(([k, v]) => `<span><b>${pct(v)}</b><small>${k}</small></span>`).join("")}</div>
        <dl>${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>
      </div>
    </div>`;
}

function service(s, dayKeys, now) {
  return `<div class="svc" data-id="${esc(s.id)}" data-status="${s.status}">
    <button class="svc-head" type="button" aria-expanded="false" aria-controls="more-${esc(s.id)}">
      <span class="glyph ${s.status}">${GLYPH[s.status]}<span class="sr">${STATUS_LABEL[s.status]}</span></span>
      <span class="svc-name"><strong>${esc(s.name)}</strong><span>${esc(s.desc)}</span></span>
    </button>
    ${strip(s, dayKeys)}
    <span class="figs"><span class="fig"><b>${pct(s.uptime30)}</b><small>sur 30 jours</small></span>${figure(s)}${CHEVRON}</span>
    <div class="more" id="more-${esc(s.id)}" role="region" aria-label="Détails : ${esc(s.name)}"><div class="more-inner">${details(s, now)}</div></div>
  </div>`;
}

function group(name, list, dayKeys, now) {
  const down = list.filter((s) => s.status === "down").length;
  const note = down ? `${down} en panne sur ${list.length}` : list.length === 1 ? "Opérationnel" : `${list.length} services, tous opérationnels`;
  return `<section class="group" aria-labelledby="g-${esc(name)}">
    <header><h2 id="g-${esc(name)}">${esc(name)}</h2><p>${esc(note)}</p></header>
    <div class="panel">${list.map((s) => service(s, dayKeys, now)).join("")}</div>
  </section>`;
}

function incidents(data, now) {
  if (!data.incidents.length) {
    const since = data.started ? ` depuis le début de la surveillance, le ${fmtLong.format(new Date(data.started + "T12:00:00Z"))}` : "";
    return `<div class="calm">${GLYPH.up}<p>Aucune panne${esc(since)}.</p></div>`;
  }
  return `<ol class="timeline">${data.incidents
    .map((i) => {
      const open = !i.end;
      const when = open
        ? `Depuis le ${esc(fmtDayTime.format(new Date(i.start)))}`
        : `Le ${esc(fmtDayTime.format(new Date(i.start)))}, pendant ${esc(duration(i.end - i.start))}`;
      return `<li class="${open ? "open" : "closed"}"><p class="t-title"><strong>${esc(i.service)}</strong> ${open ? "ne répond plus" : "a été indisponible"}</p>
        <p class="t-when">${when}</p>${i.detail ? `<p class="t-why">Cause relevée : ${esc(i.detail)}</p>` : ""}
        <span class="t-state">${open ? "En cours" : "Résolu"}</span></li>`;
    })
    .join("")}</ol>`;
}

function headline(data) {
  if (data.overall === "pending") return "Première vérification en cours.";
  if (data.overall === "up") return "Tous les services répondent.";
  return data.down === 1 ? `${data.downNames[0]} ne répond plus.` : `${data.down} services ne répondent plus.`;
}

export function favicon(status) {
  const dot = { up: "#22C55E", down: "#F43F5E", pending: "#94A3B8" }[status] || "#94A3B8";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#0C1A45"/><text x="29" y="41" font-family="Inter,Arial,sans-serif" font-size="25" font-weight="700" fill="#fff" text-anchor="middle">SJ</text><circle cx="51" cy="13" r="9" fill="${dot}" stroke="#0C1A45" stroke-width="4"/></svg>`;
}

export function renderPage(data, now, script) {
  const dayKeys = Array.from({ length: HISTORY }, (_, i) => isoDay(now - (HISTORY - 1 - i) * DAY));
  const wide = trace(data.runs, now, 3, 1000, 150);
  const narrow = trace(data.runs, now, 2, 600, 150);
  const traceLabel = !wide.count
    ? "Pas encore de vérification sur cette période."
    : wide.count === 1
      ? `La dernière vérification ${wide.failed ? "a trouvé un service en échec" : "a réussi"}.`
      : `Les ${wide.count} dernières vérifications : ${wide.failed ? `${wide.failed} avec un service en échec` : "toutes réussies"}.`;
  const n = data.services.length;
  const when = data.lastCheck
    ? ` Dernière vérification <span data-ago="${data.lastCheck}">${esc(ago(now - data.lastCheck))}</span>, prochaine <span data-until="${data.nextCheck}">dans ${Math.max(1, Math.ceil((data.nextCheck - now) / 60000))} min</span>.`
    : "";
  const groups = GROUPS.map((g) => group(g, data.services.filter((s) => s.group === g), dayKeys, now)).join("");
  const title = data.overall === "down" ? `État des services de Selim Jabnoun (${data.down} en panne)` : "État des services de Selim Jabnoun";

  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="Disponibilité en direct du portfolio, de l'assistant et des applications de Selim Jabnoun, vérifiés toutes les 10 minutes.">
<meta name="theme-color" content="#0C1A45">
<meta property="og:title" content="État des services · Selim Jabnoun">
<meta property="og:description" content="Mes sites et applications, vérifiés toutes les 10 minutes.">
<link rel="icon" href="/favicon.svg?s=${data.overall}" type="image/svg+xml">
<link rel="manifest" href="/app/manifest.webmanifest">
<link rel="apple-touch-icon" href="/app/apple-touch-icon.png">
<meta name="apple-mobile-web-app-title" content="Statut">
<link rel="preload" href="/inter.woff2" as="font" type="font/woff2" crossorigin>
<style>${CSS}</style>
</head>
<body data-last-check="${data.lastCheck || 0}">
<main id="live" data-state="${data.overall}" data-down="${data.down}">
  <section class="hero">
    <div class="wrap">
      <nav class="top" aria-label="Navigation">
        <a class="brand" href="https://selim.ovh"><span class="mono">SJ</span><span>Selim Jabnoun</span></a>
        <span class="links"><a href="https://selim.ovh">Portfolio</a><a href="https://ask.selim.ovh">Ask Selim</a><span class="offline-note" role="status">Hors ligne : dernier état connu</span></span>
      </nav>
      <h1>${esc(headline(data))}</h1>
      <p class="lede">${plural(n, "site ou application", "sites et applications")}, vérifiés toutes les 10 minutes.${when}</p>
      <div class="monitor">
        <div class="trace" role="img" aria-label="${esc(traceLabel)}">
          <div class="v-wide">${traceSvg("w", wide, 1000, 150)}</div>
          <div class="v-narrow">${traceSvg("n", narrow, 600, 150)}</div>
          <span class="now" style="top:${((wide.base / 150) * 100).toFixed(1)}%"></span>
        </div>
        <div class="axis v-wide"><span>il y a 3 h</span><span>il y a 1 h 30</span><span>maintenant</span></div>
        <div class="axis v-narrow"><span>il y a 2 h</span><span>il y a 1 h</span><span>maintenant</span></div>
      </div>
      <dl class="figures">
        <div><dt>disponibilité sur 30 jours</dt><dd>${pct(data.uptime30)}</dd></div>
        <div><dt>temps de réponse moyen sur 24 h</dt><dd>${data.avgMs === null ? "—" : `${data.avgMs} ms`}</dd></div>
        <div><dt>${data.incidents30 > 1 ? "pannes" : "panne"} sur 30 jours</dt><dd>${data.incidents30}</dd></div>
      </dl>
    </div>
  </section>
  <div class="wrap body">
    <div class="legend" aria-hidden="true">
      <p>Disponibilité jour par jour sur ${HISTORY} jours. Ouvrez un service pour voir son détail.</p>
      <span><i class="ok"></i>Disponible</span><span><i class="warn"></i>Perturbé</span><span><i class="bad"></i>Panne</span><span><i></i>Pas de données</span>
    </div>
    ${groups}
    <section class="group" aria-labelledby="g-incidents">
      <header><h2 id="g-incidents">Historique des pannes</h2></header>
      ${incidents(data, now)}
    </section>
  </div>
</main>
<footer class="wrap foot">
  <p>Un Worker Cloudflare interroge chaque service toutes les 10 minutes et garde l'historique dans une base SQLite (Durable Object). Après deux échecs d'affilée, je reçois une alerte par e-mail, puis une autre au rétablissement.</p>
  <p class="foot-links"><a href="https://github.com/Selimcc/SiteWeb_portfolio/tree/main/workers/status">Code source</a><a href="https://selim.ovh">Portfolio</a><a href="mailto:contact@selim.ovh?subject=Probl%C3%A8me%20sur%20un%20de%20tes%20services">Signaler un problème</a><a href="/app/frequentation" rel="nofollow">Espace privé</a></p>
</footer>
<script>${script}</script>
</body>
</html>`;
}

// ---------------------------------------------------------------------------------------------
// Script du client (sans dépendance) : injecté tel quel dans la page, haché pour la CSP.
// ---------------------------------------------------------------------------------------------
// Écrit comme une chaîne (et non une fonction sérialisée) : le bundler n'y ajoute rien.
export const SCRIPT = `(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const fmtDay = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

  const ago = (ms) => {
    const m = Math.round(ms / 60000);
    if (m < 1) return "à l'instant";
    if (m < 60) return "il y a " + m + " min";
    const h = Math.floor(m / 60);
    return h < 24 ? "il y a " + h + " h" : "il y a " + Math.round(h / 24) + " j";
  };
  const until = (ms) => (ms <= 30000 ? "d'un instant à l'autre" : "dans " + Math.ceil(ms / 60000) + " min");
  function tick() {
    const now = Date.now();
    for (const el of $$("[data-ago]")) el.textContent = ago(now - Number(el.dataset.ago));
    for (const el of $$("[data-until]")) el.textContent = until(Number(el.dataset.until) - now);
  }
  tick();
  setInterval(tick, 15000);

  // Infobulle des barres de disponibilité
  const tip = document.createElement("div");
  tip.className = "tip";
  tip.setAttribute("role", "tooltip");
  document.body.appendChild(tip);
  let current = null;
  function show(bar) {
    if (bar === current) return;
    current = bar;
    const d = bar.dataset;
    const row = bar.parentElement;
    const back = row.children.length - 1 - [...row.children].indexOf(bar);
    const day = fmtDay.format(new Date(Date.parse(row.dataset.end + "T12:00:00Z") - back * 86400000));
    const lines = ["Pas encore de données"];
    if (d.t) {
      const p = Math.round((d.u / d.t) * 1000) / 10;
      const down = (d.t - d.u) * 10;
      lines[0] = String(p).replace(".", ",") + " % de disponibilité";
      lines.push(down ? "Environ " + (down < 60 ? down + " min" : Math.round(down / 60) + " h") + " de panne" : "Aucune panne");
    }
    const el = (tag, text) => Object.assign(document.createElement(tag), { textContent: text });
    tip.replaceChildren(el("strong", day), ...lines.map((l) => el("span", l)));
    const r = bar.getBoundingClientRect();
    const w = tip.offsetWidth;
    const x = Math.min(innerWidth - w - 10, Math.max(10, r.left + r.width / 2 - w / 2));
    tip.style.transform = "translate(" + Math.round(x) + "px," + Math.round(r.top + scrollY - tip.offsetHeight - 10) + "px)";
    tip.classList.add("on");
    bar.closest(".strip").classList.add("hot");
    $$(".strip i.cur").forEach((i) => i.classList.remove("cur"));
    bar.classList.add("cur");
  }
  function hide() {
    if (!current) return;
    current.closest(".strip")?.classList.remove("hot");
    current.classList.remove("cur");
    current = null;
    tip.classList.remove("on");
  }
  document.addEventListener("pointermove", (e) => {
    const bar = e.target.closest && e.target.closest(".strip i");
    if (bar) show(bar);
    else hide();
  });
  document.addEventListener("pointerdown", (e) => {
    const bar = e.target.closest && e.target.closest(".strip i");
    if (bar) show(bar);
    else hide();
  });
  addEventListener("scroll", hide, { passive: true });

  // Dépliage des services
  function setOpen(svc, open) {
    svc.classList.toggle("open", open);
    $(".svc-head", svc).setAttribute("aria-expanded", String(open));
  }
  document.addEventListener("click", (e) => {
    const head = e.target.closest(".svc-head");
    if (head) setOpen(head.closest(".svc"), !head.closest(".svc").classList.contains("open"));
  });

  // Application installée (voir /app/) : le nombre de services en panne s'affiche sur son icône, elle
  // se tient à jour même réduite et, hors connexion, montre le dernier état connu.
  const app = matchMedia("(display-mode: standalone)").matches;
  if (app && "serviceWorker" in navigator) navigator.serviceWorker.register("/app/sw.js", { scope: "/" }).catch(() => {});
  function badge(down) {
    if (!navigator.setAppBadge) return;
    (down > 0 ? navigator.setAppBadge(down) : navigator.clearAppBadge()).catch(() => {});
  }
  badge(Number($("#live").dataset.down || 0));
  const net = () => document.documentElement.classList.toggle("offline", !navigator.onLine);
  net();
  addEventListener("offline", net);
  addEventListener("online", () => { net(); refresh(); });

  // Mise à jour en direct : après chaque vérification, la page se recharge en fondu, sans perdre les détails ouverts.
  let last = Number(document.body.dataset.lastCheck || 0);
  let busy = false;
  async function refresh() {
    if (busy || (document.hidden && !app)) return;
    busy = true;
    try {
      const s = await (await fetch("/api/status", { cache: "no-store" })).json();
      badge(s.down || 0);
      if (!s.lastCheck || s.lastCheck <= last) return;
      if (document.hidden) {
        // Application réduite : l'icône et le titre suivent, la page se met à jour à son retour
        document.title = s.overall === "down" ? "État des services de Selim Jabnoun (" + s.down + " en panne)" : "État des services de Selim Jabnoun";
        $("link[rel=icon]").href = "/favicon.svg?s=" + s.overall;
        return;
      }
      const doc = new DOMParser().parseFromString(await (await fetch("/", { cache: "no-store" })).text(), "text/html");
      const next = Number(doc.body.dataset.lastCheck || 0);
      if (next <= last) return;
      const open = $$(".svc.open").map((el) => el.dataset.id);
      const swap = () => {
        document.documentElement.classList.add("settled");
        $("#live").replaceWith(document.adoptNode(doc.getElementById("live")));
        for (const id of open) {
          const el = $('.svc[data-id="' + CSS.escape(id) + '"]');
          if (el) setOpen(el, true);
        }
        $("link[rel=icon]").href = doc.querySelector("link[rel=icon]").getAttribute("href");
        document.title = doc.title;
        document.body.dataset.lastCheck = String(next);
        last = next;
        hide();
        tick();
        ownerLink();
      };
      if (document.startViewTransition && !reduce) document.startViewTransition(swap);
      else swap();
    } catch {
      /* hors ligne : on réessaiera */
    } finally {
      busy = false;
    }
  }
  setInterval(refresh, 60000);
  document.addEventListener("visibilitychange", refresh);
  setTimeout(() => document.documentElement.classList.add("settled"), 2600);

  // Mesure d'audience sans cookie (totaux anonymes, voir /app/api/hit). Rien n'est envoyé si le
  // navigateur demande à ne pas être suivi.
  if (!navigator.webdriver && navigator.globalPrivacyControl !== true && navigator.doNotTrack !== "1") {
    try { navigator.sendBeacon("/app/api/hit", JSON.stringify({ k: "view", r: document.referrer, p: app ? "application" : "accueil" })); } catch (e) {}
  }

  // Fréquentation (espace privé, /app/frequentation) : lien dans le menu pour Selim connecté sur cet
  // appareil (chaque appareil se connecte une fois, par code reçu par mail, depuis « Espace privé » en
  // bas de page) ; l'ancienne adresse /#stats y mène aussi.
  function ownerLink() {
    if (!document.cookie.split("; ").includes("__Host-statut-ui=1")) return;
    const links = $(".links");
    if (!links || links.querySelector(".owner")) return;
    const a = document.createElement("a");
    a.href = "/app/frequentation";
    a.className = "owner";
    a.textContent = "Fréquentation";
    links.insertBefore(a, links.querySelector(".offline-note"));
  }
  ownerLink();
  const toStats = () => { if (location.hash === "#stats") location.replace("/app/frequentation"); };
  toStats();
  addEventListener("hashchange", toStats);
})();`;


// ---------------------------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------------------------
const CSS = `
@font-face{font-family:"Inter";src:url(/inter.woff2) format("woff2");font-weight:100 900;font-style:normal;font-display:swap}
:root{
  --ink:#0C1A45;--ink-2:#13245C;--navy:#1E3A8A;--signal:#7DD3FC;
  --paper:#F4F6FB;--surface:#FFFFFF;--line:#E3E8F1;--text:#0F172A;--muted:#5B667A;--faint:#D8DFEA;
  --ok:#16A34A;--warn:#D97706;--bad:#E11D48;--pending:#94A3B8;
  --radius:18px;--ease:cubic-bezier(.2,.8,.2,1);
  color-scheme:light;
}
@media (prefers-color-scheme:dark){
  :root{--paper:#091231;--surface:#0E1940;--line:rgba(148,163,184,.16);--text:#E7EBF6;--muted:#98A4C0;--faint:#26335E;
    --ok:#22C55E;--warn:#F59E0B;--bad:#FB7185;--pending:#64748B;color-scheme:dark}
}
*{box-sizing:border-box;margin:0}
html{-webkit-text-size-adjust:100%;text-size-adjust:100%}
body{font-family:"Inter",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:var(--paper);color:var(--text);font-size:16px;line-height:1.55;
  -webkit-font-smoothing:antialiased;font-feature-settings:"cv11","ss01";font-variant-numeric:tabular-nums}
a{color:inherit}
:focus-visible{outline:2px solid var(--signal);outline-offset:3px;border-radius:6px}
.wrap{width:min(1040px,100% - 40px);margin-inline:auto}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}

/* Héros : l'écran du moniteur */
.hero{position:relative;color:#fff;padding:22px 0 34px;overflow:hidden;isolation:isolate;
  background:radial-gradient(900px 480px at 88% -18%,rgba(56,120,255,.38),transparent 62%),
    radial-gradient(700px 360px at -8% 118%,rgba(45,212,191,.13),transparent 60%),var(--ink)}
[data-state=down] .hero{background:radial-gradient(900px 480px at 88% -18%,rgba(244,63,94,.32),transparent 62%),
    radial-gradient(700px 360px at -8% 118%,rgba(56,120,255,.16),transparent 60%),var(--ink)}
.top{display:flex;align-items:center;justify-content:space-between;gap:16px}
.brand{display:inline-flex;align-items:center;gap:12px;text-decoration:none;font-weight:600;font-size:15px}
.mono{display:grid;place-items:center;width:36px;height:36px;border-radius:10px;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.16);font-weight:700;font-size:14px;letter-spacing:-.02em}
.links{display:flex;gap:6px}
.links a{color:rgba(255,255,255,.78);text-decoration:none;font-size:14.5px;font-weight:500;padding:8px 12px;border-radius:999px;transition:background .2s,color .2s}
.links a:hover{color:#fff;background:rgba(255,255,255,.09)}
.offline-note{display:none;align-items:center;padding:7px 13px;border-radius:999px;font-size:13.5px;font-weight:500;color:#FECDD3;background:rgba(251,113,133,.16)}
html.offline .offline-note{display:inline-flex}
html.offline .links a{display:none}
h1{margin-top:clamp(40px,7vw,72px);font-size:clamp(2.15rem,5.4vw,3.75rem);line-height:1.04;font-weight:650;letter-spacing:-.038em;max-width:17ch;text-wrap:balance}
.lede{margin-top:16px;max-width:60ch;color:rgba(255,255,255,.74);font-size:clamp(1rem,1.5vw,1.075rem)}
.lede span{color:#fff;font-weight:500}

.monitor{margin-top:clamp(28px,4vw,40px)}
.trace{position:relative;height:150px;border-radius:14px;
  background-image:linear-gradient(rgba(148,197,255,.07) 1px,transparent 1px),linear-gradient(90deg,rgba(148,197,255,.07) 1px,transparent 1px);
  background-size:100% 30px,50px 100%;background-position:0 -1px,-1px 0;
  -webkit-mask-image:linear-gradient(90deg,transparent,#000 9%,#000);mask-image:linear-gradient(90deg,transparent,#000 9%,#000)}
.trace-svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.trace path{fill:none;vector-effect:non-scaling-stroke;stroke-linejoin:round;stroke-linecap:round}
.trace .line{stroke:var(--signal);stroke-width:2}
.trace .glow{stroke:var(--signal);stroke-width:7;opacity:.5}
.trace .fail{stroke:#FB7185;stroke-width:2.4}
.trace .nodata{stroke:rgba(255,255,255,.28);stroke-width:1.5;stroke-dasharray:2 7}
.now{position:absolute;right:-5px;width:10px;height:10px;margin-top:-5px;border-radius:50%;background:var(--signal);box-shadow:0 0 0 0 rgba(125,211,252,.6);animation:beat 1.8s var(--ease) infinite}
[data-state=down] .now{background:#FB7185;animation-name:beat-bad}
@keyframes beat{0%{box-shadow:0 0 0 0 rgba(125,211,252,.55);transform:scale(1)}14%{transform:scale(1.35)}28%{transform:scale(1)}70%,100%{box-shadow:0 0 0 14px rgba(125,211,252,0)}}
@keyframes beat-bad{0%{box-shadow:0 0 0 0 rgba(251,113,133,.6);transform:scale(1)}14%{transform:scale(1.35)}28%{transform:scale(1)}70%,100%{box-shadow:0 0 0 14px rgba(251,113,133,0)}}
.axis{display:flex;justify-content:space-between;margin-top:10px;font-size:12.5px;color:rgba(255,255,255,.5)}
.v-narrow{display:none}

/* Balayage d'ouverture : le tracé se dessine une seule fois, de gauche à droite */
html:not(.settled) .trace-svg{animation:sweep 1.7s cubic-bezier(.45,.05,.2,1) both}
html:not(.settled) .now{animation:appear .5s 1.45s both,beat 1.8s 1.95s var(--ease) infinite}
html:not(.settled) [data-state=down] .now{animation:appear .5s 1.45s both,beat-bad 1.8s 1.95s var(--ease) infinite}
@keyframes sweep{from{clip-path:inset(0 100% 0 0)}to{clip-path:inset(0 0 0 0)}}
@keyframes appear{from{opacity:0;transform:scale(.4)}to{opacity:1;transform:scale(1)}}

.figures{display:grid;grid-template-columns:repeat(3,auto);justify-content:start;gap:12px clamp(28px,6vw,72px);margin-top:28px;padding-top:22px;border-top:1px solid rgba(255,255,255,.1)}
.figures div{display:flex;flex-direction:column-reverse;justify-content:flex-end;gap:2px}
.figures dd{font-size:clamp(1.35rem,2.4vw,1.65rem);font-weight:620;letter-spacing:-.02em}
.figures dt{font-size:13.5px;color:rgba(255,255,255,.6)}

/* Liste des services */
.body{padding:40px 0 24px}
.legend{display:flex;flex-wrap:wrap;align-items:center;gap:6px 18px;font-size:13.5px;color:var(--muted);margin-bottom:26px}
.legend p{flex:1 1 100%;color:var(--text);font-weight:500}
.legend span{display:inline-flex;align-items:center;gap:7px}
.legend i{width:8px;height:16px;border-radius:2px;background:var(--faint)}
.legend .ok{background:var(--ok)}.legend .warn{background:var(--warn)}.legend .bad{background:var(--bad)}
.group{margin-top:34px}
.group>header{display:flex;align-items:baseline;justify-content:space-between;gap:12px;margin-bottom:12px;padding-inline:4px}
.group h2{font-size:17px;font-weight:620;letter-spacing:-.01em}
.group>header p{font-size:13.5px;color:var(--muted)}
.panel{background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);overflow:hidden}
.svc{position:relative;display:grid;grid-template-columns:minmax(220px,1.1fr) minmax(0,2fr) 252px;align-items:center;column-gap:24px;padding:18px 22px}
.svc+.svc{border-top:1px solid var(--line)}
.svc-head{all:unset;cursor:pointer;display:flex;align-items:center;gap:14px;min-width:0;grid-column:1}
.svc-head::after{content:"";position:absolute;inset:0;border-radius:inherit}
.svc-head:focus-visible{outline:none}
.svc-head:focus-visible::after{box-shadow:inset 0 0 0 2px var(--signal)}
.svc:hover{background:color-mix(in srgb,var(--surface) 92%,var(--navy))}
.glyph{flex:none;width:20px;height:20px;display:grid}
.glyph svg{width:20px;height:20px}
.glyph.up circle{fill:var(--ok)}.glyph.down circle{fill:var(--bad)}
.glyph.pending circle{stroke:var(--pending)}
[data-status=down] .glyph{animation:alarm 1.6s ease-in-out infinite}
@keyframes alarm{50%{transform:scale(1.15)}}
.svc-name{display:flex;flex-direction:column;min-width:0}
.svc-name strong{font-size:15.5px;font-weight:600;letter-spacing:-.01em}
.svc-name span{font-size:13.5px;color:var(--muted);line-height:1.4;margin-top:2px}
.chev{width:20px;height:20px;align-self:center;color:var(--muted);transition:transform .35s var(--ease)}
.svc.open .chev{transform:rotate(180deg)}
.strip{position:relative;z-index:1;grid-column:2;display:flex;gap:2px;height:30px;align-items:stretch}
.strip i{flex:1;min-width:2px;border-radius:2px;background:var(--faint);transition:opacity .2s,transform .2s var(--ease)}
.strip i.ok{background:var(--ok)}.strip i.warn{background:var(--warn)}.strip i.bad{background:var(--bad)}
.strip i:not([data-t]){transform:scaleY(.42)}
.strip.hot i{opacity:.45}
.strip.hot i.cur{opacity:1;transform:scaleY(1.12)}
.strip.hot i.cur:not([data-t]){transform:scaleY(.6)}
.figs{grid-column:3;display:flex;gap:22px;justify-content:flex-end;text-align:right;position:relative;z-index:0;pointer-events:none}
.fig{display:flex;flex-direction:column;min-width:76px}
.fig+.fig{min-width:108px}
.fig b{font-size:15px;font-weight:600}
.fig small{font-size:12px;color:var(--muted);white-space:nowrap}

/* Détail d'un service (dépliage fluide sans mesurer la hauteur) */
.more{grid-column:1/-1;position:relative;z-index:2;display:grid;grid-template-rows:0fr;transition:grid-template-rows .45s var(--ease)}
.more-inner{overflow:hidden;min-height:0}
.svc.open .more{grid-template-rows:1fr}
.more-grid{display:grid;grid-template-columns:1.35fr 1fr;gap:28px;padding:22px 0 6px;opacity:0;transform:translateY(-6px);transition:opacity .3s,transform .45s var(--ease)}
.svc.open .more-grid{opacity:1;transform:none;transition-delay:.06s}
h4{font-size:13.5px;font-weight:600;color:var(--muted);margin-bottom:10px}
.spark{display:block;width:100%;height:96px}
.spark-area{fill:color-mix(in srgb,var(--navy) 14%,transparent)}
.spark-line{fill:none;stroke:var(--navy);stroke-width:1.8;vector-effect:non-scaling-stroke;stroke-linejoin:round}
@media (prefers-color-scheme:dark){.spark-area{fill:rgba(125,211,252,.14)}.spark-line{stroke:var(--signal)}}
.spark-fail rect{fill:var(--bad)}
.spark-legend{display:flex;justify-content:space-between;gap:12px;margin-top:6px;font-size:12px;color:var(--muted)}
.spark-stats{margin-top:8px;font-size:13.5px}
.empty{font-size:14px;color:var(--muted);padding:18px 0}
.avail{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:16px}
.avail span{display:flex;flex-direction:column;padding:10px 12px;border-radius:12px;background:color-mix(in srgb,var(--paper) 70%,var(--surface))}
.avail b{font-size:15px;font-weight:600}
.avail small{font-size:12px;color:var(--muted)}
dl{display:grid;gap:8px;font-size:14px}
dl div{display:grid;grid-template-columns:150px 1fr;gap:12px}
dt{color:var(--muted)}
dd{min-width:0;overflow-wrap:anywhere}
dd a{color:var(--navy);text-underline-offset:3px}
@media (prefers-color-scheme:dark){dd a{color:var(--signal)}}
.gauge p{font-size:15px}
.gauge .muted{font-size:13px;color:var(--muted);margin-top:10px}
.gauge-bar{height:10px;border-radius:999px;background:var(--faint);margin-top:12px;overflow:hidden}
.gauge-bar span{display:block;height:100%;border-radius:inherit;background:linear-gradient(90deg,var(--navy),#3B82F6)}

/* Pannes */
.calm{display:flex;align-items:center;gap:14px;padding:20px 22px;background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);color:var(--muted)}
.calm svg{width:22px;height:22px;flex:none}.calm circle{fill:var(--ok)}
.timeline{list-style:none;padding:6px 22px;background:var(--surface);border:1px solid var(--line);border-radius:var(--radius)}
.timeline li{position:relative;padding:16px 0 16px 26px}
.timeline li+li{border-top:1px solid var(--line)}
.timeline li::before{content:"";position:absolute;left:2px;top:23px;width:10px;height:10px;border-radius:50%;background:var(--ok)}
.timeline li.open::before{background:var(--bad);box-shadow:0 0 0 4px color-mix(in srgb,var(--bad) 22%,transparent)}
.t-when,.t-why{font-size:14px;color:var(--muted)}
.t-state{position:absolute;right:0;top:16px;font-size:12.5px;font-weight:600;color:var(--ok)}
.open .t-state{color:var(--bad)}

.foot{padding:28px 0 56px;font-size:14px;color:var(--muted);display:grid;gap:12px;max-width:min(1040px,100% - 40px)}
.foot p:first-child{max-width:70ch}
.foot-links{display:flex;flex-wrap:wrap;gap:0 20px}
.foot-links a{color:var(--text);text-underline-offset:3px;padding:6px 0}

/* Infobulle */
.tip{position:absolute;left:0;top:0;z-index:50;display:flex;flex-direction:column;gap:2px;padding:9px 12px;border-radius:10px;background:#0C1A45;color:#fff;font-size:13px;line-height:1.35;
  box-shadow:0 12px 32px rgba(12,26,69,.28);pointer-events:none;opacity:0;transition:opacity .12s;white-space:nowrap}
.tip strong{font-weight:600}
.tip strong::first-letter{text-transform:uppercase}
.tip span{color:rgba(255,255,255,.78)}
.tip.on{opacity:1}

::view-transition-old(root),::view-transition-new(root){animation-duration:.45s}

/* Tablette */
@media (max-width:900px){
  .svc{grid-template-columns:1fr auto;row-gap:12px;padding:16px 18px}
  .fig+.fig{min-width:0}
  .strip{grid-column:1/-1;grid-row:2;height:26px}
  .figs{grid-column:2;grid-row:1}
  .strip i:nth-child(-n+30){display:none}
  .more-grid{grid-template-columns:1fr}
}
/* Mobile */
@media (max-width:640px){
  .wrap{width:min(1040px,100% - 32px)}
  .links a:first-child{display:none}
  .links:has(.owner) a:not(.owner){display:none}
  .v-wide{display:none}.v-narrow{display:block}
  .axis.v-narrow{display:flex}
  .trace{height:120px}
  .figures{grid-template-columns:1fr 1fr;gap:16px 24px}
  .figures div:last-child{grid-column:1/-1}
  .fig:nth-child(2){display:none}
  .strip i:nth-child(-n+60){display:none}
  .avail{grid-template-columns:repeat(2,1fr)}
  dl div{grid-template-columns:1fr;gap:0}
  .group>header{flex-direction:column;gap:2px}
}
@media (prefers-reduced-motion:reduce){
  *,*::before,*::after{animation:none!important;transition:none!important}
}
`;
