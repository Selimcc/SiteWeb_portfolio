// Aperçu privé de la refonte Joskoo (page non référencée, hors portfolio).
// Va chercher la page d'accueil de joskoo.com à chaque visite et y ajoute la
// couche "pro" (lab/joskoo-9f4c2/assets). Le catalogue affiché est donc
// toujours celui du vrai site. ?v=avant renvoie la page sans la couche.
// Pour retirer l'aperçu : supprimer ce fichier, le dossier lab/joskoo-9f4c2
// et les lignes "lab" de vercel.json.
const ORIGIN = 'https://joskoo.com';
const BASE = '/lab/joskoo-9f4c2';
const SITE = BASE + '/site';

module.exports = async (req, res) => {
  const q = req.query || {};
  const before = q.v === 'avant';
  const produit = typeof q.produit === 'string' && /^[a-z0-9-]{1,60}$/.test(q.produit) ? q.produit : '';

  let html;
  try {
    const r = await fetch(ORIGIN + '/' + (produit ? '?produit=' + produit : ''), {
      headers: { 'user-agent': 'Mozilla/5.0 (apercu-refonte-joskoo; selim.ovh)', 'accept-language': 'fr-FR,fr' },
    });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    html = await r.text();
  } catch (e) {
    res.statusCode = 502;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end('<!doctype html><meta charset="utf-8"><title>Aperçu indisponible</title><body style="font:16px system-ui;padding:40px">' +
      'Le site joskoo.com ne répond pas pour le moment (' + String(e.message).replace(/[<>&]/g, '') + '). Réessayez dans une minute.</body>');
    return;
  }

  html = html
    // jamais indexé : c'est une copie de travail
    .replace(/<meta name="robots"[^>]*>/i, '<meta name="robots" content="noindex, nofollow">')
    // pas de mesure publicitaire depuis l'aperçu
    .replace(/<script[^>]*googletagmanager\.com[^>]*><\/script>/gi, '')
    // feuilles de style et scripts : servis via selim.ovh (même origine, nécessaire pour la 3D)
    .replace(/(href|src)="(?:\.\/)?(css|js)\//g, '$1="' + SITE + '/$2/')
    .replace(/href="(?:\.\/)?favicon\.svg"/g, 'href="' + SITE + '/favicon.svg"')
    // photos : servies elles aussi via selim.ovh (joskoo.com refuse l'affichage depuis un autre domaine)
    .replace(/(?<!joskoo\.com)\\?\/uploads\\?\//g, SITE + '/uploads/')
    // pages internes (CGV, mentions) : renvoient vers le vrai site
    .replace(/href="\/(?!\/|lab\/)/g, 'href="' + ORIGIN + '/');

  if (!before) {
    html = html
      .replace('</head>', '<link rel="stylesheet" href="' + BASE + '/assets/joskoo-pro.css">\n</head>')
      .replace('</body>', '<script src="' + BASE + '/assets/joskoo-motion.js" defer></script>\n</body>');
  }

  const tab = (on) => 'padding:7px 12px;border-radius:7px;text-decoration:none;font-weight:600;' +
    (on ? 'background:#f4f5f8;color:#07070a' : 'color:#c9ccd6');
  const bar =
    '<div style="position:fixed;left:50%;bottom:14px;transform:translateX(-50%);z-index:140;display:flex;align-items:center;gap:4px;' +
    'padding:5px;border-radius:11px;background:rgba(14,15,20,.92);border:1px solid rgba(255,255,255,.18);' +
    'font:13px/1 Inter,system-ui,sans-serif;white-space:nowrap;box-shadow:0 16px 40px -16px #000;backdrop-filter:blur(10px)">' +
    '<a style="' + tab(!before) + '" href="' + SITE + '/">Nouvelle version</a>' +
    '<a style="' + tab(before) + '" href="' + SITE + '/?v=avant">Version actuelle</a>' +
    '<a style="padding:7px 12px;color:#9a9fae;text-decoration:none" href="' + BASE + '">Présentation</a></div>';
  html = html.replace('</body>', bar + '\n</body>');

  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
  res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60');
  res.end(html);
};
