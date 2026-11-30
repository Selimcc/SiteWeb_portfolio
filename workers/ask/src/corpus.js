// Découpe le contenu du portfolio (objet SITE de js/data.js) en fiches courtes, une par sujet,
// pour la recherche sémantique. Chaque fiche se suffit à elle-même.

// À incrémenter quand le découpage change : l'index est alors recalculé à la question suivante.
export const CORPUS_VERSION = "2";

const clean = (s) => String(s ?? "").replace(/\*(.+?)\*/g, "$1").replace(/\{rotate\}/g, "").replace(/\s+/g, " ").trim();
const list = (a) => (Array.isArray(a) ? a.map(clean).filter(Boolean) : []);

export function buildChunks(site) {
  const P = site.person || {};
  const J = site.journey || {};
  const A = site.about || {};
  const cats = Object.fromEntries((site.categories || []).map((c) => [c.id, c.label]));
  const chunks = [];
  const add = (id, title, text) => chunks.push({ id, title, text: clean(`${title}. ${text}`) });

  add(
    "profil",
    `Profil de ${P.name}`,
    [
      `${P.name}, ${P.title}. ${P.status}.`,
      clean(P.headline) + (P.rotate?.length ? ` (${list(P.rotate).join(", ")})` : ""),
      ...list(A.summary),
      ...(P.meta || []).map((m) => clean(m.text)),
    ].join(" "),
  );

  add(
    "disponibilite",
    "Disponibilité, recherche d'emploi et contact",
    [
      ...(P.availability || []).map((a) => `${clean(a.label)} : ${clean(a.value)}.`),
      ...(P.stats || []).map((s) => `${clean(s.label)} : ${clean(String(s.value).replace("{projects}", String((site.projects || []).filter((p) => !p.hidden).length)))}.`),
      `Contact : ${P.email}. LinkedIn : ${P.linkedin}. GitHub : ${P.github}. CV en PDF : https://selim.ovh/${P.cv}. Portfolio : https://selim.ovh.`,
    ].join(" "),
  );

  add(
    "facon-de-travailler",
    "Façon de travailler, qualités et centres d'intérêt",
    [
      ...(A.approach || []).map((a) => `${clean(a.title)} : ${clean(a.text)}`),
      `En dehors du travail : ${list(A.interests).join(", ")}.`,
    ].join(" "),
  );

  (J.experience || []).forEach((e, i) =>
    add(`experience-${i}`, `Expérience professionnelle : ${clean(e.title)} chez ${clean(e.org)}`, `Période : ${clean(e.date)}. ${clean(e.text)}`),
  );

  add(
    "formation",
    "Formation et diplômes",
    (J.education || []).map((e) => `${clean(e.date)} : ${clean(e.title)}, ${clean(e.org)}${e.text ? ` (${clean(e.text)})` : ""}.`).join(" "),
  );

  if ((J.certifications || []).length) {
    add("certifications", "Certifications", J.certifications.map((c) => `${clean(c.title)} (${clean(c.org)}).`).join(" "));
  }

  if ((J.engagements || []).length) {
    add("engagements", "Engagements associatifs et bénévolat", J.engagements.map((e) => `${clean(e.title)}, ${clean(e.org)} : ${clean(e.text)}`).join(" "));
  }

  add(
    "competences",
    "Compétences techniques, langages, outils et langues",
    (J.skills || []).map((g) => `${clean(g.group)} : ${list(g.items).join(", ")}.`).join(" "),
  );

  for (const p of site.projects || []) {
    const links = Object.entries(p.links || {})
      .filter(([, u]) => u)
      .map(([k, u]) => `${k === "github" ? "code" : k} : ${u}`)
      .join(", ");
    add(
      `projet-${p.id}`,
      `Projet « ${clean(p.title)} »`,
      [
        `Catégorie : ${cats[p.cat] || p.cat}${p.hidden ? " (projet secondaire, non mis en avant)" : ""}. Cadre : ${clean(p.where)}.`,
        p.year ? `Période : ${clean(p.year)}.` : "",
        `Statut : ${clean(p.status)}.`,
        clean(p.tagline),
        `Contexte : ${clean(p.context)}`,
        `Réalisations : ${list(p.did).join(" ")}`,
        `Ce qu'il en retient : ${clean(p.learned)}`,
        `Technologies : ${list(p.stack).join(", ")}.`,
        links ? `Liens : ${links}.` : "",
      ].filter(Boolean).join(" "),
    );
  }

  // Ce site lui-même : l'assistant et la page de statut sont aussi des projets de Selim.
  add(
    "ask-selim",
    "Ask Selim (cet assistant) et la page de statut",
    [
      "Selim a conçu et mis en ligne lui-même Ask Selim, l'assistant de ce portfolio : un assistant RAG qui répond aux questions des visiteurs à partir du contenu du portfolio.",
      "Chaque nuit, un Worker Cloudflare relit le contenu du site, le découpe en fiches et calcule leurs embeddings avec le modèle bge-m3 de Workers AI. Les vecteurs sont stockés dans un Durable Object avec SQLite.",
      "À chaque question, il retrouve les fiches les plus proches, puis Mistral Small 3.1 rédige la réponse en streaming.",
      "Garde-fous : modération des questions par Llama Guard 3, classement de chaque question (professionnelle, décalée, hors sujet, privée), réponses limitées aux faits du portfolio, quotas par visiteur et par jour.",
      "Selim a aussi créé une page de statut, status.selim.ovh : un Worker vérifie ses sites et applications toutes les 10 minutes, garde l'historique et l'alerte par e-mail en cas de panne.",
      "Le tout fonctionne sur l'offre gratuite de Cloudflare.",
    ].join(" "),
  );

  return chunks;
}
