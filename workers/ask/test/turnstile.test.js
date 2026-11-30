// Tests de l'anti-robot (sans appel réseau) : npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkPass, makePass, turnstileOn, verifyToken } from "../src/turnstile.js";

const SECRET = "secret-de-test";
const IP = "203.0.113.7";
const reply = (body, status = 200) => async () => new Response(JSON.stringify(body), { status });

test("actif seulement avec les deux clés", () => {
  assert.equal(turnstileOn({}), false);
  assert.equal(turnstileOn({ TURNSTILE_SITEKEY: "x" }), false);
  assert.equal(turnstileOn({ TURNSTILE_SITEKEY: "x", TURNSTILE_SECRET: "y" }), true);
});

test("passe valide pour la même adresse IP", async () => {
  const pass = await makePass(SECRET, IP);
  assert.equal(await checkPass(SECRET, pass, IP), true);
});

test("passe refusée : autre IP, autre clé, expirée, modifiée ou absente", async () => {
  const pass = await makePass(SECRET, IP);
  assert.equal(await checkPass(SECRET, pass, "198.51.100.1"), false);
  assert.equal(await checkPass("autre-secret", pass, IP), false);
  assert.equal(await checkPass(SECRET, pass, IP, Date.now() + 31 * 60 * 1000), false);
  const [exp, sig] = pass.split(".");
  const later = (parseInt(exp, 36) + 3600000).toString(36);
  assert.equal(await checkPass(SECRET, `${later}.${sig}`, IP), false);
  assert.equal(await checkPass(SECRET, `${exp}.${sig[0] === "A" ? "B" : "A"}${sig.slice(1)}`, IP), false);
  assert.equal(await checkPass(SECRET, "n'importe quoi", IP), false);
  assert.equal(await checkPass(SECRET, null, IP), false);
});

test("jeton accepté par Turnstile", async () => {
  let sent;
  const fetcher = async (url, init) => {
    sent = JSON.parse(init.body);
    return new Response(JSON.stringify({ success: true, hostname: "ask.selim.ovh" }));
  };
  assert.equal(await verifyToken({ secret: SECRET, token: "jeton", ip: IP, hostnames: ["ask.selim.ovh"] }, fetcher), true);
  assert.deepEqual(sent, { secret: SECRET, response: "jeton", remoteip: IP });
});

test("jeton refusé : absent, rejeté, déjà utilisé ou émis pour un autre site", async () => {
  assert.equal(await verifyToken({ secret: SECRET, token: null, ip: IP }, reply({ success: true })), false);
  assert.equal(await verifyToken({ secret: SECRET, token: "jeton", ip: IP }, reply({ success: false, "error-codes": ["invalid-input-response"] })), false);
  assert.equal(await verifyToken({ secret: SECRET, token: "jeton", ip: IP }, reply({ success: false, "error-codes": ["timeout-or-duplicate"] })), false);
  assert.equal(await verifyToken({ secret: SECRET, token: "jeton", ip: IP, hostnames: ["ask.selim.ovh"] }, reply({ success: true, hostname: "autre.example" })), false);
});

test("Turnstile injoignable ou clé secrète invalide : on laisse passer", async () => {
  const down = async () => {
    throw new Error("réseau");
  };
  assert.equal(await verifyToken({ secret: SECRET, token: "jeton", ip: IP }, down), null);
  assert.equal(await verifyToken({ secret: SECRET, token: "jeton", ip: IP }, reply({}, 503)), null);
  assert.equal(await verifyToken({ secret: "faux", token: "jeton", ip: IP }, reply({ success: false, "error-codes": ["invalid-input-secret"] })), null);
});
