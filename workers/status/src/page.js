// Calcul du statut public et rendu de la page status.selim.ovh (HTML rendu côté serveur, sans JS).
import { SERVICES } from "./services.js";
import { esc } from "./mail.js";

const DAY = 86400000;
const DAYS = 30;
const fmtDay = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", timeZone: "UTC" });
const fmtDateTime = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Paris" });

export function summarize(snap, now) {
  const state = Object.fromEntries(snap.state.map((s) => [s.id, s]));
  const days = Array.from({ length: DAYS }, (_, i) => new Date(now - (DAYS - 1 - i) * DAY).toISOString().slice(0, 10));
  const services = SERVICES.map((s) => {
    const st = state[s.id];
    const rows = snap.daily.filter((d) => d.id === s.id);
    const byDay = Object.fromEntries(rows.map((d) => [d.day, d]));
    const total = rows.reduce((a, d) => a + d.total, 0);
    const up = rows.reduce((a, d) => a + d.up, 0);
    const today = byDay[days[DAYS - 1]];
    return {
      id: s.id,
      name: s.name,
      group: s.group,
      link: s.link || null,
      status: !st ? "pending" : st.ok ? "up" : "down",
      since: st?.since ?? null,
      lastCheck: st?.last ?? null,
      detail: st?.detail ?? null,
      info: st?.info ?? null,
      responseMs: today && today.up ? Math.round(today.ms / today.up) : null,
      uptime30: total ? Math.round((up / total) * 10000) / 100 : null,
      bars: days.map((day) => {
        const d = byDay[day];
        return { day, pct: d ? Math.round((d.up / d.total) * 1000) / 10 : null };
      }),
    };
  });
  const down = services.filter((s) => s.status === "down").length;
  const pending = services.filter((s) => s.status === "pending").length;
  const lastCheck = Math.max(0, ...services.map((s) => s.lastCheck || 0)) || null;
  return {
    overall: down ? "down" : pending === services.length ? "pending" : "up",
    down,
    lastCheck,
    services,
    incidents: snap.incidents.map((i) => ({
      service: SERVICES.find((s) => s.id === i.id)?.name || i.id,
      start: i.start,
      end: i.end,
      detail: i.detail,
    })),
  };
}

const LABEL = { up: "Opérationnel", down: "En panne", pending: "En attente" };

function duration(ms) {
  const m = Math.max(1, Math.round(ms / 60000));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h < 48) return r ? `${h} h ${r} min` : `${h} h`;
  return `${Math.round(h / 24)} j`;
}

function bar(b) {
  const cls = b.pct === null ? "none" : b.pct >= 99.5 ? "ok" : b.pct >= 95 ? "warn" : "bad";
  const label = `${fmtDay.format(new Date(b.day + "T12:00:00Z"))} : ${b.pct === null ? "pas de données" : `${String(b.pct).replace(".", ",")} %`}`;
  return `<span class="b ${cls}" title="${esc(label)}"></span>`;
}

function row(s) {
  const name = s.link ? `<a href="${esc(s.link)}" rel="noopener">${esc(s.name)}</a>` : esc(s.name);
  const right = s.info ? esc(s.info) : s.responseMs ? `${s.responseMs} ms` : "";
  const uptime = s.uptime30 === null ? "pas encore de données" : `${String(s.uptime30).replace(".", ",")} % sur 30 jours`;
  const extra = s.status === "down" && s.detail ? `<p class="why">${esc(s.detail)}${s.since ? ` · depuis ${esc(fmtDateTime.format(new Date(s.since)))}` : ""}</p>` : "";
  return `<div class="svc">
    <div class="top"><span class="name">${name}</span><span class="pill ${s.status}"><i></i>${LABEL[s.status]}</span></div>
    <div class="bars" role="img" aria-label="Disponibilité des 30 derniers jours">${s.bars.map(bar).join("")}</div>
    <div class="meta"><span>${uptime}</span><span>${right}</span></div>${extra}
  </div>`;
}

