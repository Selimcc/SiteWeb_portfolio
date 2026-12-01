// Page de discussion d'Ask Selim (HTML + CSS + JS en un seul fichier, sans dépendance).
// ?embed=1 : version sans en-tête, intégrée dans le panneau du portfolio.
// sitekey : clé publique Turnstile ; vide tant que l'anti-robot n'est pas configuré.

const SUGGESTIONS = [
  "Quelles sont ses compétences en cloud ?",
  "Parle-moi de son alternance.",
  "Quel projet montre le mieux ses compétences en IA ?",
  "Est-il disponible pour un CDI ?",
];

export function renderPage({ embed, sitekey = "" }) {
  const key = String(sitekey).replace(/[^\w-]/g, "");
  return `<!doctype html>
<html lang="fr"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>Ask Selim · l'assistant du portfolio de Selim Jabnoun</title>
<meta name="description" content="Posez vos questions sur le parcours, les compétences et les projets de Selim Jabnoun. Réponses générées par IA à partir de son portfolio.">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='14' fill='%231E3A8A'/%3E%3Ctext x='50%25' y='53%25' text-anchor='middle' dominant-baseline='middle' font-family='Arial' font-weight='700' font-size='28' fill='white'%3ESJ%3C/text%3E%3C/svg%3E">
<style>
:root{--bg:${embed ? "#fff" : "#F7F8FA"};--card:#fff;--ink:#0F172A;--text:#334155;--muted:#64748B;--line:#E5E7EB;--chip:#F3F4F6;--accent:#1E3A8A;--accent-h:#2747A8;--tint:#EEF2FA}
*{box-sizing:border-box;margin:0;padding:0}
html,body{height:100%}
body{font-family:Inter,"Segoe UI",Roboto,system-ui,-apple-system,sans-serif;background:var(--bg);color:var(--text);font-size:15px;line-height:1.6;-webkit-font-smoothing:antialiased}
.app{height:100dvh;display:flex;flex-direction:column;max-width:${embed ? "none" : "760px"};margin:0 auto}
header{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:20px 20px 12px}
.brand{display:flex;align-items:center;gap:10px;text-decoration:none;color:var(--ink);font-weight:650}
.logo{width:32px;height:32px;border-radius:9px;background:var(--accent);color:#fff;display:grid;place-items:center;font-size:13px;font-weight:700}
.brand small{display:block;font-size:12.5px;font-weight:500;color:var(--muted);line-height:1.2}
.back{font-size:14px;font-weight:550;color:var(--accent);text-decoration:none}
.log{flex:1;overflow-y:auto;padding:${embed ? "18px" : "8px 20px"} 18px 12px;display:flex;flex-direction:column;gap:14px;scroll-behavior:smooth}
.msg{max-width:88%;padding:12px 15px;border-radius:14px;white-space:normal;word-wrap:break-word}
.msg p+p,.msg p+ul,.msg ul+p{margin-top:8px}
.msg ul{padding-left:18px}
.msg a{color:var(--accent)}
.bot{align-self:flex-start;background:var(--card);border:1px solid var(--line);border-bottom-left-radius:4px}
.me{align-self:flex-end;background:var(--accent);color:#fff;border-bottom-right-radius:4px;white-space:pre-wrap}
.err{align-self:flex-start;background:#FEF2F2;border:1px solid #FECACA;color:#991B1B}
.src{margin-top:8px;font-size:12px;color:var(--muted)}
.wait{color:var(--muted)}
.wait sup{font-size:.7em;line-height:0}
.ts{display:flex;justify-content:center;padding:0 18px;background:var(--card)}
.typing::after{content:"";display:inline-block;width:7px;height:15px;margin-left:2px;vertical-align:-2px;background:var(--accent);animation:blink 1s steps(2) infinite}
@keyframes blink{50%{opacity:0}}
.chips{display:flex;flex-wrap:wrap;gap:8px}
.chips button{font:inherit;font-size:13.5px;padding:8px 13px;border-radius:999px;border:1px solid var(--line);background:var(--card);color:var(--ink);cursor:pointer;transition:border-color .2s,background .2s}
.chips button:hover{border-color:#B8C6E6;background:var(--tint)}
form{display:flex;gap:8px;align-items:flex-end;padding:12px 18px calc(12px + env(safe-area-inset-bottom));border-top:1px solid var(--line);background:var(--card)}
textarea{flex:1;resize:none;font:inherit;font-size:15px;line-height:1.5;padding:10px 13px;border:1px solid var(--line);border-radius:12px;max-height:140px;outline:none;color:var(--ink)}
textarea:focus{border-color:var(--accent);box-shadow:0 0 0 3px rgba(30,58,138,.12)}
.send{width:44px;height:44px;flex:none;border:0;border-radius:12px;background:var(--accent);color:#fff;display:grid;place-items:center;cursor:pointer;transition:background .2s}
.send:hover{background:var(--accent-h)}
.send:disabled{opacity:.45;cursor:default}
.note{padding:0 18px 10px;font-size:11.5px;color:var(--muted);background:var(--card);text-align:center}
.note a{color:var(--muted)}
</style></head>
<body><div class="app">
${embed ? "" : `<header><a class="brand" href="https://selim.ovh"><span class="logo">SJ</span><span>Ask Selim<small>L'assistant de mon portfolio</small></span></a><a class="back" href="https://selim.ovh">Portfolio →</a></header>`}
<div class="log" id="log" aria-live="polite">
  <div class="msg bot"><p>Bonjour ! Je réponds à vos questions sur le parcours, les compétences et les projets de Selim, à partir de son portfolio et de son CV.</p></div>
  <div class="chips" id="chips">${SUGGESTIONS.map((s) => `<button type="button">${s}</button>`).join("")}</div>
</div>
${key ? `<div class="ts" id="ts"></div>` : ""}
<form id="f" autocomplete="off">
  <textarea id="q" rows="1" maxlength="500" placeholder="Posez votre question…" aria-label="Votre question"></textarea>
  <button class="send" id="send" type="submit" aria-label="Envoyer"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14m-6-6 6 6-6 6"/></svg></button>
</form>
<p class="note">Réponses générées par IA, qui peuvent contenir des erreurs. En cas de doute : <a href="mailto:contact@selim.ovh">contact@selim.ovh</a></p>
</div>
<script>
(() => {
  const log = document.getElementById("log"), form = document.getElementById("f"), q = document.getElementById("q"), sendBtn = document.getElementById("send");
  const history = [];
  let busy = false;
  const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  // Mise en forme légère et sûre : le texte est échappé avant d'ajouter gras, listes et liens.
  function md(text) {
    const inline = (s) => esc(s)
      .replace(/\\*\\*(.+?)\\*\\*/g, "<strong>$1</strong>")
      .replace(/(https?:\\/\\/[^\\s<)]*[^\\s<).,;:!?])/g, '<a href="$1" target="_blank" rel="noopener">$1</a>')
      .replace(/([\\w.+-]+@[\\w-]+\\.[\\w.]+)/g, '<a href="mailto:$1">$1</a>');
    const out = [];
    let list = null;
    for (const line of text.split("\\n")) {
      const m = line.match(/^\\s*(?:[-*•]|\\d+\\.)\\s+(.*)/);
      if (m) { (list ||= []).push("<li>" + inline(m[1]) + "</li>"); continue; }
      if (list) { out.push("<ul>" + list.join("") + "</ul>"); list = null; }
      if (line.trim()) out.push("<p>" + inline(line) + "</p>");
    }
    if (list) out.push("<ul>" + list.join("") + "</ul>");
    return out.join("");
  }
  const add = (cls, html) => {
    const el = document.createElement("div");
    el.className = "msg " + cls;
    el.innerHTML = html;
    log.appendChild(el);
    log.scrollTop = log.scrollHeight;
    return el;
  };
  function grow() { q.style.height = "auto"; q.style.height = Math.min(q.scrollHeight, 140) + "px"; }

  // Anti-robot (Cloudflare Turnstile) : invisible pour presque tous les visiteurs, chargé dès que le
  // visiteur s'apprête à écrire. Le jeton accompagne la première question ; le serveur répond avec une
  // passe valable 30 minutes, envoyée avec les questions suivantes.
  // Mesure d'audience sans cookie (totaux anonymes sur status.selim.ovh) : une visite, puis les questions.
  const tracked = !navigator.webdriver && navigator.globalPrivacyControl !== true && navigator.doNotTrack !== "1";
  const beacon = (data) => { if (tracked) try { navigator.sendBeacon("https://status.selim.ovh/app/api/hit", JSON.stringify(data)); } catch (e) {} };
  beacon({ k: "view", r: document.referrer, p: "${embed ? "panneau" : "accueil"}" });

  const SITEKEY = "${key}";
  const CHECKING = "Vérification anti-robot…";
  const CLICK = "Cochez la case de vérification ci-dessous pour envoyer votre question.";
  // Erreurs sans issue (clé ou domaine mal configurés, navigateur non pris en charge) ; pour les autres,
  // Turnstile réessaie seul, parfois avec une case à cocher.
  const FATAL = /^(10[2-6]|110[1245])/;
  let pass = null;
  const ts = { id: null, token: null, running: false, interactive: false, wait: null, notify: null, ready: null };
  function tsLoad() {
    if (!SITEKEY) return Promise.resolve(false);
    return (ts.ready ||= new Promise((resolve) => {
      window.onTurnstileLoad = () => {
        try {
          ts.running = true;
          ts.id = turnstile.render("#ts", {
            sitekey: SITEKEY, appearance: "interaction-only", size: "flexible", theme: "light",
            "refresh-expired": "manual", "response-field": false,
            callback: (t) => { ts.running = ts.interactive = false; if (ts.wait) ts.wait(t); else ts.token = t; },
            "expired-callback": () => { ts.token = null; },
            "before-interactive-callback": () => { ts.interactive = true; if (ts.notify) ts.notify(CLICK); },
            "after-interactive-callback": () => { ts.interactive = false; if (ts.notify) ts.notify(CHECKING); },
            "error-callback": (code) => { ts.running = false; if (FATAL.test(String(code)) && ts.wait) ts.wait(null); return true; },
            "unsupported-callback": () => { if (ts.wait) ts.wait(null); },
          });
          resolve(true);
        } catch (e) { resolve(false); }
      };
      const s = document.createElement("script");
      s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=onTurnstileLoad";
      s.async = true;
      s.onerror = () => resolve(false);
      document.head.appendChild(s);
    }));
  }
  async function tsToken(notify) {
    if (!(await tsLoad())) return null;
    if (ts.token) { const t = ts.token; ts.token = null; return t; }
    if (!ts.running) { ts.running = true; turnstile.reset(ts.id); }
    ts.notify = notify;
    notify(ts.interactive ? CLICK : CHECKING);
    return new Promise((resolve) => {
      const timer = setTimeout(() => done(null), 90000);
      function done(t) { clearTimeout(timer); ts.wait = ts.notify = null; resolve(t); }
      ts.wait = done;
    });
  }
  async function post(text, notify) {
    const headers = { "content-type": "application/json" };
    if (pass) headers["x-ask-pass"] = pass;
    else if (SITEKEY) {
      const token = await tsToken(notify);
      if (!token) return null;
      notify("");
      headers["x-turnstile-token"] = token;
    }
    return fetch("/api/ask", { method: "POST", headers, body: JSON.stringify({ question: text, history }) });
  }

  async function ask(text) {
    text = text.trim();
    if (!text || busy) return;
    busy = true; sendBtn.disabled = true;
    document.getElementById("chips")?.remove();
    add("me", "<p>" + esc(text) + "</p>");
    q.value = ""; grow();
    const bot = add("bot typing", "");
    let answer = "", sources = [];
    const wait = (html) => { if (!answer) { bot.innerHTML = '<span class="wait">' + html + "</span>"; log.scrollTop = log.scrollHeight; } };
    const fail = (msg) => { bot.className = "msg err"; bot.innerHTML = md(msg); };
    try {
      let res = await post(text, wait);
      // Passe expirée ou nouvelle adresse IP (passage du Wi-Fi à la 4G…) : une nouvelle vérification
      if (res && res.status === 403 && SITEKEY) { pass = null; res = await post(text, wait); }
      if (!res || res.status === 403) return fail("La vérification anti-robot n'a pas abouti. Réessayez dans un instant, ou écrivez directement à Selim : contact@selim.ovh");
      if (res.status === 429) return fail("Trop de requêtes en peu de temps. Patientez quelques secondes, puis réessayez.");
      if (!res.ok || !res.body) throw new Error("HTTP " + res.status);
      pass = res.headers.get("x-ask-pass") || pass;
      beacon({ k: "more", e: ["question"] });
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += value;
        let i;
        while ((i = buf.indexOf("\\n\\n")) >= 0) {
          const chunk = buf.slice(0, i); buf = buf.slice(i + 2);
          if (!chunk.startsWith("data:")) continue;
          const ev = JSON.parse(chunk.slice(5));
          if (ev.queue) wait("Il y a du monde en ce moment : votre question " + (ev.queue === 1 ? "passe juste après." : "est " + ev.queue + "<sup>e</sup> dans la file."));
          if (ev.sources) sources = ev.sources;
          if (ev.t) { answer += ev.t; bot.innerHTML = md(answer); log.scrollTop = log.scrollHeight; }
          if (ev.error) fail(ev.error);
          if (ev.done && ev.cat) beacon({ k: "more", e: ["question:" + String(ev.cat).toLowerCase().replace(/[^a-z]/g, "")] });
        }
      }
      bot.classList.remove("typing");
      if (answer) {
        if (sources.length) bot.insertAdjacentHTML("beforeend", '<p class="src">Sources : ' + sources.map(esc).join(" · ") + "</p>");
        history.push({ role: "user", content: text }, { role: "assistant", content: answer });
        history.splice(0, Math.max(0, history.length - 6));
      }
    } catch (e) {
      fail("Connexion impossible pour le moment. Vous pouvez écrire directement à Selim : contact@selim.ovh");
    } finally {
      busy = false; sendBtn.disabled = false; q.focus();
    }
  }
  form.addEventListener("submit", (e) => { e.preventDefault(); ask(q.value); });
  q.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); ask(q.value); } });
  q.addEventListener("input", grow);
  document.getElementById("chips").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) ask(b.textContent); });
  if (SITEKEY) {
    q.addEventListener("focus", tsLoad, { once: true });
    q.addEventListener("input", tsLoad, { once: true });
    document.getElementById("chips").addEventListener("pointerdown", tsLoad, { once: true });
    ${embed ? "" : "tsLoad(); // page ouverte directement : le visiteur vient pour poser une question"}
  }
  ${embed ? `// Intégré au portfolio : Échap ferme le panneau parent ; quand le panneau prend le focus,
  // le champ est prêt à la saisie (souris/clavier uniquement, pour ne pas sortir le clavier sur mobile)
  addEventListener("keydown", (e) => { if (e.key === "Escape") parent.postMessage("ask:close", "*"); });
  if (matchMedia("(pointer:fine)").matches) {
    const ready = () => { if (!document.activeElement || document.activeElement === document.body) q.focus({ preventScroll: true }); };
    addEventListener("focus", ready);
    if (document.hasFocus()) ready();
  }` : ""}
})();
</script>
</body></html>`;
}
