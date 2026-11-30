// Ask Selim : assistant RAG du portfolio, sur ask.selim.ovh.
//   GET  /            page de discussion (aussi intégrée au portfolio via ?embed=1)
//   POST /api/ask     { question, history } → réponse en streaming (text/event-stream)
//   GET  /api/health  état de l'index (utilisé par le monitor)
import { Assistant } from "./assistant.js";
import { renderPage } from "./page.js";

export { Assistant };

const assistant = (env) => env.ASSISTANT.get(env.ASSISTANT.idFromName("main"));
const origins = (env) => String(env.ALLOWED_ORIGINS).split(",").map((o) => o.trim());

function cors(env, origin) {
  if (!origin || !origins(env).includes(origin)) return {};
  return { "access-control-allow-origin": origin, "access-control-allow-methods": "POST, GET, OPTIONS", "access-control-allow-headers": "content-type", vary: "Origin" };
}

const securityHeaders = (embed) => ({
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "content-security-policy": `default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors ${embed ? "https://selim.ovh https://www.selim.ovh" : "'none'"}`,
});

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(
      assistant(env)
        .fetch("https://assistant/reindex")
        .then((r) => r.text())
        .then((t) => console.log("Réindexation :", t))
        .catch((e) => console.error("Réindexation impossible :", e)),
    );
  },

  async fetch(req, env) {
    const url = new URL(req.url);
    const origin = req.headers.get("origin");

    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(env, origin) });

    if (url.pathname === "/api/ask" && req.method === "POST") {
      if (origin && !origins(env).includes(origin)) return new Response("Origine non autorisée", { status: 403 });
      const raw = await req.text();
      if (raw.length > 12000) return new Response("Requête trop longue", { status: 413 });
      let body;
      try {
        body = JSON.parse(raw);
      } catch {
        return new Response("JSON invalide", { status: 400 });
      }
      const res = await assistant(env).fetch("https://assistant/ask", {
        method: "POST",
        body: JSON.stringify({ question: body.question, history: body.history, ip: req.headers.get("cf-connecting-ip") || "inconnu" }),
      });
      return new Response(res.body, { headers: { ...Object.fromEntries(res.headers), ...cors(env, origin) } });
    }

    if (url.pathname === "/api/health") {
      const res = await assistant(env).fetch("https://assistant/health");
      return new Response(res.body, { status: res.status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
    }

    if (url.pathname === "/" && (req.method === "GET" || req.method === "HEAD")) {
      const embed = url.searchParams.get("embed") === "1";
      return new Response(renderPage({ embed }), { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=300", ...securityHeaders(embed) } });
    }

    if (url.pathname === "/robots.txt") return new Response("User-agent: *\nAllow: /\nDisallow: /api/\n", { headers: { "content-type": "text/plain" } });
    return new Response("Introuvable", { status: 404 });
  },
};
