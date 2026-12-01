// Mesure d'audience des sites de Selim, sans cookie ni identifiant stocké chez le visiteur.
// Chaque page envoie un « beacon » à status.selim.ovh/app/api/hit ; le Worker n'en garde que des
// totaux par jour : pays, ville, provenance, type d'appareil, système, heure, rubrique, actions.
// Les visiteurs uniques sont comptés avec une empreinte du jour (sel aléatoire renouvelé chaque jour
// et effacé ensuite), comme Plausible. Les totaux sont gardés 13 mois.

// Sites autorisés à envoyer des mesures, d'après l'en-tête Origin
export const SITES = {
  "https://selim.ovh": "portfolio",
  "https://www.selim.ovh": "portfolio",
  "https://ask.selim.ovh": "ask",
  "https://status.selim.ovh": "status",
};

// Actions mesurées, éventuellement précisées : « demo:shred » (démo du projet Shred), « question:pro »
// (type de question posée à l'assistant).
const EVENT = /^(cv|contact|linkedin|github|assistant|demo|code|question)(:[a-z0-9-]{1,40})?$/;

const BOTS = /bot|crawl|spider|slurp|preview|headless|lighthouse|pagespeed|monitor|curl|wget|python|axios|node-fetch|go-http|java\/|okhttp/i;
export const isBot = (ua) => !ua || BOTS.test(ua);

export function device(ua) {
  if (/iPad|Tablet|Android(?!.*Mobile)/i.test(ua)) return "tablet";
  if (/Mobi|iPhone|iPod|Android/i.test(ua)) return "mobile";
  return "desktop";
}

export function os(ua) {
  if (/Windows/i.test(ua)) return "Windows";
  if (/iPhone|iPad|iPod/i.test(ua)) return "iOS";
  if (/Android/i.test(ua)) return "Android";
  if (/Mac OS X|Macintosh/i.test(ua)) return "macOS";
  if (/CrOS/i.test(ua)) return "ChromeOS";
  if (/Linux/i.test(ua)) return "Linux";
  return "Autre";
}

const KNOWN = [
  [/^mail\.google\.com$|^outlook\.(live|office)\.com$|^mail\.yahoo\.com$/, "Messagerie"],
  [/(^|\.)linkedin\.com$|^lnkd\.in$|^com\.linkedin\.android$/, "LinkedIn"],
  [/(^|\.)google\.[a-z.]+$|^com\.google\.android/, "Google"],
  [/(^|\.)bing\.com$/, "Bing"],
  [/(^|\.)duckduckgo\.com$/, "DuckDuckGo"],
  [/(^|\.)qwant\.com$/, "Qwant"],
  [/(^|\.)ecosia\.org$/, "Ecosia"],
  [/(^|\.)github\.com$/, "GitHub"],
  [/(^|\.)(x|twitter)\.com$|^t\.co$/, "X"],
  [/(^|\.)facebook\.com$/, "Facebook"],
  [/(^|\.)instagram\.com$/, "Instagram"],
  [/(^|\.)welcometothejungle\.com$/, "Welcome to the Jungle"],
  [/(^|\.)indeed\.[a-z.]+$/, "Indeed"],
  [/(^|\.)chatgpt\.com$|(^|\.)openai\.com$/, "ChatGPT"],
  [/(^|\.)perplexity\.ai$/, "Perplexity"],
  [/(^|\.)claude\.ai$/, "Claude"],
];

// Provenance lisible : « Direct », un nom connu (LinkedIn, Google…), un autre site de Selim, ou le domaine.
export function source(referrer, site) {
  let host;
  try {
    host = new URL(referrer).hostname.toLowerCase().replace(/^(www|m|l|lm)\./, "");
  } catch {
    return "Direct";
  }
  if (!host) return "Direct";
  if (host === "selim.ovh" || host.endsWith(".selim.ovh")) {
    const from = host === "ask.selim.ovh" ? "ask" : host === "status.selim.ovh" ? "status" : "portfolio";
    if (from === site) return "Direct"; // rechargement ou navigation interne
    return { ask: "Ask Selim", status: "Page de statut", portfolio: "Portfolio" }[from];
  }
  for (const [re, name] of KNOWN) if (re.test(host)) return name;
  return host.slice(0, 60);
}

// Rubrique consultée : « contact », ou « projets/shred » quand un projet est ouvert.
const cleanRoute = (p) =>
  String(p ?? "")
    .toLowerCase()
    .replace(/^[#/]+/, "")
    .split("/")
    .slice(0, 2)
    .map((s) => s.replace(/[^a-z0-9-]/g, "").slice(0, 40))
    .filter(Boolean)
    .join("/");

export const splitRoute = (route) => {
  const [section, project] = route.split("/");
  return { section, project: project || null };
};

// Corps du beacon : { k: "view" | "more", r: referrer, p: rubriques ouvertes, t: { rubrique: secondes }, e: actions }
export function parseHit(text) {
  let b;
  try {
    b = JSON.parse(String(text).slice(0, 4000));
  } catch {
    return null;
  }
  if (!b || (b.k !== "view" && b.k !== "more")) return null;
  const list = (v) => (Array.isArray(v) ? v : v == null ? [] : [v]);
  const pages = [...new Set(list(b.p).map(cleanRoute).filter(Boolean))].slice(0, 10);
  const time = Object.entries(b.t && typeof b.t === "object" ? b.t : {})
    .map(([route, s]) => [cleanRoute(route), Math.min(1800, Math.round(Number(s) || 0))])
    .filter(([route, s]) => route && s > 0)
    .slice(0, 10);
  return {
    kind: b.k,
    referrer: typeof b.r === "string" ? b.r.slice(0, 300) : "",
    pages: b.k === "view" && !pages.length ? ["accueil"] : pages,
    time,
    events: list(b.e).filter((e) => typeof e === "string" && EVENT.test(e)).slice(0, 10),
  };
}

// Jour et heure à Paris : les totaux suivent les journées de Selim, pas l'heure UTC.
const PARIS = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" });
export function parisTime(t) {
  const p = Object.fromEntries(PARIS.formatToParts(new Date(t)).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, hour: p.hour };
}

export async function sha256hex(text) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
