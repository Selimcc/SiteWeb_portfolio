// Anti-robot : Cloudflare Turnstile (gratuit). Actif seulement quand les secrets TURNSTILE_SITEKEY et
// TURNSTILE_SECRET existent sur le Worker ; aucune clé n'est dans ce dépôt.
// La première question porte un jeton Turnstile, vérifié auprès de Cloudflare. Le Worker répond avec
// une passe signée (HMAC, 30 minutes, liée à l'adresse IP) : les questions suivantes n'ont pas besoin
// d'une nouvelle vérification, et rien n'est stocké côté serveur.
const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const PASS_TTL = 30 * 60 * 1000;
// Erreurs de configuration ou de service : on laisse passer (les quotas restent en place) plutôt que
// de bloquer tous les visiteurs.
const SERVICE_ERRORS = new Set(["missing-input-secret", "invalid-input-secret", "internal-error"]);
const enc = new TextEncoder();

export const turnstileOn = (env) => Boolean(env.TURNSTILE_SITEKEY && env.TURNSTILE_SECRET);

const hmacKey = (secret) => crypto.subtle.importKey("raw", enc.encode(`ask-pass|${secret}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
const toB64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64url = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

export async function makePass(secret, ip, now = Date.now()) {
  const exp = (now + PASS_TTL).toString(36);
  const sig = await crypto.subtle.sign("HMAC", await hmacKey(secret), enc.encode(`${exp}|${ip}`));
  return `${exp}.${toB64url(sig)}`;
}

export async function checkPass(secret, pass, ip, now = Date.now()) {
  const s = String(pass || "");
  const parts = s.split(".");
  if (s.length > 100 || parts.length !== 2 || !/^[0-9a-z]+$/.test(parts[0]) || parseInt(parts[0], 36) <= now) return false;
  try {
    return await crypto.subtle.verify("HMAC", await hmacKey(secret), fromB64url(parts[1]), enc.encode(`${parts[0]}|${ip}`));
  } catch {
    return false;
  }
}

// true : visiteur vérifié ; false : refusé ; null : Turnstile injoignable ou mal configuré.
export async function verifyToken({ secret, token, ip, hostnames = [] }, fetcher = fetch) {
  if (typeof token !== "string" || !token || token.length > 2048) return false;
  try {
    const body = { secret, response: token };
    if (/^[0-9a-f.:]+$/i.test(ip || "")) body.remoteip = ip;
    const res = await fetcher(VERIFY_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const out = await res.json();
    if (out.success) {
      if (!hostnames.length || hostnames.includes(out.hostname)) return true;
      console.log(JSON.stringify({ turnstile: "refusé", hostname: out.hostname }));
      return false;
    }
    const codes = out["error-codes"] || [];
    if (codes.some((c) => SERVICE_ERRORS.has(c))) {
      console.error("Turnstile mal configuré ou indisponible :", codes.join(", "));
      return null;
    }
    console.log(JSON.stringify({ turnstile: "refusé", codes }));
    return false;
  } catch (e) {
    console.error("Turnstile injoignable :", e?.message || e);
    return null;
  }
}
