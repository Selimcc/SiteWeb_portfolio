// Vérifications. Chaque fonction renvoie { id, ok, ms, detail, info? } et ne lève jamais d'exception.

const UA = "selim-status/1.0 (+https://status.selim.ovh)";
const TIMEOUT = 15000;

// Traduit les erreurs réseau courantes en messages lisibles.
function humanize(e) {
  if (e?.name === "TimeoutError" || e?.name === "AbortError") return "pas de réponse en 15 s";
  const m = String(e?.message || e || "");
  if (/lookup|getaddrinfo|not known|NXDOMAIN|ENOTFOUND|resolve/i.test(m)) return "domaine introuvable (DNS)";
  if (/certificate|TLS|SSL|handshake/i.test(m)) return "certificat HTTPS invalide";
  if (/refused|reset|ECONN|closed/i.test(m)) return "connexion refusée ou interrompue";
  return (m || "erreur réseau").slice(0, 160);
}

function failure(s, t0, e) {
  return { id: s.id, ok: false, ms: Date.now() - t0, detail: humanize(e) };
}

async function http(s) {
  const t0 = Date.now();
  try {
    const res = await fetch(s.url, {
      redirect: s.redirect || "follow",
      headers: { "user-agent": UA, accept: s.version ? "application/json" : "text/html,*/*" },
      signal: AbortSignal.timeout(TIMEOUT),
    });
    const ms = Date.now() - t0;
    const expected = s.expect || [200];
    if (!expected.includes(res.status)) {
      res.body?.cancel();
      return { id: s.id, ok: false, ms, detail: `HTTP ${res.status}` };
    }
    if (s.contains) {
      const text = await res.text();
      if (!text.includes(s.contains)) return { id: s.id, ok: false, ms, detail: "page inattendue (contenu manquant)" };
      return { id: s.id, ok: true, ms, detail: `HTTP ${res.status}` };
    }
    if (s.version) {
      try {
        const data = await res.json();
        const v = data?.[s.version];
        return { id: s.id, ok: true, ms, detail: `HTTP ${res.status}`, info: v ? `version ${v}` : null };
      } catch {
        return { id: s.id, ok: false, ms, detail: "réponse JSON invalide" };
      }
    }
    res.body?.cancel();
    return { id: s.id, ok: true, ms, detail: `HTTP ${res.status}` };
  } catch (e) {
    return failure(s, t0, e);
  }
}

// Vérifie que les MX de Cloudflare Email Routing sont publiés (sinon contact@ ne reçoit plus rien).
async function dnsMx(s) {
  const t0 = Date.now();
  try {
    const res = await fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(s.domain)}&type=MX`, {
      headers: { accept: "application/dns-json" },
      signal: AbortSignal.timeout(TIMEOUT),
    });
    const data = await res.json();
    const mx = (data.Answer || []).filter((a) => a.type === 15).map((a) => a.data);
    const ok = mx.some((d) => /mx\.cloudflare\.net\.?$/i.test(d));
    return { id: s.id, ok, ms: Date.now() - t0, detail: ok ? `${mx.length} MX Cloudflare` : "enregistrements MX absents" };
  } catch (e) {
    return failure(s, t0, e);
  }
}

// Interroge le registre (RDAP) : date d'expiration et statut du domaine.
async function domain(s) {
  const t0 = Date.now();
  try {
    const res = await fetch(s.rdap, { headers: { accept: "application/rdap+json", "user-agent": UA }, signal: AbortSignal.timeout(TIMEOUT) });
    if (!res.ok) return { id: s.id, ok: false, ms: Date.now() - t0, detail: `registre : HTTP ${res.status}` };
    const data = await res.json();
    const expiry = (data.events || []).find((e) => e.eventAction === "expiration")?.eventDate;
    const statuses = data.status || [];
    const blocked = statuses.filter((x) => /hold|redemption|pending delete/i.test(x));
    const days = expiry ? Math.floor((Date.parse(expiry) - Date.now()) / 86400000) : null;
    const ok = blocked.length === 0 && (days === null || days >= 0);
    const date = expiry ? new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "Europe/Paris" }).format(new Date(expiry)) : "inconnue";
    return {
      id: s.id,
      ok,
      ms: Date.now() - t0,
      detail: blocked.length ? `statut : ${blocked.join(", ")}` : days !== null && days < 0 ? "domaine expiré" : "actif",
      info: days !== null ? `expire le ${date} (dans ${days} j)` : null,
      expiry,
      days,
    };
  } catch (e) {
    return failure(s, t0, e);
  }
}

export function runCheck(s) {
  if (s.type === "dns-mx") return dnsMx(s);
  if (s.type === "domain") return domain(s);
  return http(s);
}
