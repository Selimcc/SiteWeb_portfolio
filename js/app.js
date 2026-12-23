/* ============================================================
   Rendu et navigation. Le contenu vient de js/data.js.
   Liens : #presentation, #projets, #projets/<id>, #parcours, #contact
   ============================================================ */
(() => {
  "use strict";

  const S = window.SITE;
  const P = S.person;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const rich = (s) => esc(s).replace(/\*(.+?)\*/g, '<span class="hl">$1</span>');
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  const VIEWS = [
    { id: "presentation", label: "Présentation" },
    { id: "projets", label: "Projets" },
    { id: "parcours", label: "Parcours" },
    { id: "competences", label: "Compétences" },
    { id: "contact", label: "Contact" },
  ];
  const ALIASES = { "": "presentation", accueil: "presentation", moi: "presentation" };
  const catOrder = Object.fromEntries(S.categories.map((c, i) => [c.id, i]));
  // Ordre d'affichage : par catégorie, et dans chaque catégorie les projets illustrés (champ `image`) d'abord
  const PROJECTS = S.projects.filter((p) => !p.hidden)
    .sort((a, b) => catOrder[a.cat] - catOrder[b.cat] || !!b.image - !!a.image);
  const projectsById = Object.fromEntries(PROJECTS.map((p) => [p.id, p]));
  const catById = Object.fromEntries(S.categories.map((c) => [c.id, c]));
  const inCat = (id) => PROJECTS.filter((p) => p.cat === id);
  // Trois états de projet (champ `status` de data.js), chacun avec sa couleur. Un libellé inconnu se range dans « En cours ».
  const STATUS_CLASS = { "en ligne": "on", "en cours": "wip", "terminé": "end" };
  const statusClass = (status) => STATUS_CLASS[String(status).trim().toLowerCase()] || "wip";
  const initials = P.name.split(" ").map((w) => w[0]).join("");

  const state = { view: null, filter: "all", open: null, navToken: 0, lastFocus: null };

  /* ---------------- Transitions (View Transitions API) ----------------
     `kind` pose une classe sur <html> le temps de la transition ; le CSS décide de ce qui bouge :
     "nav" (changement de rubrique), "filter" (les cartes se réordonnent), "proj" (la carte devient la fiche).
     Sans prise en charge, ou si l'utilisateur limite les animations, renvoie null : l'appelant fait sans. */
  const root = document.documentElement;
  const canVT = typeof document.startViewTransition === "function" && !reduce;
  let vtToken = 0;
  function vt(kind, update, back = false) {
    if (!canVT || document.visibilityState !== "visible") return null;
    const token = ++vtToken;
    root.classList.remove("vt-nav", "vt-filter", "vt-proj", "vt-back");
    root.classList.add("vt", `vt-${kind}`);
    root.classList.toggle("vt-back", back);
    const t = document.startViewTransition(update);
    t.ready.catch(() => {});   // transition remplacée par une plus récente (clics rapprochés) : rien à signaler
    t.finished.catch(() => {}).finally(() => {
      if (token === vtToken) root.classList.remove("vt", "vt-nav", "vt-filter", "vt-proj", "vt-back");
    });
    return t;
  }

  /* ---------------- Icônes (traits simples) ---------------- */
  const PATHS = {
    pin: '<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
    download: '<path d="M12 4v11m0 0-4-4m4 4 4-4M5 19h14"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3.5 6.5 8.5 6 8.5-6"/>',
    ext: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
    arrow: '<path d="M5 12h14m-6-6 6 6-6 6"/>',
    copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 20c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
    code: '<path d="m8 8-4 4 4 4m8-8 4 4-4 4m-6 3 4-14"/>',
    file: '<path d="M14 3H7a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V7z"/><path d="M14 3v4h4M9 13h6M9 17h6"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    chat: '<path d="M21 11.5a8.4 8.4 0 0 1-12.3 7.5L3 21l2-5.4A8.5 8.5 0 1 1 21 11.5z"/><path d="M8.5 11.5h.01M12 11.5h.01M15.5 11.5h.01"/>',
    award: '<circle cx="12" cy="9" r="6"/><path d="m8.5 13.8-1.5 7.2 5-2.8 5 2.8-1.5-7.2"/>',
    expand: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  };
  const icon = (n, s = 18) => `<svg class="ico" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[n]}</svg>`;

  /* ---------------- Composants ---------------- */
  // Projets surveillés (champ live) : le badge suit l'état réel publié par la page de statut.
  const liveState = {};
  const LIVE_LABEL = { up: "En ligne", down: "Indisponible" };
  const badge = (status, live) => {
    const st = live && LIVE_LABEL[liveState[live]] ? liveState[live] : null;
    const attrs = live ? ` data-live="${esc(live)}"${st ? ' title="Vérifié toutes les 10 minutes"' : ""}` : "";
    return st
      ? `<span class="badge live ${st}"${attrs}>${LIVE_LABEL[st]}</span>`
      : `<span class="badge ${statusClass(status)}"${attrs}>${esc(status)}</span>`;
  };
  const tags = (list, max, el = "div") => `<${el} class="tags">${list.slice(0, max ?? list.length).map((t) => `<span class="tag">${esc(t)}</span>`).join("")}</${el}>`;

  // `span` : largeur de la carte dans la vitrine des projets illustrés (grille de 6 colonnes)
  const projectCard = (p, i, span) => `
    <button class="pcard st${p.image ? " has-img" : ""}" style="--i:${i};--vt:p-${esc(p.id)};--c:var(--c-${p.cat})${span ? `;--span:${span}` : ""}" data-project="${esc(p.id)}">
      <span class="pc-in">
        ${p.image ? `<span class="thumb"><img src="${esc(p.image)}" alt="" width="1600" height="900" loading="lazy" decoding="async"></span>` : ""}
        <span class="pc-body">
          <span class="pc-top"><span>${esc(p.where)}</span>${badge(p.status, p.live)}</span>
          <strong class="pc-title">${esc(p.title)}<span class="pc-go">${icon("arrow", 16)}</span></strong>
          <span class="pc-txt">${rich(p.tagline)}</span>
          ${tags(p.stack, 3, "span")}
        </span>
      </span>
    </button>`;

  // Vitrine : 3 cartes par rangée, la fin de liste passe à 2 par rangée pour ne jamais laisser de trou ;
  // un projet seul prend toute la largeur. (Sur écran étroit, le CSS reprend la main.)
  const showcaseSpans = (n) => {
    if (n === 1) return [6];
    const spans = Array(n).fill(2);
    if (n % 3 === 1) spans.fill(3, n - 4);
    else if (n % 3 === 2) spans.fill(3, n - 2);
    return spans;
  };

  /* ---------------- Colonne profil ---------------- */
  function renderSide() {
    $("#side").innerHTML = `
      <div class="side-top">
        <div class="avatar"><img src="${esc(P.photo)}" alt="Portrait de ${esc(P.name)}" decoding="async"><span class="initials" aria-hidden="true">${esc(initials)}</span></div>
        <div><p class="name">${esc(P.name)}</p><p class="role">${esc(P.title)}</p></div>
        <a class="btn btn-sm cv-mini" href="${esc(P.cv)}" target="_blank" rel="noopener">CV</a>
      </div>
      <p class="status"><span class="dot" aria-hidden="true"></span>${esc(P.status)}</p>
      <ul class="meta">${P.meta.map((m) => `<li>${icon(m.icon, 16)}<span>${esc(m.text)}</span></li>`).join("")}</ul>
      <nav class="vnav" id="nav" aria-label="Navigation principale">
        <span class="seg-pill" aria-hidden="true"></span>
        ${VIEWS.map((v, i) => `<button data-nav="${v.id}"><span class="num">0${i + 1}</span>${v.label}</button>`).join("")}
      </nav>
      <div class="side-foot">
        <a class="btn btn-block" href="${esc(P.cv)}" target="_blank" rel="noopener">${icon("download", 17)} Télécharger mon CV</a>
        <div class="side-links">
          <a href="${esc(P.linkedin)}" target="_blank" rel="noopener">LinkedIn</a>
          <a href="${esc(P.github)}" target="_blank" rel="noopener">GitHub</a>
          <a href="mailto:${esc(P.email)}">E-mail</a>
        </div>
      </div>`;
  }

  /* ---------------- Vues ---------------- */
  function viewPresentation() {
    const A = S.about;
    const now = projectsById[P.now];
    const stats = P.stats.map((s) => {
      const v = String(s.value).replace("{projects}", PROJECTS.length);
      return `<div class="stat"><p class="v"${/^\d+$/.test(v) ? ` data-num="${v}"` : ""}>${esc(v)}</p><p class="l">${esc(s.label)}</p></div>`;
    }).join("");
    const words = P.rotate || [];
    const rot = words.length
      ? `<span class="sr-only">${esc(words[0])}</span><span class="rot" aria-hidden="true">${words.map((w, i) => `<span class="${i ? "" : "on"}">${esc(w)}</span>`).join("")}</span>`
      : "";
    // La ponctuation qui suit {rotate} est intégrée à chaque mot pour éviter un espace flottant
    const m = P.headline.match(/\{rotate\}([.!?…]?)/);
    const punct = m ? m[1] : "";
    const rotP = punct ? rot.replace(/<\/span>(?=<span|<\/span>$)/g, `${esc(punct)}</span>`) : rot;
    // Titre découpé mot à mot (chaque mot se lève à l'arrivée) ; le mot qui défile compte pour un mot
    const word = (html, i) => `<span class="w" style="--w:${i}"><span>${html}</span></span>`;
    const headline = P.headline.replace(`{rotate}${punct}`, "{rotate}").split(/\s+/)
      .map((w, i) => word(w === "{rotate}" ? rotP : rich(w), i)).join(" ");
    const featured = (P.featured || []).map((id) => projectsById[id]).filter(Boolean);
    return `
    <section class="view" data-view="presentation" aria-labelledby="t-presentation">
      <div class="hero">
        <div class="hero-main">
          <p class="kicker st" style="--i:0">Présentation</p>
          <h1 class="title display" id="t-presentation">${headline}</h1>
          <div class="summary st" style="--i:3">${A.summary.map((t) => `<p>${rich(t)}</p>`).join("")}</div>
          <div class="hero-cta st" style="--i:4">
            <a class="btn btn-lg" href="#projets">Voir mes ${PROJECTS.length} projets ${icon("arrow", 17)}</a>
            <a class="btn btn-sec btn-lg" href="#contact">Me contacter</a>
          </div>
        </div>
        <div class="stats st" style="--i:5">${stats}</div>
      </div>
      <div class="two">
        ${now ? `
        <a class="card feature st" style="--i:6" href="#presentation/${esc(now.id)}">
          <p class="label"><span class="dot" aria-hidden="true"></span>En ce moment</p>
          <h3>${esc(now.title)}</h3>
          <p class="txt">${rich(now.tagline)}</p>
          <span class="link">Voir le projet ${icon("arrow", 15)}</span>
        </a>` : ""}
        <div class="card approach st" style="--i:7">
          <p class="label">Ma façon de travailler</p>
          <ul>${A.approach.map((x) => `<li><strong>${esc(x.title)}</strong><span>${esc(x.text)}</span></li>`).join("")}</ul>
        </div>
      </div>
      ${featured.length ? `
      <div class="highlights st" style="--i:8">
        <div class="hl-head"><p class="label">Projets phares</p><a class="link" href="#projets">Voir les ${PROJECTS.length} projets ${icon("arrow", 15)}</a></div>
        <div class="hl-grid">${featured.map((p) => `
          <button class="mini" data-project="${esc(p.id)}" style="--c:var(--c-${p.cat})">
            <span class="mini-top"><span class="cat"><span class="cdot"></span>${esc(catById[p.cat].label)}</span>${icon("arrow", 15)}</span>
            <strong>${esc(p.title)}</strong>
            <span class="mini-txt">${rich(p.tagline)}</span>
          </button>`).join("")}
        </div>
      </div>` : ""}
      <p class="interests st" style="--i:9"><strong>En dehors du travail</strong>${A.interests.map((x) => `<span class="chip">${esc(x)}</span>`).join("")}</p>
    </section>`;
  }

  function viewProjects() {
    const filters = [{ id: "all", label: "Tous", n: PROJECTS.length }, ...S.categories.map((c) => ({ id: c.id, label: c.label, n: inCat(c.id).length }))];
    const tabs = filters.map((f) => `
      <button role="tab" id="tab-${f.id}" aria-controls="pgroups" data-tab="${f.id}" aria-selected="${f.id === state.filter}">
        ${esc(f.label)} <span class="count">${f.n}</span>
      </button>`).join("");
    return `
    <section class="view" data-view="projets" aria-labelledby="t-projets">
      <div class="st" style="--i:0"><p class="kicker">Projets</p><h2 class="title" id="t-projets">Ce que j'ai réalisé</h2></div>
      <div class="filterbar st" style="--i:1">
        <div class="seg tabs" role="tablist" aria-label="Filtrer les projets"><span class="seg-pill" aria-hidden="true"></span>${tabs}</div>
        <p class="fb-hint" id="fb-hint"></p>
      </div>
      <div id="pgroups" role="tabpanel"></div>
    </section>`;
  }

  function viewPath() {
    const J = S.journey;
    const tl = (items) => `<ul class="tl">${items.map((e, i) => `
      <li style="--d:${i}"><p class="date">${esc(e.date)}</p><h3>${esc(e.title)}</h3><p class="org">${esc(e.org)}</p>${e.text ? `<p>${esc(e.text)}</p>` : ""}</li>`).join("")}</ul>`;
    return `
    <section class="view" data-view="parcours" aria-labelledby="t-parcours">
      <div class="vh-row st" style="--i:0">
        <div><p class="kicker">Parcours</p><h2 class="title" id="t-parcours">Expérience et formation</h2></div>
        <a class="btn btn-sec" href="${esc(P.cv)}" target="_blank" rel="noopener">${icon("download", 16)} CV complet en PDF</a>
      </div>
      <div class="path">
        <div class="card st" style="--i:1"><p class="label">Expérience</p>${tl(J.experience)}</div>
        <div class="path-side">
          <div class="card st" style="--i:2"><p class="label">Formation</p>${tl(J.education)}</div>
          ${(J.engagements || []).length ? `<div class="card st" style="--i:3"><p class="label">Engagements</p>${tl(J.engagements)}</div>` : ""}
        </div>
      </div>
    </section>`;
  }

  function viewSkills() {
    const J = S.journey;
    return `
    <section class="view" data-view="competences" aria-labelledby="t-competences">
      <p class="kicker st" style="--i:0">Compétences</p>
      <h2 class="title st" style="--i:0" id="t-competences">Ce que je sais faire</h2>
      <div class="certs st" style="--i:1">${(J.certifications || []).map((c) => `
        <div class="card cert"><span class="ic">${icon("award", 22)}</span><span><strong>${esc(c.title)}</strong><span>${esc(c.org)}</span></span></div>`).join("")}
      </div>
      <div class="skills">${J.skills.map((g, i) => `
        <div class="card skill st" style="--i:${i + 2}"><h4>${esc(g.group)}</h4><div class="tags">${g.items.map((t, j) => `<span class="tag" style="--t:${j}">${esc(t)}</span>`).join("")}</div></div>`).join("")}
      </div>
    </section>`;
  }

  function viewContact() {
    const row = (ic, lbl, val, href, act) => `
      <${href ? `a href="${esc(href)}" target="_blank" rel="noopener"` : "div"} class="crow">
        <span class="ic">${icon(ic, 20)}</span>
        <span><span class="lbl">${lbl}</span><br><span class="val">${esc(val)}</span></span>
        <span class="act">${act}</span>
      </${href ? "a" : "div"}>`;
    const av = P.availability || [];
    return `
    <section class="view" data-view="contact" aria-labelledby="t-contact">
      <p class="kicker st" style="--i:0">Contact</p>
      <h2 class="title st" style="--i:0" id="t-contact">Échangeons</h2>
      <p class="desc st" style="--i:1">Une opportunité en data, en IA ou dans le cloud, une mission freelance ou simplement une question : je réponds volontiers.</p>
      <div class="contact-grid">
        <div class="contact-list st" style="--i:2">
          ${row("mail", "E-mail", P.email, null, `<button class="btn btn-sec btn-sm" id="copy-mail">${icon("copy", 15)} Copier</button><a class="btn btn-sm" href="mailto:${esc(P.email)}">Écrire</a>`)}
          ${row("user", "LinkedIn", P.linkedin.replace(/^https?:\/\/(www\.)?/, ""), P.linkedin, icon("ext", 17))}
          ${row("code", "GitHub", P.github.replace(/^https?:\/\/(www\.)?/, ""), P.github, icon("ext", 17))}
          ${row("file", "CV", "Télécharger en PDF", P.cv, icon("download", 17))}
        </div>
        ${av.length ? `
        <aside class="card avail st" style="--i:3">
          <p class="label"><span class="dot" aria-hidden="true"></span>Disponibilité</p>
          <dl>${av.map((a) => `<div><dt>${esc(a.label)}</dt><dd>${esc(a.value)}</dd></div>`).join("")}</dl>
          <a class="btn btn-block" href="mailto:${esc(P.email)}">${icon("mail", 16)} Me proposer un échange</a>
        </aside>` : ""}
      </div>
      <div class="cta-band st" style="--i:4">
        <div><p class="cta-t">Vous recrutez en data, IA ou cloud ?</p><p class="cta-s">Mon CV résume mon parcours en une page, et mes ${PROJECTS.length} projets sont détaillés sur ce site.</p></div>
        <div class="cta-b"><a class="btn btn-light" href="${esc(P.cv)}" target="_blank" rel="noopener">${icon("download", 16)} Télécharger le CV</a><a class="btn btn-outline-light" href="#projets">Voir les projets ${icon("arrow", 15)}</a></div>
      </div>
      <p class="foot st" style="--i:5">© ${new Date().getFullYear()} ${esc(P.name)} · ${esc(P.location)}${P.statusPage ? ` · <a class="svc-status" id="svc-status" href="${esc(P.statusPage)}" target="_blank" rel="noopener"><span class="sdot" hidden></span><span id="svc-status-txt">État des services</span></a> · <span style="white-space:nowrap" title="Totaux anonymes (pays, provenance, type d'appareil), sans cookie ni donnée personnelle conservée">Audience mesurée sans cookie</span>` : ""}</p>
    </section>`;
  }

  function drawerContent(p) {
    const labels = { github: "Code sur GitHub", demo: "Voir la démo", architecture: "Voir l'architecture" };
    const links = Object.entries(p.links || {}).filter(([, url]) => url)
      .map(([k, url]) => k === "architecture"
        ? `<button type="button" class="btn btn-sm" data-arch="${esc(url)}" data-ev="demo" aria-haspopup="dialog">${esc(labels[k])} ${icon("expand", 15)}</button>`
        : `<a class="btn btn-sm${k === "demo" ? "" : " btn-sec"}" href="${esc(url)}" target="_blank" rel="noopener" data-ev="${k === "demo" ? "demo" : "code"}">${esc(labels[k] || k)} ${icon("ext", 15)}</a>`).join("");
    return `
      ${p.image ? `<div class="thumb"><img src="${esc(p.image)}" alt=""></div>` : ""}
      <div class="d-head">
        <div class="pc-top"><span>${esc(p.where)}${p.year ? ` · ${esc(p.year)}` : ""}</span>${badge(p.status, p.live)}</div>
        <h2 id="d-title">${esc(p.title)}</h2>
        <p>${rich(p.tagline)}</p>
      </div>
      <div class="d-sec"><h4>Contexte</h4><p>${rich(p.context)}</p></div>
      <div class="d-sec"><h4>Ce que j'ai fait</h4><ul>${p.did.map((d) => `<li>${rich(d)}</li>`).join("")}</ul></div>
      ${p.figure ? `<figure class="d-fig"><a href="${esc(p.figure)}" target="_blank" rel="noopener" title="Ouvrir la figure en grand"><img src="${esc(p.figure)}" alt="${esc(p.figureNote || "")}" loading="lazy" decoding="async"></a>${p.figureNote ? `<figcaption>${esc(p.figureNote)}</figcaption>` : ""}</figure>` : ""}
      <div class="d-sec"><h4>Ce que j'en retiens</h4><p class="learned">${rich(p.learned)}</p></div>
      <div class="d-sec"><h4>Outils</h4>${tags(p.stack)}</div>
      ${links ? `<div class="d-links">${links}</div>` : ""}`;
  }

  /* ---------------- Indicateurs animés (nav + onglets) ---------------- */
  function movePill(seg) {
    const pill = seg && $(".seg-pill", seg);
    const active = seg && $('[aria-current="page"],[aria-selected="true"]', seg);
    if (!pill || !active || !seg.offsetParent) return;
    pill.style.setProperty("--x", active.offsetLeft + "px");
    pill.style.setProperty("--y", active.offsetTop + "px");
    pill.style.setProperty("--w", active.offsetWidth + "px");
    pill.style.setProperty("--h", active.offsetHeight + "px");
  }
  const moveAllPills = () => { movePill($("#nav")); movePill($(".tabs")); };

  /* ---------------- Projets ---------------- */
  const currentList = () => (state.filter === "all" ? PROJECTS : inCat(state.filter));
  function renderGrid(animate) {
    const cats = state.filter === "all" ? S.categories : [catById[state.filter]];
    let n = 0;
    $("#pgroups").innerHTML = cats.map((c) => {
      const list = inCat(c.id);
      if (!list.length) return "";
      const shown = list.filter((p) => p.image), rest = list.filter((p) => !p.image);
      const spans = showcaseSpans(shown.length);
      return `
      <section class="pgroup" style="--c:var(--c-${c.id})">
        <div class="pg-head"><h3><span class="cdot"></span>${esc(c.label)}<span class="count">${list.length}</span></h3><p>${esc(c.desc)}</p></div>
        ${shown.length ? `<div class="pgrid show">${shown.map((p, i) => projectCard(p, Math.min(n++, 9), spans[i])).join("")}</div>` : ""}
        ${rest.length ? `<div class="pgrid">${rest.map((p) => projectCard(p, Math.min(n++, 9))).join("")}</div>` : ""}
      </section>`;
    }).join("");
    $("#fb-hint").textContent = state.filter === "all"
      ? `${PROJECTS.length} projets · cliquez sur une catégorie pour filtrer`
      : `${currentList().length} projets · ${catById[state.filter].label}`;
    $$("[data-tab]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === state.filter)));
    movePill($(".tabs"));
    const box = $("#pgroups");
    box.classList.remove("is-switching");
    if (animate && !reduce) { void box.offsetWidth; box.classList.add("is-switching"); }
  }

  function setFilter(f, animate = true) {
    if (f !== "all" && !catById[f]) return;
    if (f === state.filter && f !== "all") f = "all";   // recliquer sur une catégorie active = tout réafficher
    if (f === state.filter) return;
    state.filter = f;
    if (!animate || !vt("filter", () => renderGrid(false))) renderGrid(animate);
    const bar = $(".filterbar");
    if (bar && bar.getBoundingClientRect().top < 0) bar.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
  }

  const drawer = $("#drawer");
  // Carte visible à l'écran pour ce projet : c'est elle qui s'agrandit en fiche (et la fiche y retourne)
  function sourceCard(id) {
    return $$(`.view:not([hidden]) [data-project="${CSS.escape(id)}"]`).find((el) => {
      const r = el.getBoundingClientRect();
      return r.width && r.bottom > 0 && r.top < innerHeight;
    });
  }

  function openProject(id) {
    const p = projectsById[id];
    if (!p) return;
    if (!currentList().includes(p)) setFilter("all", false);
    const stepping = state.open && state.open !== id;
    const list = currentList();
    const dir = stepping ? Math.sign(list.indexOf(p) - list.findIndex((x) => x.id === state.open)) : 0;
    if (!state.open) state.lastFocus = document.activeElement;
    state.open = id;
    const body = $("#drawer-body");
    $("#drawer-pos").textContent = `${catById[p.cat].label} · ${list.indexOf(p) + 1} / ${list.length}`;
    drawer.style.setProperty("--c", `var(--c-${p.cat})`);
    body.innerHTML = drawerContent(p);
    body.scrollTop = 0;
    document.title = `${p.title} · ${P.name}`;
    // Précédent / Suivant : le contenu glisse dans le sens du déplacement (la classe reste jusqu'à la
    // prochaine ouverture : la retirer à la fermeture relancerait l'animation d'entrée du contenu)
    body.style.setProperty("--dir", dir || 1);
    body.classList.toggle("is-stepping", !!stepping && !reduce);
    if (!drawer.hidden) return;
    const reveal = () => {
      drawer.hidden = false;
      document.body.classList.add("locked");
      drawer.classList.add("open");
    };
    const src = sourceCard(id);
    if (src && canVT) {
      src.style.viewTransitionName = "proj";
      const t = vt("proj", () => { src.style.viewTransitionName = ""; reveal(); });
      if (!t) { src.style.viewTransitionName = ""; reveal(); }
    } else {
      drawer.hidden = false;
      document.body.classList.add("locked");
      requestAnimationFrame(() => requestAnimationFrame(() => drawer.classList.add("open")));
    }
    setTimeout(() => $(".drawer-bar .icon-btn").focus({ preventScroll: true }), 60);
  }

  function closeProject() {
    if (!state.open) return;
    const src = sourceCard(state.open);
    state.open = null;
    setViewTitle(state.view);   // l'onglet du navigateur reprend le nom de la rubrique
    const hide = () => {
      drawer.classList.remove("open");
      drawer.hidden = true;
      document.body.classList.remove("locked");
    };
    const t = src && vt("proj", () => { hide(); src.style.viewTransitionName = "proj"; }, true);   // true : sens « fermeture » pour le CSS
    if (t) t.finished.catch(() => {}).finally(() => (src.style.viewTransitionName = ""));
    else {
      drawer.classList.remove("open");
      document.body.classList.remove("locked");
      setTimeout(() => { if (!state.open) drawer.hidden = true; }, reduce ? 0 : 450);
    }
    state.lastFocus?.focus?.({ preventScroll: true });
  }

  function stepProject(dir) {
    const list = currentList();
    const i = list.findIndex((p) => p.id === state.open);
    location.hash = `${state.view}/${list[(i + dir + list.length) % list.length].id}`;
  }

  /* ---------------- Vue plein écran d'un projet (lien `architecture`) ----------------
     L'iframe n'est créée qu'au clic, pour que la page (une scène 3D) ne se charge pas avant.
     Avec ?overlay, la page affiche sa propre croix ; un clic dessus, ou Échap quand le focus y est,
     envoie postMessage({ type: "architecture:close" }). */
  let arch = null;
  function openArchitecture(btn) {
    if (arch) return;
    const url = btn.dataset.arch;
    const box = document.createElement("div");
    box.className = "arch";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "true");
    box.setAttribute("aria-label", "Architecture du pipeline");
    const frame = document.createElement("iframe");
    frame.title = "Architecture du pipeline";
    frame.setAttribute("allow", "fullscreen");
    frame.src = `${url}${url.includes("?") ? "&" : "?"}overlay`;
    box.append(frame);
    // Le reste de la page devient inerte (ni clic ni Tab derrière la vue) et ne défile plus
    const behind = [...document.body.children].filter((el) => !el.inert);
    document.body.append(box);
    behind.forEach((el) => (el.inert = true));
    document.documentElement.classList.add("arch-open");
    arch = { box, frame, btn, behind };
    frame.addEventListener("load", () => { if (arch?.frame === frame) frame.focus(); });
    frame.focus();
  }

  function closeArchitecture(restoreFocus = true) {
    if (!arch) return;
    const { box, btn, behind } = arch;
    arch = null;
    behind.forEach((el) => (el.inert = false));
    document.documentElement.classList.remove("arch-open");
    box.remove();
    if (restoreFocus && btn.isConnected) btn.focus({ preventScroll: true });
  }

  /* ---------------- Navigation entre vues ---------------- */
  const setViewTitle = (view) => {
    document.title = view === "presentation" ? `${P.name} · Ingénieur Data & IA` : `${VIEWS.find((v) => v.id === view).label} · ${P.name}`;
  };

  function show(view, animate) {
    view = ALIASES[view] ?? view;
    if (!VIEWS.some((v) => v.id === view)) view = "presentation";
    if (view === state.view) return;
    const token = ++state.navToken;
    const prev = state.view && $(`.view[data-view="${state.view}"]`);
    const next = $(`.view[data-view="${view}"]`);
    const order = (id) => VIEWS.findIndex((v) => v.id === id);
    const back = state.view !== null && order(view) < order(state.view);
    state.view = view;

    $$("#nav button").forEach((b) => (b.dataset.nav === view ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current")));
    movePill($("#nav"));
    $(`#nav [data-nav="${view}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: reduce ? "auto" : "smooth" });
    setViewTitle(view);

    const enter = () => {
      if (token !== state.navToken) return;
      $$(".view").forEach((v) => { if (v !== next) { v.hidden = true; v.classList.remove("is-leaving", "is-entering"); } });
      next.hidden = false;
      next.classList.remove("is-leaving", "is-entering");
      window.scrollTo({ top: 0, behavior: "instant" });
      if (animate && !reduce) { void next.offsetWidth; next.classList.add("is-entering"); }
      if (view === "projets") requestAnimationFrame(() => movePill($(".tabs")));
      if (view === "presentation") countUp();
    };
    if (!prev || !animate || reduce) enter();
    else if (!vt("nav", enter, back)) { prev.classList.add("is-leaving"); setTimeout(enter, 140); }
  }

  function route() {
    closeArchitecture(false);   // retour arrière du navigateur : la vue plein écran se ferme avec la fiche
    const [view, id] = location.hash.replace(/^#\/?/, "").split("/");
    show(view, state.view !== null);
    if (id && projectsById[id]) openProject(id);
    else closeProject();
    trackPage();
  }

  /* ---------------- Animations ---------------- */
  function countUp() {
    $$("[data-num]").forEach((el) => {
      const target = Number(el.dataset.num);
      if (reduce || target < 2) { el.textContent = target; return; }
      const t0 = performance.now(), dur = 1100;
      const tick = (t) => {
        const k = Math.min(1, (t - t0) / dur);
        el.textContent = Math.round(target * (1 - Math.pow(1 - k, 3)));
        if (k < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  }

  function startRotator() {
    const rot = $(".rot");
    if (!rot || reduce) return;
    const words = $$("span", rot);
    if (words.length < 2) return;
    let i = 0;
    setInterval(() => {
      if (state.view !== "presentation" || document.hidden) return;
      const cur = words[i]; i = (i + 1) % words.length;
      cur.classList.remove("on"); cur.classList.add("out");
      words[i].classList.remove("out"); words[i].classList.add("on");
      setTimeout(() => cur.classList.remove("out"), 600);
    }, 2800);
  }

  // Halo lumineux qui suit le curseur sur les cartes ; les cartes projet s'inclinent légèrement vers lui
  function spotlight() {
    if (!matchMedia("(hover: hover)").matches) return;
    document.addEventListener("pointermove", (e) => {
      const c = e.target.closest?.(".pcard,.feature,.skill,.cert,.mini,.avail,.stat");
      if (!c) return;
      const r = c.getBoundingClientRect();
      const x = e.clientX - r.left, y = e.clientY - r.top;
      c.style.setProperty("--mx", `${x}px`);
      c.style.setProperty("--my", `${y}px`);
      if (!reduce && c.matches(".pcard,.mini")) {
        c.style.setProperty("--ry", `${((x / r.width) - 0.5) * 5}deg`);
        c.style.setProperty("--rx", `${(0.5 - (y / r.height)) * 5}deg`);
      }
    }, { passive: true });
  }

  /* Fond de page : un champ de points parcouru par une onde lente, qui se soulève sous le curseur.
     Dessiné seulement quand il est à l'écran et que l'onglet est visible ; figé si l'utilisateur
     limite les animations. */
  function dotField() {
    const host = $("#app");
    const cv = document.createElement("canvas");
    cv.className = "field";
    cv.setAttribute("aria-hidden", "true");
    host.prepend(cv);
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const GAP = 26, REACH = 170;
    let w = 0, h = 0, mx = -1e4, my = -1e4, raf = 0, last = 0, onScreen = true, box = null;
    function draw(t) {
      ctx.clearRect(0, 0, w, h);
      for (let y = GAP / 2; y < h; y += GAP) {
        for (let x = GAP / 2; x < w; x += GAP) {
          const wave = Math.sin(x * 0.011 + y * 0.019 + t * 0.0008) * 0.5 + 0.5;
          const dx = x - mx, dy = y - my, d = Math.hypot(dx, dy);
          const k = d < REACH ? (1 - d / REACH) ** 2 : 0;
          const px = k ? x + (dx / (d || 1)) * k * 9 : x, py = k ? y + (dy / (d || 1)) * k * 9 : y;
          ctx.fillStyle = `rgba(30,58,138,${(0.07 + wave * 0.13 + k * 0.55).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(px, py, 0.9 + wave * 0.55 + k * 2.4, 0, 6.2832);
          ctx.fill();
        }
      }
    }
    const size = () => {
      const dpr = Math.min(devicePixelRatio || 1, 2);
      w = host.clientWidth; h = Math.min(680, Math.round(innerHeight * 0.85));
      cv.width = w * dpr; cv.height = h * dpr;
      cv.style.height = h + "px";
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      box = null;
      draw(performance.now());
    };
    const loop = (t) => {
      raf = 0;
      if (!onScreen || document.hidden) return;
      if (t - last > 30) { last = t; draw(t); }
      raf = requestAnimationFrame(loop);
    };
    const wake = () => { if (!raf && !reduce && onScreen && !document.hidden) raf = requestAnimationFrame(loop); };
    addEventListener("pointermove", (e) => {
      box ||= cv.getBoundingClientRect();
      mx = e.clientX - box.left; my = e.clientY - box.top;
    }, { passive: true });
    addEventListener("scroll", () => (box = null), { passive: true });
    document.documentElement.addEventListener("pointerleave", () => { mx = my = -1e4; });
    document.addEventListener("visibilitychange", wake);
    new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; wake(); }).observe(cv);
    new ResizeObserver(size).observe(host);
    size();
    wake();
  }

  /* ---------------- Mesure d'audience (sans cookie, totaux anonymes sur status.selim.ovh) ----------------
     Une mesure à l'arrivée (pays, provenance, appareil), puis une à chaque rubrique ou projet ouvert,
     avec le temps passé (onglet visible) sur le précédent, et une par action (CV, contact, LinkedIn,
     GitHub, démo ou code d'un projet). Rien n'est envoyé si le navigateur demande à ne pas être suivi. */
  const audience = {
    url: P.statusPage ? `${P.statusPage}/app/api/hit` : null,
    off: navigator.webdriver || navigator.globalPrivacyControl === true || navigator.doNotTrack === "1",
    route: null, // rubrique affichée : « contact », ou « projets/shred » quand un projet est ouvert
    ms: 0,
    since: document.visibilityState === "visible" ? performance.now() : null,
  };
  function beacon(data) {
    if (!audience.url || audience.off) return;
    try { navigator.sendBeacon(audience.url, JSON.stringify({ r: document.referrer, ...data })); } catch { /* mesure facultative */ }
  }
  // Secondes passées, onglet visible, sur la rubrique affichée depuis la dernière mesure
  function spent() {
    const now = performance.now();
    const ms = audience.ms + (audience.since === null ? 0 : now - audience.since);
    audience.ms = 0;
    if (audience.since !== null) audience.since = now;
    const s = Math.round(ms / 1000);
    return audience.route && s > 0 ? { [audience.route]: s } : {};
  }
  function trackPage() {
    const route = state.open ? `${state.view}/${state.open}` : state.view;
    if (route === audience.route) return;
    const arrival = audience.route === null;
    const t = spent();
    audience.route = route;
    beacon(arrival ? { k: "view", p: route } : { k: "more", p: route, t });
  }
  function trackHidden() {
    if (document.visibilityState === "visible") {
      if (audience.since === null) audience.since = performance.now();
      return;
    }
    if (audience.since === null) return;
    const t = spent();
    audience.since = null;
    if (Object.keys(t).length) beacon({ k: "more", t });
  }
  function trackClick(e) {
    const a = e.target.closest("a[href], [data-ask], [data-ev], #copy-mail");
    if (!a) return;
    const href = a.getAttribute("href") || "";
    let ev = a.dataset.ev
      || (a.hasAttribute("data-ask") ? "assistant"
      : a.id === "copy-mail" || href.startsWith("mailto:") ? "contact"
      : href === P.cv ? "cv"
      : href === P.linkedin ? "linkedin"
      : href === P.github ? "github" : null);
    if ((ev === "demo" || ev === "code") && state.open) ev += `:${state.open}`;
    if (ev) beacon({ k: "more", e: [ev] });
  }

  /* ---------------- Ask Selim (assistant IA, servi par ask.selim.ovh) ---------------- */
  function renderAsk() {
    if (!P.assistant) return;
    document.body.insertAdjacentHTML("beforeend", `
      <button class="ask-fab" data-ask aria-haspopup="dialog" aria-label="Une question ? Demandez à mon assistant IA" title="Une question ? Demandez à mon assistant IA">${icon("chat", 18)}<span>Une question ?</span></button>
      <div class="askp" id="askp" hidden>
        <div class="drawer-backdrop" data-ask-close></div>
        <aside class="askp-panel" role="dialog" aria-modal="true" aria-labelledby="askp-title">
          <div class="drawer-bar">
            <span class="askp-title"><strong id="askp-title">Ask Selim</strong><span>Assistant IA · répond à partir de mon CV et de mes projets</span></span>
            <button class="icon-btn" data-ask-close aria-label="Fermer">${icon("close", 18)}</button>
          </div>
          <iframe title="Ask Selim, l'assistant du portfolio"></iframe>
        </aside>
      </div>`);
  }

  let askReturn = null; // élément à refocaliser à la fermeture

  function openAsk() {
    const panel = $("#askp");
    if (!panel || !panel.hidden) return;
    askReturn = document.activeElement;
    const frame = $("iframe", panel);
    // Souris/clavier : le champ de saisie est prêt dès l'ouverture (pas sur mobile, pour ne pas sortir le clavier)
    const focusFrame = () => matchMedia("(pointer:fine)").matches && panel.classList.contains("open") && frame.focus();
    if (!frame.src) {
      frame.addEventListener("load", focusFrame, { once: true });
      frame.src = `${P.assistant}/?embed=1`;
    }
    panel.hidden = false;
    document.body.classList.add("locked");
    requestAnimationFrame(() => requestAnimationFrame(() => panel.classList.add("open")));
    setTimeout(focusFrame, 400);
  }

  function closeAsk() {
    const panel = $("#askp");
    if (!panel || panel.hidden) return;
    panel.classList.remove("open");
    if (!state.open) document.body.classList.remove("locked");
    setTimeout(() => (panel.hidden = true), reduce ? 0 : 450);
    askReturn?.focus?.({ preventScroll: true });
  }

  // Voyant « tous mes services sont en ligne » (pied de la page Contact), lu en direct sur la page de statut.
  async function loadStatus() {
    const el = $("#svc-status");
    if (!el) return;
    try {
      const res = await fetch(`${P.statusPage}/api/status`, { cache: "no-store" });
      const data = await res.json();
      for (const svc of data.services || []) liveState[svc.id] = svc.status;
      $$("[data-live]").forEach((el) => {
        const st = liveState[el.dataset.live];
        if (!LIVE_LABEL[st]) return;
        el.className = `badge live ${st}`;
        el.textContent = LIVE_LABEL[st];
        el.title = "Vérifié toutes les 10 minutes";
      });
      if (data.overall === "pending") return;
      el.classList.toggle("down", data.overall === "down");
      $("#svc-status-txt").textContent = data.overall === "down" ? `${data.down} service${data.down > 1 ? "s" : ""} en panne` : "Tous mes services sont en ligne";
      $(".sdot", el).hidden = false;
    } catch {
      /* page de statut injoignable : le lien « État des services » reste tel quel */
    }
  }

  /* ---------------- Init ---------------- */
  function init() {
    renderSide();
    $("#app").insertAdjacentHTML("beforeend", viewPresentation() + viewProjects() + viewPath() + viewSkills() + viewContact());
    $$(".view").forEach((v) => (v.hidden = true));
    $(".drawer-bar .icon-btn").innerHTML = icon("close", 18);
    renderGrid(false);
    renderAsk();

    // Photo absente → initiales
    const av = $(".avatar"), img = $("img", av);
    const noPhoto = () => av.classList.add("no-photo");
    img.addEventListener("error", noPhoto);
    if (img.complete && !img.naturalWidth) noPhoto();

    // Clics délégués
    document.addEventListener("click", (e) => {
      const t = e.target.closest("[data-nav],[data-tab],[data-project],[data-close],[data-step],[data-ask],[data-ask-close],[data-arch],#copy-mail");
      if (!t) return;
      if (t.dataset.arch) openArchitecture(t);
      else if (t.hasAttribute("data-ask")) openAsk();
      else if (t.hasAttribute("data-ask-close")) closeAsk();
      else if (t.dataset.nav) location.hash = t.dataset.nav;
      else if (t.dataset.tab) setFilter(t.dataset.tab);
      else if (t.dataset.project) location.hash = `${state.view}/${t.dataset.project}`;
      else if (t.hasAttribute("data-close")) location.hash = state.view;
      else if (t.dataset.step) stepProject(Number(t.dataset.step));
      else if (t.id === "copy-mail") {
        navigator.clipboard?.writeText(P.email).then(() => {
          const html = t.innerHTML;
          t.textContent = "Copié";
          setTimeout(() => (t.innerHTML = html), 1500);
        });
      }
    });

    // Clavier : Échap ferme, ←/→ change de projet
    document.addEventListener("keydown", (e) => {
      if (arch) { if (e.key === "Escape") closeArchitecture(); return; }   // vue plein écran : Échap ne ferme qu'elle
      if (e.key === "Escape" && !$("#askp")?.hidden) return closeAsk();
      if (!state.open) return;
      if (e.key === "Escape") location.hash = state.view;
      if (e.key === "ArrowRight") stepProject(1);
      if (e.key === "ArrowLeft") stepProject(-1);
    });

    // Échap pressé dans l'iframe de l'assistant (le focus y est, la page ne reçoit pas la touche)
    addEventListener("message", (e) => {
      if (e.data === "ask:close" && P.assistant && e.origin === new URL(P.assistant).origin) closeAsk();
      // Croix ou Échap dans la vue plein écran (seul le message de son iframe est écouté)
      if (arch && e.source === arch.frame.contentWindow && e.data?.type === "architecture:close") closeArchitecture();
    });

    addEventListener("hashchange", route);
    const setStick = () => document.documentElement.style.setProperty("--stick", (innerWidth < 1024 ? $("#side").offsetHeight : 0) + "px");
    setStick();
    addEventListener("resize", () => requestAnimationFrame(() => { moveAllPills(); setStick(); }), { passive: true });
    document.fonts?.ready.then(moveAllPills);

    route();
    document.addEventListener("click", trackClick, true);
    document.addEventListener("visibilitychange", trackHidden);
    addEventListener("pagehide", () => { if (audience.since !== null) { const t = spent(); audience.since = null; if (Object.keys(t).length) beacon({ k: "more", t }); } });
    if (!reduce) $(`.view[data-view="${state.view}"]`).classList.add("is-entering");
    if (state.view === "presentation") countUp();
    startRotator();
    spotlight();
    dotField();
    loadStatus();
    requestAnimationFrame(moveAllPills);
  }

  init();
})();
