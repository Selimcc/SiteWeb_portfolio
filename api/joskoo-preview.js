// Aperçu privé de la refonte Joskoo (page non référencée, hors portfolio).
// Va chercher la page d'accueil de joskoo.com à chaque visite et y ajoute la
// couche de finition (lab/joskoo-9f4c2/assets). Le catalogue affiché est donc
// toujours celui du vrai site.
//
//   ?v=avant     le site actuel, sans rien ajouter
//   ?v=net       version « Net » (par défaut)
//   ?v=lumiere   version « Lumière »
//   ?v=atelier   version « Atelier »
//   &embed=1     sans la barre de bascule (pour l'intégration dans la présentation)
//
// Pour retirer l'aperçu : supprimer ce fichier, le dossier lab/joskoo-9f4c2
// et les lignes "lab" de vercel.json.
const ORIGIN = 'https://joskoo.com';
const BASE = '/lab/joskoo-9f4c2';
const SITE = BASE + '/site';
const ASSETS = BASE + '/assets/';

// Chaque version = la base + une feuille de style optionnelle
const VERSIONS = {
  net: { label: 'Net', css: [] },
  lumiere: { label: 'Lumière', css: ['joskoo-v-lumiere.css'] },
  atelier: { label: 'Atelier', css: ['joskoo-v-atelier.css'] },
};
const SCRIPTS = ['joskoo-icons.js', 'joskoo-blocks.js', 'joskoo-motion.js'];

module.exports = async (req, res) => {
  const q = req.query || {};
  const version = q.v === 'avant' ? 'avant' : (Object.prototype.hasOwnProperty.call(VERSIONS, q.v) ? q.v : 'net');
  const embed = q.embed === '1';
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

  // Propre à l'aperçu : pas de bandeau cookies (aucune mesure d'audience ici)
  let head = '<style>.consent{display:none!important}</style>';
  let foot = '';

  if (version !== 'avant') {
    head += ['joskoo-pro.css', ...VERSIONS[version].css]
      .map((f) => '<link rel="stylesheet" href="' + ASSETS + f + '">').join('');
    foot += SCRIPTS.map((f) => '<script src="' + ASSETS + f + '" defer></script>').join('');
  }

  if (!embed) {
    const tab = (on) => 'padding:8px 11px;border-radius:7px;text-decoration:none;font-weight:600;' +
      (on ? 'background:#f4f5f8;color:#07070a' : 'color:#c9ccd6');
    const link = (key, label) =>
      '<a style="' + tab(version === key) + '" href="' + SITE + '/' + (key === 'net' ? '' : '?v=' + key) + '">' + label + '</a>';
    foot +=
      '<nav aria-label="Versions de l\'aperçu" style="position:fixed;left:50%;bottom:12px;transform:translateX(-50%);z-index:140;display:flex;align-items:center;gap:2px;' +
      'max-width:calc(100% - 16px);overflow-x:auto;padding:5px;border-radius:11px;background:rgba(14,15,20,.94);border:1px solid rgba(255,255,255,.18);' +
      'font:12.5px/1 Inter,system-ui,sans-serif;white-space:nowrap;box-shadow:0 16px 40px -16px #000;backdrop-filter:blur(10px)">' +
      link('avant', 'Actuelle') +
      Object.keys(VERSIONS).map((k) => link(k, VERSIONS[k].label)).join('') +
      '<a style="padding:8px 11px;color:#9a9fae;text-decoration:none" href="' + BASE + '">Présentation</a></nav>';
  }

  html = html.replace('</head>', head + '\n</head>').replace('</body>', foot + '\n</body>');

  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
  res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60');
  res.end(html);
};
