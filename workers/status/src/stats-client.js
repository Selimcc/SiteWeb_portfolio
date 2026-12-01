// Espace privé de la page de statut : connexion par code e-mail, puis la fréquentation des sites.
// Servi sur /app/stats.js et chargé seulement pour Selim (ou en ouvrant /#stats). Écrit comme une
// chaîne : pas d'accent grave ni de « ${ » dans le code ci-dessous.
export const STATS_JS = `(() => {
  "use strict";
  const $ = (s, el) => (el || document).querySelector(s);
  const NF = new Intl.NumberFormat("fr-FR");
  const REGION = (() => { try { return new Intl.DisplayNames(["fr"], { type: "region" }); } catch (e) { return null; } })();
  const DAYFMT = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", timeZone: "UTC" });
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const plural = (n, one, many) => (n > 1 ? many : one);

  const SITE = { portfolio: "Portfolio", ask: "Ask Selim", status: "Page de statut" };
  const DEVICE = { desktop: "Ordinateur", mobile: "Mobile", tablet: "Tablette" };
  const EVENT = {
    cv: "CV ouvert", contact: "Contact par e-mail", linkedin: "Profil LinkedIn", github: "Profil GitHub",
    assistant: "Assistant ouvert", demo: "Démo d’un projet", code: "Code d’un projet", question: "Question à l’assistant",
  };
  const VIEW = { presentation: "Présentation", projets: "Projets", parcours: "Parcours", competences: "Compétences", contact: "Contact", accueil: "Accueil", application: "Application installée", panneau: "Panneau du portfolio" };
  const country = (c) => (!c || c === "XX" ? "Inconnu" : c === "T1" ? "Réseau Tor" : (REGION && REGION.of(c)) || c);
  const page = (k) => {
    const parts = k.split("/");
    const name = VIEW[parts[0]] || (parts[0] ? parts[0][0].toUpperCase() + parts[0].slice(1) : "Accueil");
    return parts[1] ? name + " › " + parts[1] : name;
  };
  const city = (k) => { const i = k.indexOf("|"); return k.slice(i + 1) + ", " + country(k.slice(0, i)); };
  const RANGES = [[1, "Aujourd’hui"], [7, "7 jours"], [30, "30 jours"]];
  let range = 7;
  try { range = Number(localStorage.getItem("statut-periode")) || 7; } catch (e) {}

  const style = document.createElement("style");
  style.textContent = [
    ".aud-tools{display:flex;align-items:center;gap:12px;flex-wrap:wrap}",
    ".aud-tabs{display:inline-flex;padding:3px;border-radius:999px;background:var(--surface);border:1px solid var(--line)}",
    ".aud-tabs button{all:unset;cursor:pointer;font-size:13px;font-weight:550;padding:6px 12px;border-radius:999px;color:var(--muted);transition:background .2s,color .2s}",
    ".aud-tabs button[aria-pressed=true]{background:var(--ink);color:#fff}",
    ".aud-tabs button:focus-visible,.aud-link:focus-visible,.aud-btn:focus-visible{outline:2px solid var(--signal);outline-offset:2px}",
    ".aud-link{all:unset;cursor:pointer;font-size:13px;color:var(--muted);text-decoration:underline;text-underline-offset:3px}",
    ".aud-main{padding:22px 24px}",
    ".aud-figs{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:18px}",
    ".aud-figs div{display:flex;flex-direction:column-reverse;gap:2px}",
    ".aud-figs dd{font-size:clamp(26px,3.4vw,32px);font-weight:650;letter-spacing:-.03em;line-height:1.1}",
    ".aud-figs dt{font-size:13px;color:var(--muted)}",
    ".aud-chart{display:flex;align-items:flex-end;gap:3px;height:104px;margin-top:24px}",
    ".aud-chart span{flex:1;height:100%;display:flex;align-items:flex-end;border-radius:4px;background:color-mix(in srgb,var(--faint) 40%,transparent)}",
    ".aud-chart i{display:block;width:100%;border-radius:4px;background:var(--navy);min-height:0}",
    ".aud-chart span:hover i{background:var(--signal)}",
    ".aud-axis{display:flex;justify-content:space-between;margin-top:8px;font-size:12px;color:var(--muted)}",
    ".aud-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(290px,1fr));gap:14px;margin-top:14px}",
    ".aud-card{padding:18px 20px}",
    ".aud-card h3{font-size:14px;font-weight:620;margin-bottom:10px}",
    ".aud-card ol{list-style:none;padding:0;display:grid;gap:3px}",
    ".aud-card li{position:relative;display:flex;justify-content:space-between;gap:12px;padding:6px 10px;font-size:14px;border-radius:8px;isolation:isolate}",
    ".aud-card li i{position:absolute;inset:0 auto 0 0;z-index:-1;border-radius:8px;background:color-mix(in srgb,var(--signal) 24%,transparent)}",
    ".aud-k{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
    ".aud-n{font-weight:600}",
    ".aud-empty{font-size:14px;color:var(--muted)}",
    ".aud-note{margin-top:12px;font-size:13px;color:var(--muted);padding-inline:4px}",
    ".aud-login{padding:22px 24px;display:grid;gap:14px;justify-items:start}",
    ".aud-login p{max-width:60ch;color:var(--muted)}",
    ".aud-btn{all:unset;cursor:pointer;font-size:14.5px;font-weight:600;padding:10px 18px;border-radius:999px;background:var(--ink);color:#fff}",
    ".aud-btn[disabled]{opacity:.6;cursor:default}",
    ".aud-form{display:flex;gap:10px;flex-wrap:wrap}",
    ".aud-form input{font:inherit;font-size:20px;font-weight:600;letter-spacing:.32em;width:9.5ch;padding:8px 12px;border:1px solid var(--line);border-radius:12px;background:var(--surface);color:var(--text)}",
    ".aud-form input:focus{outline:2px solid var(--signal);outline-offset:1px}",
    ".aud-msg{color:var(--bad);font-size:14px}",
    "@media (prefers-color-scheme:dark){.aud-tabs button[aria-pressed=true]{background:var(--signal);color:var(--ink)}.aud-chart i{background:var(--signal)}.aud-chart span:hover i{background:#fff}.aud-btn{background:var(--signal);color:var(--ink)}}",
    "@media (max-width:640px){.aud-figs{grid-template-columns:repeat(2,minmax(0,1fr))}.aud .aud-head{flex-direction:column;align-items:flex-start}}",
  ].join("");
  document.head.appendChild(style);

  const root = document.createElement("section");
  root.className = "group aud";
  root.id = "stats";
  root.setAttribute("aria-labelledby", "aud-title");
  // La page de statut se remplace à chaque vérification : on se replace en tête du contenu.
  const mount = () => { const body = $("#live .body"); if (body && root.parentNode !== body) body.prepend(root); };
  mount();

  const header = (tools) => '<header class="aud-head"><h2 id="aud-title">Fréquentation</h2>' + (tools || "") + "</header>";

  async function post(path, body) {
    const res = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body || {}) });
    let data = {};
    try { data = await res.json(); } catch (e) {}
    return { ok: res.ok, data };
  }

  const ERRORS = {
    wait: "Un code vient d’être envoyé. Attends une minute avant d’en demander un autre.",
    quota: "Trop de codes demandés aujourd’hui. Réessaie demain.",
    mail: "L’envoi du mail a échoué. Réessaie dans un instant.",
    wrong: "Code incorrect.",
    expired: "Code expiré ou trop d’essais : demande un nouveau code.",
  };

  function login(step, error) {
    const msg = error ? '<p class="aud-msg" role="alert">' + esc(ERRORS[error] || "Une erreur est survenue. Réessaie.") + "</p>" : "";
    root.innerHTML = header() + '<div class="panel aud-login">' + (step === "code"
      ? '<p>Code envoyé à l’adresse des alertes. Il reste valable 10 minutes.</p>' +
        '<form class="aud-form" id="aud-code"><input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="······" aria-label="Code à 6 chiffres" required><button class="aud-btn">Se connecter</button></form>' +
        msg + '<button class="aud-link" data-act="send">Renvoyer un code</button>'
      : '<p>Espace privé : la fréquentation de tes sites. Pour l’ouvrir, reçois un code de connexion à l’adresse des alertes.</p>' +
        '<button class="aud-btn" data-act="send">Recevoir un code</button>' + msg) + "</div>";
    const input = $("input", root);
    if (input) input.focus();
  }

  function figure(n, one, many) {
    return "<div><dt>" + plural(n, one, many) + "</dt><dd>" + NF.format(n) + "</dd></div>";
  }

  function list(title, rows, label) {
    rows = (rows || []).slice(0, 8);
    const max = Math.max(1, ...rows.map((r) => r.n));
    const body = rows.length
      ? "<ol>" + rows.map((r) => '<li><span class="aud-k">' + esc(label ? label(r.key) : r.key) + '</span><span class="aud-n">' + NF.format(r.n) + '</span><i style="width:' + ((r.n / max) * 100).toFixed(1) + '%"></i></li>').join("") + "</ol>"
      : '<p class="aud-empty">Rien sur cette période.</p>';
    return '<section class="panel aud-card"><h3>' + title + "</h3>" + body + "</section>";
  }

  function chart(d) {
    const pts = d.series;
    if (!pts.length) return "";
    const max = Math.max(1, ...pts.map((p) => p.views));
    const label = (p) => (d.range === 1 ? p.key + " h" : DAYFMT.format(new Date(p.key + "T12:00:00Z")));
    const bars = pts.map((p) => '<span title="' + esc(label(p) + " : " + p.views + " " + plural(p.views, "visite", "visites")) + '"><i style="height:' + (p.views ? Math.max(4, (p.views / max) * 100) : 0).toFixed(1) + '%"></i></span>').join("");
    const total = pts.reduce((a, p) => a + p.views, 0);
    return '<div class="aud-chart" role="img" aria-label="' + esc(NF.format(total) + " " + plural(total, "visite", "visites") + (d.range === 1 ? " aujourd’hui, heure par heure" : " sur " + d.range + " jours, jour par jour")) + '">' + bars + "</div>" +
      '<div class="aud-axis" aria-hidden="true"><span>' + esc(label(pts[0])) + "</span><span>" + esc(d.range === 1 ? "maintenant" : "aujourd’hui") + "</span></div>";
  }

  function render(d) {
    const tabs = '<div class="aud-tabs" role="group" aria-label="Période">' + RANGES.map((r) => '<button data-range="' + r[0] + '" aria-pressed="' + (r[0] === d.range) + '">' + r[1] + "</button>").join("") + "</div>";
    const event = (k) => ((d.dims.event || []).find((x) => x.key === k) || { n: 0 }).n;
    const sites = d.sites.map((s) => ({ key: s.key, n: s.views }));
    root.innerHTML = header('<div class="aud-tools">' + tabs + '<button class="aud-link" data-act="logout">Se déconnecter</button></div>') +
      '<div class="panel aud-main"><dl class="aud-figs">' +
      figure(d.views, "visite", "visites") + figure(d.visitors, "visiteur", "visiteurs") +
      figure(event("question"), "question à l’assistant", "questions à l’assistant") + figure(event("cv"), "CV ouvert", "CV ouverts") +
      "</dl>" + chart(d) + "</div>" +
      '<div class="aud-grid">' +
      list("Sites", sites, (k) => SITE[k] || k) +
      list("Pays", d.dims.country, country) +
      list("Villes", d.dims.city, city) +
      list("Provenance", d.dims.ref) +
      list("Appareils", d.dims.device, (k) => DEVICE[k] || k) +
      list("Systèmes", d.dims.os) +
      list("Rubriques consultées", d.dims.page, page) +
      list("Actions", d.dims.event, (k) => EVENT[k] || k) +
      "</div>" +
      '<p class="aud-note">Mesure sans cookie : seulement des totaux anonymes. Tes visites ne comptent pas tant que tu es connecté.' +
      (d.range > 1 ? " Un visiteur revenu un autre jour compte une fois par jour." : "") + "</p>";
  }

  async function load() {
    try {
      const res = await fetch("/app/api/stats?range=" + range, { cache: "no-store" });
      if (res.status === 401) return login("start");
      if (!res.ok) throw new Error("HTTP " + res.status);
      render(await res.json());
    } catch (e) {
      if (!root.innerHTML) root.innerHTML = header() + '<div class="panel aud-login"><p>Fréquentation indisponible pour le moment.</p></div>';
    }
  }

  root.addEventListener("click", async (e) => {
    const b = e.target.closest("button");
    if (!b || !root.contains(b)) return;
    if (b.dataset.range) {
      range = Number(b.dataset.range);
      try { localStorage.setItem("statut-periode", String(range)); } catch (err) {}
      load();
    } else if (b.dataset.act === "send") {
      b.disabled = true;
      const r = await post("/app/api/login", { action: "send" });
      login(r.ok || r.data.error === "wait" ? "code" : "start", r.ok ? null : r.data.error || "mail");
    } else if (b.dataset.act === "logout") {
      await post("/app/api/logout");
      login("start");
    }
  });

  root.addEventListener("submit", async (e) => {
    e.preventDefault();
    const input = $("input", root);
    const code = (input.value.match(/[0-9]/g) || []).join("");
    const r = await post("/app/api/login", { action: "verify", code });
    if (r.ok) load();
    else login("code", r.data.error || "wrong");
  });

  document.addEventListener("statut:maj", () => { mount(); if ($(".aud-main", root)) load(); });
  if (location.hash === "#stats") requestAnimationFrame(() => root.scrollIntoView({ block: "start" }));
  load();
})();`;