export function renderPage(data) {
  const groups = [...new Set(data.services.map((s) => s.group))];
  const banner = {
    up: "Tous les services sont opérationnels",
    down: `${data.down} service${data.down > 1 ? "s" : ""} en panne`,
    pending: "Première vérification en cours",
  }[data.overall];
  const incidents = data.incidents.length
    ? `<ul class="inc">${data.incidents
        .map((i) => `<li><strong>${esc(i.service)}</strong><span>${esc(fmtDateTime.format(new Date(i.start)))} · ${i.end ? `rétabli après ${duration(i.end - i.start)}` : "en cours"}</span>${i.detail ? `<em>${esc(i.detail)}</em>` : ""}</li>`)
        .join("")}</ul>`
    : `<p class="empty">Aucun incident enregistré.</p>`;

  return `<!doctype html>
<html lang="fr"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>État des services · Selim Jabnoun</title>
<meta name="description" content="Disponibilité en temps réel des sites et applications de Selim Jabnoun, vérifiée toutes les 10 minutes.">
<meta http-equiv="refresh" content="300">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<style>
:root{--bg:#F7F8FA;--card:#fff;--ink:#0F172A;--text:#334155;--muted:#64748B;--line:#E5E7EB;--accent:#1E3A8A;--ok:#16A34A;--warn:#D97706;--bad:#DC2626;--none:#E2E8F0}
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:Inter,"Segoe UI",Roboto,system-ui,-apple-system,sans-serif;background:var(--bg);color:var(--text);font-size:15px;line-height:1.6;-webkit-font-smoothing:antialiased}
a{color:inherit}
.wrap{max-width:760px;margin:0 auto;padding:28px 20px 48px}
header{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:36px}
.brand{display:flex;align-items:center;gap:10px;font-weight:650;color:var(--ink);text-decoration:none}
.logo{width:32px;height:32px;border-radius:9px;background:var(--accent);color:#fff;display:grid;place-items:center;font-size:13px;font-weight:700}
.back{font-size:14px;font-weight:550;color:var(--accent);text-decoration:none}
.back:hover{text-decoration:underline}
h1{font-size:30px;line-height:1.2;font-weight:700;letter-spacing:-.025em;color:var(--ink)}
.lead{color:var(--muted);margin-top:6px}
.banner{display:flex;align-items:center;gap:12px;margin-top:24px;padding:16px 20px;border-radius:12px;font-weight:600;color:#fff}
.banner.up{background:var(--ok)}.banner.down{background:var(--bad)}.banner.pending{background:var(--muted)}
.banner i{width:10px;height:10px;border-radius:50%;background:#fff;box-shadow:0 0 0 4px rgba(255,255,255,.25)}
.updated{font-size:13px;color:var(--muted);margin-top:8px}
section{margin-top:32px}
h2{font-size:13px;font-weight:650;letter-spacing:.05em;text-transform:uppercase;color:var(--muted);margin-bottom:10px}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;overflow:hidden}
.svc{padding:16px 20px;border-top:1px solid var(--line)}
.svc:first-child{border-top:0}
.top{display:flex;align-items:center;justify-content:space-between;gap:12px}
.name{font-weight:620;color:var(--ink)}
.name a{text-decoration:none}.name a:hover{text-decoration:underline}
.pill{display:inline-flex;align-items:center;gap:7px;font-size:13px;font-weight:600;white-space:nowrap}
.pill i{width:8px;height:8px;border-radius:50%;background:currentColor}
.pill.up{color:var(--ok)}.pill.down{color:var(--bad)}.pill.pending{color:var(--muted)}
.bars{display:flex;gap:3px;height:30px;margin:12px 0 8px}
.b{flex:1;border-radius:3px;background:var(--none)}
.b.ok{background:var(--ok)}.b.warn{background:var(--warn)}.b.bad{background:var(--bad)}
.b:hover{opacity:.75}
.meta{display:flex;justify-content:space-between;gap:12px;font-size:13px;color:var(--muted)}
.why{margin-top:8px;font-size:13px;color:var(--bad)}
.inc{list-style:none;background:var(--card);border:1px solid var(--line);border-radius:12px}
.inc li{display:grid;gap:2px;padding:12px 20px;border-top:1px solid var(--line)}
.inc li:first-child{border-top:0}
.inc strong{color:var(--ink);font-weight:620}
.inc span{font-size:13px;color:var(--muted)}
.inc em{font-size:13px;font-style:normal;color:var(--text)}
.empty{color:var(--muted);font-size:14px}
footer{margin-top:40px;font-size:13px;color:var(--muted)}
footer a{color:var(--accent)}
@media (max-width:520px){.wrap{padding:20px 14px 40px}h1{font-size:25px}.bars{gap:2px;height:26px}.meta{flex-direction:column;gap:0}}
</style></head>
<body><div class="wrap">
<header><a class="brand" href="https://selim.ovh"><span class="logo">SJ</span>Selim Jabnoun</a><a class="back" href="https://selim.ovh">← Portfolio</a></header>
<h1>État des services</h1>
<p class="lead">Mes sites et applications, vérifiés automatiquement toutes les 10 minutes.</p>
<div class="banner ${data.overall}"><i></i>${banner}</div>
${data.lastCheck ? `<p class="updated">Dernière vérification : ${esc(fmtDateTime.format(new Date(data.lastCheck)))}</p>` : ""}
${groups.map((g) => `<section><h2>${esc(g)}</h2><div class="card">${data.services.filter((s) => s.group === g).map(row).join("")}</div></section>`).join("")}
<section><h2>Incidents récents</h2>${incidents}</section>
<footer>Surveillance assurée par un Worker Cloudflare (tâche planifiée toutes les 10 minutes, historique dans un Durable Object SQLite).
<a href="https://github.com/Selimcc/SiteWeb_portfolio/tree/main/workers/status" rel="noopener">Code source</a> · <a href="https://selim.ovh">selim.ovh</a></footer>
</div></body></html>`;
}

export const FAVICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#1E3A8A"/><text x="50%" y="53%" text-anchor="middle" dominant-baseline="middle" font-family="Arial,sans-serif" font-weight="700" font-size="28" fill="#fff">SJ</text></svg>`;
