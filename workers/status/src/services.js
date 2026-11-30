// Liste des services surveillés. Pour en ajouter un, copie une ligne et adapte-la.
//
// Champs :
//   id        identifiant unique (sert de clé dans la base, ne pas le changer après coup)
//   name      nom affiché sur la page de statut et dans les mails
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
  { id: "portfolio", name: "Portfolio", group: "Sites", url: "https://www.selim.ovh/", contains: "Selim Jabnoun", link: "https://selim.ovh" },
  { id: "apex", name: "Adresse selim.ovh", group: "Sites", url: "https://selim.ovh/", redirect: "manual", expect: [200, 301, 302, 307, 308] },
  { id: "ask", name: "Ask Selim (assistant IA)", group: "Sites", url: "https://ask.selim.ovh/api/health", link: "https://ask.selim.ovh" },

  // Applications
  { id: "shred", name: "Shred", group: "Applications", url: "https://shred.shredded.workers.dev/api/version", version: "version", link: "https://shred.shredded.workers.dev" },
  { id: "shred-mcp", name: "Shred · serveur MCP (OAuth)", group: "Applications", url: "https://shred.shredded.workers.dev/api/mcp", expect: [401] },
  { id: "neonpad", name: "NeonPad", group: "Applications", url: "https://selimcc.github.io/NeonPad/", link: "https://selimcc.github.io/NeonPad/" },

  // Musique
  { id: "miles", name: "Miles · page artiste", group: "Musique", url: "https://miles.moxi.fan/", link: "https://miles.moxi.fan" },

  // Infrastructure
  { id: "mail", name: "Messagerie contact@selim.ovh", group: "Infrastructure", type: "dns-mx", domain: "selim.ovh" },
  { id: "domain", name: "Nom de domaine selim.ovh", group: "Infrastructure", type: "domain", domain: "selim.ovh", rdap: "https://rdap.nic.ovh/domain/selim.ovh" },
];

// Rappels avant expiration du domaine (en jours).
export const DOMAIN_REMINDERS = [60, 30, 14, 7, 3, 1];

// Nombre d'échecs consécutifs avant d'envoyer une alerte (1 vérification = 10 minutes).
export const FAILS_BEFORE_ALERT = 2;
