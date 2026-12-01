// Application installable (PWA) : la page d'état s'installe sur l'ordinateur ou le téléphone comme une
// application, dans sa propre fenêtre, avec le nombre de services en panne sur son icône.
// Tous ses fichiers sont sous /app/ (chemin autorisé par la règle WAF « pages et méthodes connues »).
import { STATS_JS } from "./stats-client.js";
import { DASHBOARD_HTML, DASHBOARD_CSP } from "./dashboard.js";
import iconSvg from "./icons/icon.svg";
import maskableSvg from "./icons/icon-maskable.svg";
import icon192 from "./icons/icon-192.png";
import appleIcon from "./icons/apple-touch-icon.png";

const MANIFEST = JSON.stringify({
  id: "/",
  name: "État des services de Selim",
  short_name: "Statut",
  description: "Mes sites et applications, vérifiés toutes les 10 minutes.",
  lang: "fr",
  start_url: "/",
  scope: "/",
  display: "standalone",
  background_color: "#0C1A45",
  theme_color: "#0C1A45",
  icons: [
    { src: "/app/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
    { src: "/app/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
    { src: "/app/icon-maskable.svg", sizes: "any", type: "image/svg+xml", purpose: "maskable" },
  ],
  // Clic droit sur l'icône de l'application : accès direct à la fréquentation
  shortcuts: [{ name: "Fréquentation", short_name: "Fréquentation", url: "/app/frequentation", icons: [{ src: "/app/icon-192.png", sizes: "192x192", type: "image/png" }] }],
});

// Service worker, enregistré seulement par l'application installée : réseau d'abord, et hors connexion
// la page affiche le dernier état connu au lieu d'une erreur.
const SW = `const CACHE = "statut-v2";
const KEEP = ["/", "/api/status", "/inter.woff2"];
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(["/", "/inter.woff2"])).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  const key = KEEP.includes(url.pathname) || (url.pathname.startsWith("/app/") && !url.pathname.startsWith("/app/api/")) ? url.pathname : null;
  if (!key) return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          e.waitUntil(caches.open(CACHE).then((c) => c.put(key, copy)));
        }
        return res;
      })
      .catch(() => caches.match(key).then((hit) => hit || Response.error())),
  );
});
`;

const WEEK = "public, max-age=604800";
const FILES = {
  "/app/manifest.webmanifest": [MANIFEST, "application/manifest+json", "public, max-age=3600"],
  "/app/sw.js": [SW, "text/javascript; charset=utf-8", "no-cache"],
  "/app/stats.js": [STATS_JS, "text/javascript; charset=utf-8", "no-cache"],
  "/app/frequentation": [DASHBOARD_HTML, "text/html; charset=utf-8", "no-cache", { "content-security-policy": DASHBOARD_CSP, "referrer-policy": "same-origin" }],
  "/app/icon.svg": [iconSvg, "image/svg+xml", WEEK],
  "/app/icon-maskable.svg": [maskableSvg, "image/svg+xml", WEEK],
  "/app/icon-192.png": [icon192, "image/png", WEEK],
  "/app/apple-touch-icon.png": [appleIcon, "image/png", WEEK],
};

export function appFile(pathname) {
  const file = FILES[pathname];
  if (!file) return null;
  const headers = { "content-type": file[1], "cache-control": file[2], "x-content-type-options": "nosniff", ...(file[3] || {}) };
  if (pathname === "/app/sw.js") headers["service-worker-allowed"] = "/";
  return new Response(file[0], { headers });
}
