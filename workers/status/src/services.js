// Liste des services surveillés. Pour en ajouter un, copie une ligne et adapte-la.
//
// Champs :
//   id        identifiant unique (sert de clé dans la base, ne pas le changer après coup)
//   name      nom affiché sur la page de statut et dans les mails
//   desc      courte description affichée sous le nom
//   group     groupe d'affichage
//   url       adresse vérifiée (GET)
//   expect    codes HTTP considérés comme « en ligne » (200 par défaut)
//   contains  texte qui doit apparaître dans la page (optionnel)
//   version   champ JSON à afficher comme version (optionnel)
//   redirect  "manual" pour vérifier une redirection sans la suivre
//   type      "http" (défaut), "dns-mx" ou "domain"
//   link      lien public affiché sur la page de statut (optionnel)

export const SERVICES = [
  // Sites
  { id: "portfolio", name: "Portfolio", desc: "Mon site, www.selim.ovh", group: "Sites", url: "https://www.selim.ovh/", contains: "Selim Jabnoun", link: "https://selim.ovh" },
  { id: "apex", name: "Adresse selim.ovh", desc: "Redirection vers www.selim.ovh", group: "Sites", url: "https://selim.ovh/", redirect: "manual", expect: [200, 301, 302, 307, 308] },
  { id: "ask", name: "Ask Selim", desc: "L'assistant IA du portfolio", group: "Sites", url: "https://ask.selim.ovh/api/health", link: "https://ask.selim.ovh" },

  // Applications
  { id: "shred", name: "Shred", desc: "Suivi des séances et des repas", group: "Applications", url: "https://shred.shredded.workers.dev/api/version", version: "version", link: "https://shred.shredded.workers.dev" },
  { id: "shred-mcp", name: "Serveur MCP de Shred", desc: "Accès des assistants IA, protégé par OAuth", group: "Applications", url: "https://shred.shredded.workers.dev/api/mcp", expect: [401] },
  // Pricer : pour l'API, l'adresse de base, qui répond sans toucher à la base. Pas /health toutes les
  // 10 minutes : il interroge la base Neon et l'empêcherait de se mettre en veille, ce qui userait ses
  // 100 heures de calcul gratuites par mois.
  { id: "pricer", name: "Pricer", desc: "Comparateur de prix des courses, en test privé", group: "Applications", url: "https://pricer.selim.ovh/", contains: "Pricer", link: "https://pricer.selim.ovh" },
  { id: "pricer-api", name: "API de Pricer", desc: "FastAPI sur Vercel, base PostgreSQL chez Neon", group: "Applications", url: "https://pricer-nine.vercel.app/", version: "version" },
  { id: "neonpad", name: "NeonPad", desc: "Boîte à rythmes jouable à la manette", group: "Applications", url: "https://selimcc.github.io/NeonPad/", link: "https://selimcc.github.io/NeonPad/" },

  // Musique
  { id: "miles", name: "Miles", desc: "Ma page d'artiste DJ", group: "Musique", url: "https://miles.moxi.fan/", link: "https://miles.moxi.fan" },
  { id: "miles-bpm", name: "MILES.BPM", desc: "Mes sons en écoute, miles.selim.ovh", group: "Musique", url: "https://miles.selim.ovh/", contains: "MILES.BPM", link: "https://miles.selim.ovh" },

  // Infrastructure
  { id: "mail", name: "Messagerie @selim.ovh", desc: "selim@ et contact@, reçus via Cloudflare Email Routing", group: "Infrastructure", type: "dns-mx", domain: "selim.ovh" },
  { id: "domain", name: "Nom de domaine selim.ovh", desc: "Enregistré chez OVHcloud", group: "Infrastructure", type: "domain", domain: "selim.ovh", rdap: "https://rdap.nic.ovh/domain/selim.ovh" },
];

// Rappels avant expiration du domaine (en jours).
export const DOMAIN_REMINDERS = [60, 30, 14, 7, 3, 1];

// Nombre d'échecs consécutifs avant d'envoyer une alerte (1 vérification = 10 minutes).
export const FAILS_BEFORE_ALERT = 2;
