// Page « Fréquentation » : connexion par code e-mail, puis tableau de bord par projet et par rubrique,
// et vue « Musique » pour miles.selim.ovh (écoutes, temps d'écoute, morceau par morceau).
// Servi sur /app/stats.js et chargé par /app/frequentation. Écrit comme une chaîne : pas d'accent grave,
// ni de « ${ », ni de barre oblique inverse dans le code ci-dessous.
export const STATS_JS = `(() => {
  "use strict";
  const $ = (s, el) => (el || document).querySelector(s);
  const NF = new Intl.NumberFormat("fr-FR");
  const PCT = new Intl.NumberFormat("fr-FR", { style: "percent", maximumFractionDigits: 0 });
  const REGION = (() => { try { return new Intl.DisplayNames(["fr"], { type: "region" }); } catch (e) { return null; } })();
  const SHORT = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", timeZone: "UTC" });
  const LONG = new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "numeric", month: "long", timeZone: "UTC" });
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const plural = (n, one, many) => (n > 1 ? many : one);
  const day = (iso, fmt) => (fmt || SHORT).format(new Date(iso + "T12:00:00Z")).replace(/^1 /, "1er ").replace(/ 1 /, " 1er ");

  // Contenu du portfolio (js/data.js) : noms, catégories et ordre des projets
  const SITE = window.SITE || {};
  const PROJECTS = SITE.projects || [];
  const META = Object.fromEntries(PROJECTS.map((p) => [p.id, p]));
  const CATS = Object.fromEntries((SITE.categories || []).map((c) => [c.id, c.label]));
  const SECTIONS = [["presentation", "Présentation"], ["projets", "Projets"], ["parcours", "Parcours"], ["competences", "Compétences"], ["contact", "Contact"]];
  const DEVICE = { desktop: "Ordinateur", mobile: "Mobile", tablet: "Tablette" };
  const ACTION = {
    cv: "CV ouvert", contact: "Contact par e-mail", linkedin: "Profil LinkedIn", github: "Profil GitHub",
    assistant: "Assistant ouvert", demo: "Démo d’un projet", code: "Code d’un projet", question: "Question à l’assistant",
  };
  const QTYPE = { pro: "Parcours et projets", decale: "Questions décalées", horssujet: "Hors sujet", prive: "Vie privée", refus: "Refusées" };
  const SPLIT = ["var(--bar)", "color-mix(in srgb, var(--bar) 55%, transparent)", "color-mix(in srgb, var(--bar) 28%, transparent)"];
  const RANGES = [[1, "Aujourd’hui"], [7, "7 jours"], [30, "30 jours"], [90, "90 jours"]];
  const VUES = [["pro", "Portfolio"], ["musique", "Musique"]];
  const MACTION = { share: "Partages du son", instagram: "Profil Instagram ouvert", dm: "Message Instagram", download: "Téléchargements", request: "Demandes du fichier" };
  const country = (c) => (!c || c === "XX" ? "Inconnu" : c === "T1" ? "Réseau Tor" : (REGION && REGION.of(c)) || c);
  const city = (k) => { const i = k.indexOf("|"); return k.slice(i + 1) + ", " + country(k.slice(0, i)); };
  const title = (id) => (META[id] && META[id].title) || id;
  const duration = (s) => {
    s = Math.round(s);
    if (s < 60) return s + " s";
    const m = Math.floor(s / 60), r = s % 60;
    return m >= 60 ? Math.floor(m / 60) + " h " + String(m % 60).padStart(2, "0") : m + " min" + (r ? " " + String(r).padStart(2, "0") : "");
  };

  let range = 7;
  try { range = Number(localStorage.getItem("statut-periode")) || 7; } catch (e) {}
  let vue = "pro";
  try { vue = localStorage.getItem("statut-vue") === "musique" ? "musique" : "pro"; } catch (e) {}
  let data = null;
  let lastLoad = 0;
  const expanded = new Set();

  // ---------- Bandeau : période, chiffres clés, courbe ----------

  function tabs() {
    $("#tabs").innerHTML = RANGES.map((r) => '<button type="button" data-range="' + r[0] + '" aria-pressed="' + (r[0] === range) + '">' + r[1] + "</button>").join("");
    $("#vues").innerHTML = VUES.map((v) => '<button type="button" data-vue="' + v[0] + '" aria-pressed="' + (v[0] === vue) + '">' + v[1] + "</button>").join("");
    $("#titre").textContent = vue === "musique" ? "Musique" : "Fréquentation";
    document.title = (vue === "musique" ? "Musique" : "Fréquentation") + " · Selim Jabnoun";
  }

  function delta(now, before) {
    if (before == null || (!now && !before)) return "";
    if (!before) return '<span class="delta up">nouveau</span>';
    const r = (now - before) / before;
    if (Math.abs(r) < 0.005) return '<span class="delta flat">stable</span>';
    return '<span class="delta ' + (r > 0 ? "up" : "down") + '" title="' + NF.format(before) + ' sur la période précédente">' + (r > 0 ? "+" : "−") + PCT.format(Math.abs(r)) + "</span>";
  }

  function lede(d) {
    // Point final sans doubler celui d'un mois abrégé (« 1er déc. »)
    const dot = (t) => (t.endsWith(".") ? t : t + ".");
    const span = "Du " + day(d.from) + " au " + day(d.to);
    $("#lede").textContent = d.range === 1
      ? "Aujourd’hui, heure par heure."
      : d.prev
        ? span + ", comparé aux " + d.range + " jours précédents."
        : dot(span) + (d.since && d.since > d.from ? " Les mesures ont commencé le " + dot(day(d.since)) : "");
  }

  // Barres de la courbe (valeur prise dans chaque point de la série)
  function bars(pts, field, text) {
    const max = Math.max(1, ...pts.map((x) => x[field]));
    const chart = $("#chart");
    chart.innerHTML = pts.map((x, i) => '<span data-i="' + i + '"><i style="height:' + (x[field] ? Math.max(5, (x[field] / max) * 100) : 0).toFixed(1) + '%"></i></span>').join("");
    chart.setAttribute("aria-label", text);
    $("#axis").innerHTML = "<span>" + esc(label(pts[0], data.range)) + "</span><span>" + (data.range === 1 ? "maintenant" : "aujourd’hui") + "</span>";
  }

  function band(d) {
    const k = d.kpis, p = d.prev || {};
    lede(d);
    const item = (n, label, before) => "<div><dt>" + label + "</dt><dd>" + NF.format(n) + delta(n, before) + "</dd></div>";
    $("#kpis").innerHTML =
      item(k.visitors, plural(k.visitors, "visiteur", "visiteurs") + ", " + NF.format(k.views) + " " + plural(k.views, "visite", "visites"), p.visitors) +
      item(k.projects, plural(k.projects, "projet consulté", "projets consultés"), p.projects) +
      item(k.cv, plural(k.cv, "CV ouvert", "CV ouverts"), p.cv) +
      item(k.contacts, plural(k.contacts, "prise de contact", "prises de contact") + ' <span class="nw">(e-mail, LinkedIn)</span>', p.contacts) +
      item(k.questions, plural(k.questions, "question à l’assistant", "questions à l’assistant"), p.questions);

    const total = d.series.reduce((a, x) => a + x.views, 0);
    bars(d.series, "views", NF.format(total) + " " + plural(total, "visite", "visites") + (d.range === 1 ? " aujourd’hui, heure par heure." : " sur " + d.range + " jours, jour par jour."));
  }

  // Vue Musique : auditeurs, écoutes lancées, temps écouté, écoutes jusqu'au bout, partages et Instagram
  function bandMusic(d) {
    const k = d.kpis, p = d.prev || {};
    lede(d);
    const item = (shown, n, label, before) => "<div><dt>" + label + "</dt><dd>" + shown + delta(n, before) + "</dd></div>";
    const social = k.shares + k.instagram;
    $("#kpis").innerHTML =
      item(NF.format(k.listeners), k.listeners, plural(k.listeners, "auditeur", "auditeurs") + ", " + NF.format(k.visitors) + " " + plural(k.visitors, "visiteur", "visiteurs"), p.listeners) +
      item(NF.format(k.plays), k.plays, plural(k.plays, "écoute lancée", "écoutes lancées"), p.plays) +
      item(k.seconds ? duration(k.seconds) : "0", k.seconds, "de son écouté", p.seconds) +
      item(NF.format(k.done), k.done, plural(k.done, "écoute jusqu’au bout", "écoutes jusqu’au bout") + (k.plays ? ' <span class="nw">(' + PCT.format(k.done / k.plays) + " des écoutes)</span>" : ""), p.done) +
      item(NF.format(social), social, plural(social, "partage ou clic", "partages et clics") + " vers Instagram", d.prev ? p.shares + p.instagram : null);
    const total = d.series.reduce((a, x) => a + x.plays, 0);
    bars(d.series, "plays", NF.format(total) + " " + plural(total, "écoute lancée", "écoutes lancées") + (d.range === 1 ? " aujourd’hui, heure par heure." : " sur " + d.range + " jours, jour par jour."));
  }

  const label = (x, r) => (r === 1 ? Number(x.key) + " h" : day(x.key));

  // Infobulle de la courbe (souris, toucher)
  function tip(e) {
    const bar = e.target.closest("#chart span");
    const old = $(".tip");
    $("#chart").querySelectorAll("span.on").forEach((s) => s.classList.remove("on"));
    if (!bar || !data) { if (old) old.remove(); return; }
    const x = data.series[Number(bar.dataset.i)];
    bar.classList.add("on");
    const when = "<b>" + esc(data.range === 1 ? "De " + Number(x.key) + " h à " + (Number(x.key) + 1) + " h" : day(x.key, LONG)) + "</b><br>";
    const text = vue === "musique"
      ? when + NF.format(x.plays) + " " + plural(x.plays, "écoute lancée", "écoutes lancées") + (x.seconds ? ", " + duration(x.seconds) + " écoutées" : "") +
        "<br>" + NF.format(x.views) + " " + plural(x.views, "visite", "visites")
      : when + NF.format(x.views) + " " + plural(x.views, "visite", "visites") +
        (x.visitors != null ? ", " + NF.format(x.visitors) + " " + plural(x.visitors, "visiteur", "visiteurs") : "");
    const t = old || document.createElement("div");
    t.className = "tip";
    t.innerHTML = text;
    if (!old) $(".chart-wrap").appendChild(t);
    const box = $(".chart-wrap").getBoundingClientRect();
    const b = bar.getBoundingClientRect();
    const half = t.offsetWidth / 2;
    t.style.left = Math.min(box.width - half, Math.max(half, b.left - box.left + b.width / 2)) + "px";
  }

  // ---------- Contenu ----------

  function rank(rows, fmt, limit) {
    rows = (rows || []).slice(0, limit || 8);
    if (!rows.length) return '<p class="dim">Rien sur cette période.</p>';
    const max = Math.max(1, ...rows.map((r) => r.n));
    return '<ol class="rank">' + rows.map((r) => '<li><span>' + esc(fmt ? fmt(r.key) : r.key) + "</span><span>" + NF.format(r.n) + '</span><i style="width:' + ((r.n / max) * 100).toFixed(1) + '%"></i></li>').join("") + "</ol>";
  }

  function mini(head, rows, fmt) {
    rows = rows || [];
    return '<div class="mini"><h3>' + head + "</h3>" + (rows.length
      ? "<ol>" + rows.map((r) => "<li><span>" + esc(fmt ? fmt(r.key) : r.key) + "</span><span>" + NF.format(r.n) + "</span></li>").join("") + "</ol>"
      : '<p class="dim">Rien à afficher.</p>') + "</div>";
  }

  function spark(series) {
    if (!series || series.length < 2) return '<span class="dim">—</span>';
    const max = Math.max(1, ...series);
    const w = 104, h = 26;
    const pts = series.map((v, i) => [((i / (series.length - 1)) * w).toFixed(1), (h - (v / max) * h + 1).toFixed(1)]);
    const last = pts[pts.length - 1];
    return '<svg class="spark" viewBox="0 0 104 28" aria-hidden="true"><path d="M' + pts.map((p) => p.join(" ")).join("L") + '"/><circle cx="' + last[0] + '" cy="' + last[1] + '" r="2.4"/></svg>';
  }

  const CHEVRON = '<svg class="chev" viewBox="0 0 20 20" aria-hidden="true"><path d="M5 8l5 5 5-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  function projects(d) {
    const seen = d.projects.filter((p) => p.views || p.seconds || p.demo || p.code);
    const ids = new Set(seen.map((p) => p.key));
    const cold = PROJECTS.filter((p) => !p.hidden && !ids.has(p.id));
    const max = Math.max(1, ...seen.map((p) => p.views));
    const head = '<div class="prow phead" aria-hidden="true"><span>Projet</span><span>Consultations</span><span class="c-vis">Visiteurs</span><span class="c-time">Temps moyen</span>' +
      '<span class="c-demo" title="Clics vers la démo">Démo</span><span class="c-code" title="Clics vers le code">Code</span><span class="c-trend">' + (d.range > 1 ? "Tendance" : "") + "</span><span></span></div>";
    const rows = seen.map((p) => {
      const m = META[p.key] || {};
      const sub = m.where || CATS[m.cat] || "Projet retiré du portfolio";
      const avg = p.views ? p.seconds / p.views : 0;
      const open = expanded.has(p.key);
      const times = (n) => (n > 1 ? NF.format(n) + " fois" : "une fois");
      const summary = title(p.key) + " : " + p.views + " " + plural(p.views, "consultation", "consultations") + ", " + p.visitors + " " + plural(p.visitors, "visiteur", "visiteurs") +
        (avg ? ", temps moyen " + duration(avg) : "") + (p.demo ? ", démo ouverte " + times(p.demo) : "") + (p.code ? ", code ouvert " + times(p.code) : "") + ".";
      const brief = [["Visiteurs", NF.format(p.visitors)], ["Temps moyen", avg ? duration(avg) : ""], ["Démo ouverte", p.demo ? times(p.demo) : ""], ["Code ouvert", p.code ? times(p.code) : ""]]
        .filter((r) => r[1]).map((r) => "<li" + (r[0] === "Visiteurs" ? ' class="xs"' : "") + "><span>" + r[0] + "</span><span>" + r[1] + "</span></li>").join("");
      const cell = (n, cls) => '<span class="num ' + cls + '">' + (n ? NF.format(n) : '<span class="dim">—</span>') + "</span>";
      return '<div class="pitem"><button type="button" class="prow" data-project="' + esc(p.key) + '" aria-expanded="' + open + '" aria-controls="pd-' + esc(p.key) + '" aria-label="' + esc(summary + " Afficher le détail.") + '">' +
        '<span class="pname"><strong>' + esc(title(p.key)) + "</strong><span>" + esc(sub) + "</span></span>" +
        '<span class="meter"><b>' + NF.format(p.views) + '</b><i><span style="width:' + ((p.views / max) * 100).toFixed(1) + '%"></span></i></span>' +
        '<span class="num c-vis">' + NF.format(p.visitors) + "</span>" +
        '<span class="c-time">' + (avg ? duration(avg) : '<span class="dim">—</span>') + "</span>" +
        cell(p.demo, "c-demo") + cell(p.code, "c-code") +
        '<span class="c-trend">' + (d.range > 1 ? spark(p.series) : "") + "</span>" + CHEVRON + "</button>" +
        '<div class="pdetail" id="pd-' + esc(p.key) + '"' + (open ? "" : " hidden") + ">" +
        '<div class="mini s-only"><h3>En bref</h3><ol>' + brief + "</ol></div>" +
        mini("D’où viennent ses visiteurs", p.sources) + mini("Pays", p.countries, country) + mini("Appareils", p.devices, (k) => DEVICE[k] || k) +
        '<p class="note">' + (p.seconds ? "Temps passé au total sur ce projet : " + duration(p.seconds) + ". " : "") +
        (p.views > p.visitors && p.visitors ? "Certains visiteurs l’ont rouvert plusieurs fois." : "") + "</p></div></div>";
    }).join("");
    const coldList = cold.length
      ? '<details class="cold"><summary>' + cold.length + " " + plural(cold.length, "projet pas encore consulté", "projets pas encore consultés") + " sur cette période</summary><ul>" +
        cold.map((p) => "<li>" + esc(p.title) + "</li>").join("") + "</ul></details>"
      : "";
    return '<section class="block" aria-labelledby="h-projets"><header><h2 id="h-projets">Projets</h2><p>Clique sur un projet pour voir d’où viennent ses visiteurs.</p></header>' +
      '<div class="panel">' + (seen.length ? head + rows : '<p class="empty">Aucun projet ouvert sur cette période.</p>') + coldList + "</div></section>";
  }

  function sections(d) {
    const portfolio = d.sites.find((s) => s.key === "portfolio") || { visitors: 0 };
    const by = Object.fromEntries(d.sections.map((s) => [s.key, s]));
    const rows = SECTIONS.map(([key, name]) => {
      const s = by[key] || { views: 0, visitors: 0, seconds: 0 };
      const share = portfolio.visitors ? Math.min(1, s.visitors / portfolio.visitors) : 0;
      return '<div class="srow"><span class="sname">' + name + '</span><span class="share"><i><span style="width:' + (share * 100).toFixed(1) + '%"></span></i><b>' + PCT.format(share) + "</b></span>" +
        '<span class="num c-views">' + NF.format(s.views) + "</span><span>" + (s.views && s.seconds ? duration(s.seconds / s.views) : '<span class="dim">—</span>') + "</span></div>";
    }).join("");
    return '<section class="block" aria-labelledby="h-rubriques"><header><h2 id="h-rubriques">Ce qui est consulté</h2><p>Part des visiteurs du portfolio qui ont ouvert chaque rubrique.</p></header>' +
      '<div class="panel"><div class="srow shead" aria-hidden="true"><span>Rubrique</span><span>Visiteurs qui l’ont vue</span><span class="c-views">Vues</span><span>Temps moyen</span></div>' + rows + "</div></section>";
  }

  function devices(d) {
    const total = d.devices.reduce((a, r) => a + r.n, 0);
    if (!total) return '<p class="dim">Rien sur cette période.</p>';
    const parts = d.devices.slice(0, 3);
    return '<div class="split">' + parts.map((r, i) => '<span style="width:' + ((r.n / total) * 100).toFixed(1) + "%;background:" + SPLIT[i] + '"></span>').join("") + "</div>" +
      '<div class="legend">' + parts.map((r, i) => '<div><span><i style="background:' + SPLIT[i] + '"></i>' + esc(DEVICE[r.key] || r.key) + "</span><span>" + PCT.format(r.n / total) + "</span></div>").join("") + "</div>";
  }

  function audience(d) {
    return '<section class="block" aria-labelledby="h-audience"><header><h2 id="h-audience">D’où viennent les visiteurs</h2><p>' + (vue === "musique" ? "À l’arrivée sur le site." : "À l’arrivée sur chaque site.") + '</p></header><div class="grid">' +
      '<div class="panel card"><h3>Provenance</h3>' + rank(d.sources) + "</div>" +
      '<div class="panel card"><h3>Pays</h3>' + rank(d.countries, country, 6) + "<h4>Villes</h4>" + rank(d.cities, city, 5) + "</div>" +
      '<div class="panel card"><h3>Appareils</h3>' + devices(d) + "<h4>Systèmes</h4>" + rank(d.systems, null, 5) + "</div>" +
      "</div></section>";
  }

  function actions(d) {
    const ask = d.sites.find((s) => s.key === "ask") || { views: 0, visitors: 0 };
    const questions = d.kpis.questions;
    return '<section class="block" aria-labelledby="h-actions"><header><h2 id="h-actions">Actions et assistant</h2></header><div class="grid two">' +
      '<div class="panel card"><h3>Actions des visiteurs</h3>' + rank(d.actions, (k) => ACTION[k] || k) + "</div>" +
      '<div class="panel card"><h3>Ask Selim</h3><div class="pair"><div><p class="big">' + NF.format(ask.views) + "</p><p>" + plural(ask.views, "ouverture", "ouvertures") + " de l’assistant</p></div>" +
      '<div><p class="big">' + NF.format(questions) + "</p><p>" + plural(questions, "question posée", "questions posées") + "</p></div></div>" +
      "<h4>Types de questions</h4>" + rank(d.questionTypes, (k) => QTYPE[k] || k) + "</div>" +
      "</div></section>";
  }

  // ---------- Vue Musique ----------

  function tracks(d) {
    const CAT = Object.fromEntries((d.catalog || []).map((t) => [t.id, t]));
    const seen = d.tracks.filter((t) => t.plays || t.seconds);
    const ids = new Set(seen.map((t) => t.key));
    const cold = (d.catalog || []).filter((t) => !ids.has(t.id));
    const max = Math.max(1, ...seen.map((t) => t.plays));
    const head = '<div class="mrow phead" aria-hidden="true"><span>Morceau</span><span>Écoutes lancées</span><span class="c-lis">Auditeurs</span><span class="c-avg">Écoute moyenne</span>' +
      '<span class="c-done">Jusqu’au bout</span><span class="c-trend">' + (d.range > 1 ? "Tendance" : "") + "</span><span></span></div>";
    const rows = seen.map((t) => {
      const c = CAT[t.key] || {};
      const name = c.title || t.key;
      const sub = c.title ? [c.style, c.bpm ? c.bpm + " BPM" : ""].filter(Boolean).join(", ") : "Morceau retiré du site";
      const avg = t.plays ? t.seconds / t.plays : 0;
      const part = c.duration && avg ? Math.min(1, avg / c.duration) : null;
      const doneRate = t.plays ? t.done / t.plays : null;
      const open = expanded.has("m:" + t.key);
      const summary = name + " : " + t.plays + " " + plural(t.plays, "écoute lancée", "écoutes lancées") + ", " + t.listeners + " " + plural(t.listeners, "auditeur", "auditeurs") +
        (avg ? ", écoute moyenne " + duration(avg) : "") + (doneRate != null ? ", " + PCT.format(doneRate) + " jusqu’au bout" : "") + ".";
      const cover = c.cover ? '<img src="' + esc(c.cover) + '" alt="" loading="lazy" width="42" height="42">' : '<span class="ph" aria-hidden="true"></span>';
      return '<div class="mitem"><button type="button" class="mrow" data-track="' + esc(t.key) + '" aria-expanded="' + open + '" aria-controls="md-' + esc(t.key) + '" aria-label="' + esc(summary + " Afficher le détail.") + '">' +
        '<span class="tname">' + cover + '<span class="pname"><strong>' + esc(name) + "</strong><span>" + esc(sub) + "</span></span></span>" +
        '<span class="meter"><b>' + NF.format(t.plays) + '</b><i><span style="width:' + ((t.plays / max) * 100).toFixed(1) + '%"></span></i></span>' +
        '<span class="num c-lis">' + NF.format(t.listeners) + "</span>" +
        '<span class="avg c-avg">' + (avg ? "<b>" + duration(avg) + "</b>" + (part != null ? "<span>" + PCT.format(part) + " du morceau</span>" : "") : '<span class="dim">—</span>') + "</span>" +
        '<span class="num c-done">' + (doneRate != null ? PCT.format(doneRate) : '<span class="dim">—</span>') + "</span>" +
        '<span class="c-trend">' + (d.range > 1 ? spark(t.series) : "") + "</span>" + CHEVRON + "</button>" +
        '<div class="pdetail" id="md-' + esc(t.key) + '"' + (open ? "" : " hidden") + ">" +
        '<div class="mini s-only"><h3>En bref</h3><ol><li class="xs"><span>Auditeurs</span><span>' + NF.format(t.listeners) + "</span></li>" +
        (avg ? "<li><span>Écoute moyenne</span><span>" + duration(avg) + "</span></li>" : "") +
        (doneRate != null ? "<li><span>Jusqu’au bout</span><span>" + PCT.format(doneRate) + "</span></li>" : "") + "</ol></div>" +
        mini("D’où viennent les écoutes", t.sources) + mini("Pays", t.countries, country) + mini("Appareils", t.devices, (k) => DEVICE[k] || k) +
        '<p class="note">' + (t.seconds ? "Temps écouté au total : " + duration(t.seconds) + ". " : "") +
        (c.duration ? "Le morceau dure " + duration(c.duration) + ". " : "") +
        (t.plays > t.listeners && t.listeners ? "Certains auditeurs l’ont écouté plusieurs fois." : "") + "</p></div></div>";
    }).join("");
    const coldList = cold.length
      ? '<details class="cold"><summary>' + cold.length + " " + plural(cold.length, "morceau pas encore écouté", "morceaux pas encore écoutés") + " sur cette période</summary><ul>" +
        cold.map((t) => "<li>" + esc(t.title) + "</li>").join("") + "</ul></details>"
      : "";
    return '<section class="block" aria-labelledby="h-morceaux"><header><h2 id="h-morceaux">Morceaux</h2><p>Une écoute compte quand le son est lancé ; « jusqu’au bout » quand il est écouté jusqu’à la fin.</p></header>' +
      '<div class="panel">' + (seen.length ? head + rows : '<p class="empty">Aucune écoute sur cette période.</p>') + coldList + "</div></section>";
  }

  function hours(list) {
    const max = Math.max(1, ...list);
    if (!list.some((n) => n)) return '<p class="dim">Rien sur cette période.</p>';
    return '<div class="hours" role="img" aria-label="Écoutes lancées selon l’heure de la journée, heure de Paris">' +
      list.map((n, h) => '<span title="' + h + " h : " + NF.format(n) + " " + plural(n, "écoute", "écoutes") + '"><i style="height:' + (n ? Math.max(4, (n / max) * 100) : 0).toFixed(1) + '%"></i></span>').join("") +
      '</div><div class="haxis" aria-hidden="true"><span>0 h</span><span>6 h</span><span>12 h</span><span>18 h</span><span>23 h</span></div>';
  }

  function listening(d) {
    const k = d.kpis;
    const rate = k.visitors ? Math.min(1, k.listeners / k.visitors) : 0;
    const perListener = k.listeners ? k.seconds / k.listeners : 0;
    return '<section class="block" aria-labelledby="h-ecoute"><header><h2 id="h-ecoute">Écoute et actions</h2></header><div class="grid">' +
      '<div class="panel card"><h3>Qui lance un son</h3><div class="pair"><div><p class="big">' + (k.visitors ? PCT.format(rate) : "—") + "</p><p>des visiteurs lancent un son</p></div>" +
      '<div><p class="big">' + (perListener ? duration(perListener) : "—") + "</p><p>d’écoute par auditeur</p></div></div></div>" +
      '<div class="panel card"><h3>Heures des écoutes</h3>' + hours(d.hours || []) + "</div>" +
      '<div class="panel card"><h3>Actions des visiteurs</h3>' + rank(d.actions, (key) => MACTION[key] || key) + "</div>" +
      "</div></section>";
  }

  function render(d) {
    data = d;
    if (vue === "musique" && d.live) addListening(d.live);
    document.body.classList.remove("locked");
    document.body.classList.add("in");
    tabs();
    if (vue === "musique") {
      bandMusic(d);
      $("#main").innerHTML = tracks(d) + listening(d) + audience(d);
    } else {
      band(d);
      $("#main").innerHTML = projects(d) + sections(d) + audience(d) + actions(d);
    }
    if (d.since) {
      let p = $("#since");
      if (!p) { p = document.createElement("p"); p.id = "since"; $("#foot").appendChild(p); }
      p.textContent = "Mesures depuis le " + day(d.since, new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })) + ". Un visiteur revenu un autre jour compte une fois par jour.";
    }
  }

  // ---------- Connexion ----------

  const ERRORS = {
    wait: "Un code vient d’être envoyé. Attends une minute avant d’en demander un autre.",
    quota: "Trop de codes demandés aujourd’hui. Réessaie demain.",
    mail: "L’envoi du mail a échoué. Réessaie dans un instant.",
    wrong: "Code incorrect.",
    expired: "Code expiré ou trop d’essais : demande un nouveau code.",
  };

  function login(step, error) {
    data = null;
    if (ws) { try { ws.close(); } catch (e) {} }
    document.body.classList.add("locked");
    document.body.classList.remove("in");
    $("#lede").textContent = "Espace privé : la fréquentation de tes sites, projet par projet.";
    const msg = error ? '<p class="err" role="alert">' + esc(ERRORS[error] || "Une erreur est survenue. Réessaie.") + "</p>" : "";
    $("#main").innerHTML = '<section class="block"><div class="panel login">' + (step === "code"
      ? "<p>Code envoyé à l’adresse des alertes. Il reste valable 10 minutes.</p>" +
        '<form class="code" id="code"><input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="······" aria-label="Code à 6 chiffres" required><button class="btn">Se connecter</button></form>' +
        msg + '<button type="button" class="link" data-act="send">Renvoyer un code</button>'
      : "<p>Pour ouvrir cet espace, reçois un code de connexion à l’adresse des alertes.</p>" +
        '<button type="button" class="btn" data-act="send">Recevoir un code</button>' + msg) + "</div></section>";
    const input = $("#code input");
    if (input) input.focus();
  }

  async function post(path, body) {
    const res = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body || {}) });
    let out = {};
    try { out = await res.json(); } catch (e) {}
    return { ok: res.ok, data: out };
  }

  async function load() {
    try {
      const asked = vue;
      const res = await fetch("/app/api/stats?range=" + range + (vue === "musique" ? "&site=musique" : ""), { cache: "no-store" });
      if (asked !== vue) return; // vue changée pendant le chargement
      if (res.status === 401) return login("start");
      if (!res.ok) throw new Error("HTTP " + res.status);
      const json = await res.json();
      if (asked === vue) { lastLoad = Date.now(); render(json); connect(); liveView(); }
    } catch (e) {
      if (!data) $("#lede").textContent = "Fréquentation indisponible pour le moment. Réessaie dans un instant.";
    }
  }

  // ---------- Interactions ----------

  document.addEventListener("click", async (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.range) {
      range = Number(b.dataset.range);
      try { localStorage.setItem("statut-periode", String(range)); } catch (err) {}
      tabs();
      load();
    } else if (b.dataset.vue) {
      if (b.dataset.vue === vue) return;
      vue = b.dataset.vue;
      try { localStorage.setItem("statut-vue", vue); } catch (err) {}
      tabs();
      $("#lede").textContent = "Chargement…";
      load();
    } else if (b.dataset.track) {
      const id = b.dataset.track;
      const open = b.getAttribute("aria-expanded") !== "true";
      b.setAttribute("aria-expanded", String(open));
      $("#md-" + CSS.escape(id)).hidden = !open;
      if (open) expanded.add("m:" + id); else expanded.delete("m:" + id);
    } else if (b.dataset.project) {
      const id = b.dataset.project;
      const open = b.getAttribute("aria-expanded") !== "true";
      b.setAttribute("aria-expanded", String(open));
      $("#pd-" + CSS.escape(id)).hidden = !open;
      if (open) expanded.add(id); else expanded.delete(id);
    } else if (b.dataset.act === "send") {
      b.disabled = true;
      const r = await post("/app/api/login", { action: "send" });
      login(r.ok || r.data.error === "wait" ? "code" : "start", r.ok ? null : r.data.error || "mail");
    } else if (b.id === "logout") {
      await post("/app/api/logout");
      login("start");
    }
  });

  document.addEventListener("submit", async (e) => {
    e.preventDefault();
    const code = ($("#code input").value.match(/[0-9]/g) || []).join("");
    const r = await post("/app/api/login", { action: "verify", code });
    if (r.ok) load();
    else login("code", r.data.error || "wrong");
  });

  const chart = $("#chart");
  chart.addEventListener("pointermove", tip);
  chart.addEventListener("pointerdown", tip);
  chart.addEventListener("pointerleave", () => { const t = $(".tip"); if (t) t.remove(); chart.querySelectorAll("span.on").forEach((s) => s.classList.remove("on")); });

  // ---------- En direct : chaque mesure arrive par WebSocket et met le tableau à jour sans relire la base ----------

  let ws = null, wsTry = 0, resync = false, later = null, redraw = null;
  const liveNow = new Map(); // auditeurs en cours : empreinte courte → fin de validité (horloge de la page)

  function connect() {
    if (ws || !data) return;
    try { ws = new WebSocket((location.protocol === "https:" ? "wss://" : "ws://") + location.host + "/app/api/live"); } catch (e) { ws = null; return; }
    ws.onopen = () => {
      wsTry = 0;
      if (resync) { resync = false; load(); } // rattrape les mesures arrivées pendant la coupure
      liveView();
    };
    ws.onmessage = (e) => { let ev = null; try { ev = JSON.parse(e.data); } catch (err) { return; } onLive(ev); };
    // Connexion perdue (mise à jour du service, réseau) : nouvel essai de plus en plus espacé, sans relire
    // la base à chaque fois ; en attendant, la page se recharge toutes les 2 minutes comme avant.
    ws.onclose = () => {
      ws = null;
      resync = true;
      liveView();
      if (data) setTimeout(connect, Math.min(60000, 1000 * Math.pow(2, wsTry++)));
    };
  }
  setInterval(() => { if (ws && ws.readyState === 1) ws.send("ping"); }, 45000);

  // Rechargement complet, au plus tard dans « ms » (un seul en attente)
  function soon(ms) {
    if (later) return;
    later = setTimeout(() => { later = null; if (!document.hidden) load(); }, ms);
  }

  function addListening(list) {
    const now = Date.now();
    (list || []).forEach((x) => liveNow.set(x[0], now + x[1]));
  }

  function onLive(ev) {
    if (!ev || !data) return;
    if (ev.s === "miles") {
      if (ev.off) liveNow.delete(ev.off);
      addListening(ev.live);
    }
    if (vue === "musique" && ev.s === "miles") {
      // plusieurs mesures rapprochées : un seul nouvel affichage
      if (applyMusic(ev) && !redraw) redraw = setTimeout(() => { redraw = null; if (data && vue === "musique") render(data); }, 250);
    } else if (vue === "pro" && ev.s !== "miles") {
      soon(60000); // vue Portfolio : relue au plus une fois par minute pendant les visites
    }
    liveView();
  }

  function bumpRank(list, key, n) {
    if (!list || !key) return;
    const r = list.find((x) => x.key === key);
    if (r) r.n += n || 1; else list.push({ key: key, n: n || 1 });
    list.sort((a, b) => b.n - a.n);
  }

  // Applique une mesure aux chiffres déjà affichés ; renvoie false quand il faut tout recharger (nouveau jour)
  function applyMusic(ev) {
    const d = data, k = d.kpis;
    let pt;
    if (d.range === 1) {
      let last = d.series.length ? Number(d.series[d.series.length - 1].key) : -1;
      while (last < Number(ev.h)) { last++; d.series.push({ key: String(last).padStart(2, "0"), views: 0, plays: 0 }); }
      pt = d.series.find((x) => x.key === ev.h);
    } else {
      pt = d.series[d.series.length - 1];
    }
    if (!pt || d.to !== ev.day) { soon(500); return false; }
    if (ev.v) {
      k.views++; pt.views++;
      if (ev.nv) { k.visitors++; if (pt.visitors != null) pt.visitors++; }
      bumpRank(d.sources, ev.r); bumpRank(d.countries, ev.c); bumpRank(d.cities, ev.city); bumpRank(d.devices, ev.dev); bumpRank(d.systems, ev.os);
    }
    if (ev.nl) k.listeners++;
    const track = (id) => {
      let t = d.tracks.find((x) => x.key === id);
      if (!t) { t = { key: id, plays: 0, listeners: 0, seconds: 0, done: 0, series: d.range > 1 ? d.series.map(() => 0) : [], sources: [], countries: [], devices: [] }; d.tracks.push(t); }
      return t;
    };
    (ev.p || []).forEach((id) => {
      const t = track(id);
      k.plays++; pt.plays++; t.plays++;
      if (t.series.length) t.series[t.series.length - 1]++;
      if ((ev.nlt || []).indexOf(id) >= 0) t.listeners++;
      bumpRank(t.sources, ev.r); bumpRank(t.countries, ev.c); bumpRank(t.devices, ev.dev);
      if (d.hours) d.hours[Number(ev.h)]++;
    });
    (ev.l || []).forEach((pair) => {
      const t = track(pair[0]);
      t.seconds += pair[1]; k.seconds += pair[1];
      if (pt.seconds != null) pt.seconds += pair[1];
    });
    (ev.d || []).forEach((id) => { track(id).done++; k.done++; });
    (ev.a || []).forEach((a) => {
      bumpRank(d.actions, a);
      if (a === "share") k.shares++;
      if (a === "instagram" || a === "dm") k.instagram++;
    });
    d.tracks.sort((a, b) => b.plays - a.plays || b.seconds - a.seconds);
    return true;
  }

  // Pastille « en direct » : connexion ouverte, et dans la vue Musique le nombre de personnes en train d'écouter
  function liveView() {
    const el = $("#live");
    const on = !!(ws && ws.readyState === 1 && data);
    el.hidden = !on;
    if (!on) return;
    const now = Date.now();
    liveNow.forEach((until, id) => { if (until <= now) liveNow.delete(id); });
    const n = liveNow.size;
    el.classList.toggle("idle", vue === "musique" && !n);
    const text = vue === "musique"
      ? (n ? n + " " + plural(n, "personne écoute", "personnes écoutent") + " en ce moment" : "Personne n’écoute en ce moment")
      : "En direct";
    if (el.lastChild.textContent !== text) el.lastChild.textContent = text; // annoncé seulement quand il change
  }
  setInterval(liveView, 1000);

  // Rechargement complet de temps en temps pour recaler les chiffres (5 min en direct, 2 min sinon)
  setInterval(() => {
    if (document.hidden || !data) return;
    const every = ws && ws.readyState === 1 ? 300000 : 120000;
    if (Date.now() - lastLoad >= every) load();
  }, 30000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden && data) { load(); connect(); } });

  tabs();
  load();
})();`;
