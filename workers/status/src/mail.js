// Envoi des alertes par mail via le binding send_email de Cloudflare.
// Gratuit : sur le plan Free, l'envoi est autorisé vers les adresses de destination vérifiées
// dans Email Routing (ici le Gmail de Selim, qui reçoit aussi contact@selim.ovh).
import { EmailMessage } from "cloudflare:email";

const enc = new TextEncoder();

function b64(str) {
  const bytes = enc.encode(str);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
const wrap = (s) => s.replace(/.{1,76}/g, "$&\r\n").trimEnd();
const word = (s) => `=?UTF-8?B?${b64(s)}?=`;

// Message MIME minimal (texte + HTML), utilisé si l'API structurée n'est pas disponible.
function mime({ from, fromName, to, subject, text, html }) {
  const boundary = "sep-" + crypto.randomUUID();
  return [
    `From: ${word(fromName)} <${from}>`,
    `To: <${to}>`,
    `Subject: ${word(subject)}`,
    `Message-ID: <${crypto.randomUUID()}@${from.split("@")[1]}>`,
    `Date: ${new Date().toUTCString()}`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    wrap(b64(text)),
    `--${boundary}`,
    "Content-Type: text/html; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    wrap(b64(html)),
    `--${boundary}--`,
    "",
  ].join("\r\n");
}

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// Mise en page commune des mails : sobre, lisible dans Gmail sur mobile.
export function layout(title, lines, footerUrl) {
  const rows = lines.map((l) => `<p style="margin:0 0 10px;font-size:15px;line-height:1.55;color:#334155">${l}</p>`).join("");
  return `<!doctype html><html><body style="margin:0;background:#F7F8FA;padding:24px 12px;font-family:Inter,Segoe UI,Roboto,Arial,sans-serif">
<div style="max-width:560px;margin:0 auto;background:#fff;border:1px solid #E5E7EB;border-radius:12px;padding:24px">
<p style="margin:0 0 6px;font-size:12px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:#1E3A8A">Statut selim.ovh</p>
<h1 style="margin:0 0 16px;font-size:20px;line-height:1.3;color:#0F172A">${esc(title)}</h1>${rows}
<p style="margin:18px 0 0;font-size:13px;color:#64748B"><a href="${esc(footerUrl)}" style="color:#1E3A8A">Voir la page de statut</a></p>
</div></body></html>`;
}

export async function sendMail(env, { subject, text, html }) {
  const from = env.ALERT_FROM;
  const to = env.ALERT_TO;
  const fromName = "Statut selim.ovh";
  const attempts = [
    () => env.MAILER.send({ to, from: { email: from, name: fromName }, subject, text, html }),
    () => env.MAILER.send({ to, from, subject, text, html }),
    () => env.MAILER.send(new EmailMessage(from, to, mime({ from, fromName, to, subject, text, html }))),
  ];
  let lastError;
  for (const attempt of attempts) {
    try {
      await attempt();
      return true;
    } catch (e) {
      lastError = e;
    }
  }
  console.error("Envoi du mail impossible :", lastError?.message || lastError);
  return false;
}

export { esc };
