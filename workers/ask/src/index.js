// Ask Selim : assistant RAG du portfolio, sur ask.selim.ovh.
//   GET  /            page de discussion (aussi intégrée au portfolio via ?embed=1)
//   POST /api/ask     { question, history } → réponse en streaming (text/event-stream)
//   GET  /api/health  état de l'index (utilisé par le monitor)
// Une nouvelle route doit aussi être ajoutée à la règle WAF « pages et méthodes connues » de la zone
// selim.ovh (Security → Security rules), sinon Cloudflare la bloque avant le Worker.
import { Assistant } from "./assistant.js";
import { renderPage } from "./page.js";
import { checkPass, makePass, turnstileOn, verifyToken } from "./turnstile.js";

export { Assistant };

const assistant = (env) => env.ASSISTANT.get(env.ASSISTANT.idFromName("main"));
const origins = (env) => String(env.ALLOWED_ORIGINS).split(",").map((o) => o.trim());
const TURNSTILE = "https://challenges.cloudflare.com";

function cors(env, origin) {
  if (!origin || !origins(env).includes(origin)) return {};
  return {
    "access-control-allow-origin": origin,
    "access-control-allow-methods": "POST, GET, OPTIONS",
    "access-control-allow-headers": "content-type, x-ask-pass, x-turnstile-token",
    "access-control-expose-headers": "x-ask-pass",
    vary: "Origin",
  };
}

const securityHeaders = (embed, turnstile) => ({
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "content-security-policy": [
    "default-src 'none'",
    `script-src 'unsafe-inline'${turnstile ? ` ${TURNSTILE}` : ""}`,
    ...(turnstile ? [`frame-src ${TURNSTILE}`] : []),
    "style-src 'unsafe-inline'",
    "connect-src 'self' https://status.selim.ovh", // mesure d'audience
    "img-src 'self' data:",
    "base-uri 'none'",
    "form-action 'none'",
    `frame-ancestors ${embed ? "https://selim.ovh https://www.selim.ovh" : "'none'"}`,
  ].join("; "),
});

// Anti-robot : une passe valide, sinon un jeton Turnstile vérifié auprès de Cloudflare.
// Renvoie { ok: false } (refus), ou { ok: true, pass } avec une nouvelle passe à transmettre au visiteur.
async function humanCheck(req, env, ip) {
  if (!turnstileOn(env)) return { ok: true };
  if (await checkPass(env.TURNSTILE_SECRET, req.headers.get("x-ask-pass"), ip)) return { ok: true };
  const hostnames = origins(env).map((o) => o.replace(/^https?:\/\//, ""));
  const verdict = await verifyToken({ secret: env.TURNSTILE_SECRET, token: req.headers.get("x-turnstile-token"), ip, hostnames });
  if (verdict === false) return { ok: false };
  // null : Turnstile injoignable ou mal configuré, on laisse passer sans délivrer de passe
  return { ok: true, pass: verdict ? await makePass(env.TURNSTILE_SECRET, ip) : null };
}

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
      const ip = req.headers.get("cf-connecting-ip") || "inconnu";
      const human = await humanCheck(req, env, ip);
      if (!human.ok) return Response.json({ error: "captcha" }, { status: 403, headers: { "cache-control": "no-store", ...cors(env, origin) } });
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
        body: JSON.stringify({ question: body.question, history: body.history, ip }),
      });
      const headers = { ...Object.fromEntries(res.headers), ...cors(env, origin) };
      if (human.pass) headers["x-ask-pass"] = human.pass;
      return new Response(res.body, { headers });
    }

    if (url.pathname === "/api/health") {
      const res = await assistant(env).fetch("https://assistant/health");
      return new Response(res.body, { status: res.status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
    }

    if (url.pathname === "/" && (req.method === "GET" || req.method === "HEAD")) {
      const embed = url.searchParams.get("embed") === "1";
      const sitekey = turnstileOn(env) ? env.TURNSTILE_SITEKEY : "";
      return new Response(renderPage({ embed, sitekey }), {
        headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=300", ...securityHeaders(embed, Boolean(sitekey)) },
      });
    }

    if (url.pathname === "/robots.txt") return new Response("User-agent: *\nAllow: /\nDisallow: /api/\n", { headers: { "content-type": "text/plain" } });
    return new Response("Introuvable", { status: 404 });
  },
};
