// Aperçu privé de la refonte Joskoo (page non référencée, hors portfolio).
// Va chercher la page d'accueil de joskoo.com à chaque visite et y ajoute la
// couche de finition (lab/joskoo-9f4c2/assets). Le catalogue affiché est donc
// toujours celui du vrai site.
//
//   /lab/joskoo-9f4c2/v/actuelle/   le site actuel, sans rien ajouter
//   /lab/joskoo-9f4c2/v/net/        version « Net » (aussi servie sur /site/)
//   /lab/joskoo-9f4c2/v/lumiere/    version « Lumière »
//   /lab/joskoo-9f4c2/v/atelier/    version « Atelier »
//   ?embed=1                        sans la barre de bascule (intégration dans la présentation)
//   ?lite=1                         une seule scène 3D (celle du R7), pour afficher plusieurs versions à la fois
// La version est dans l'adresse, pas dans un paramètre : shop.js réécrit les
// paramètres quand on ouvre une fiche produit, l'adresse, elle, ne bouge pas.
//
// La scène 3D (js/hero3d.js) est servie corrigée aux nouvelles versions, par
// /lab/joskoo-9f4c2/fix/hero3d.js : voir HERO_FIXES plus bas. « Actuelle » garde le fichier d'origine.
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

// Correctifs de la scène 3D, à reporter tels quels dans js/hero3d.js du site.
// 1. Sur écran tactile, un défilement qui démarre sur les feux se termine par « pointercancel »,
//    jamais par « pointerup » : le glisser restait actif et les feux tournaient tout seuls.
// 2. Une fois lâchés, les feux reviennent de face. Avant, ils pouvaient rester de dos :
//    on ne voyait plus que l'arrière noir du boîtier, qui masquait la lumière.
const HERO_FIXES = [
  [/canvas\.addEventListener\('pointerup',\s*\(\)\s*=>\s*dragging\s*=\s*false\);/,
    "$& canvas.addEventListener('pointercancel', () => dragging = false); canvas.addEventListener('lostpointercapture', () => dragging = false);"],
  [/spin\s*\+=\s*spinVel;\s*spinVel\s*\*=\s*0\.94;/,
    '$& if (!dragging && Math.abs(spinVel) < 0.002) spin += (Math.round(spin / 6.283185307179586) * 6.283185307179586 - spin) * 0.03;'],
];

async function serveHero3d(res) {
  try {
    const r = await fetch(ORIGIN + '/js/hero3d.js', { headers: { 'user-agent': 'Mozilla/5.0 (apercu-refonte-joskoo; selim.ovh)' } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    let js = await r.text();
    let applied = 0;
    HERO_FIXES.forEach(([re, to]) => { if (re.test(js)) { js = js.replace(re, to); applied++; } });
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
    res.setHeader('X-Joskoo-Fixes', applied + '/' + HERO_FIXES.length);
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=300');
    res.end(js);
  } catch (e) {
    res.statusCode = 502;
    res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
    res.end('console.warn("hero3d indisponible");');
  }
}

module.exports = async (req, res) => {
  const q = req.query || {};
  if (q.asset === 'hero3d') return serveHero3d(res);
  const version = (q.v === 'actuelle' || q.v === 'avant') ? 'avant' : (Object.prototype.hasOwnProperty.call(VERSIONS, q.v) ? q.v : 'net');
  const embed = q.embed === '1';
  const lite = q.lite === '1';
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

  // Nouvelles versions : scène 3D corrigée
  if (version !== 'avant') html = html.replace(/(src=")[^"]*js\/hero3d\.js[^"]*(")/, '$1' + BASE + '/fix/hero3d.js$2');
  // Vue côte à côte : on retire la scène du E35 pour ne garder qu'un rendu 3D par volet
  if (lite) html = html.replace(/<canvas[^>]*data-model="e35"[^>]*>\s*<\/canvas>/, '');

  // Propre à l'aperçu : pas de bandeau cookies (aucune mesure d'audience ici), barre de bascule
  let head = '<style>.consent{display:none!important}' +
    '.jk-bar{position:fixed;left:50%;bottom:12px;transform:translateX(-50%);z-index:140;display:flex;align-items:center;gap:2px;' +
    'max-width:calc(100% - 16px);overflow-x:auto;scrollbar-width:none;padding:5px;border-radius:11px;background:rgba(14,15,20,.94);' +
    'border:1px solid rgba(255,255,255,.18);font:600 12.5px/1 Inter,system-ui,sans-serif;white-space:nowrap;box-shadow:0 16px 40px -16px #000;backdrop-filter:blur(10px)}' +
    '.jk-bar::-webkit-scrollbar{display:none}.jk-bar a{padding:8px 11px;border-radius:7px;text-decoration:none;color:#c9ccd6}' +
    '.jk-bar a[aria-current]{background:#f4f5f8;color:#07070a}.jk-bar a.jk-back{color:#9a9fae;font-weight:500}' +
    'body:has(.modal.open) .jk-bar,body:has(.drawer.open) .jk-bar{display:none}' +
    '@media (max-width:560px){.jk-bar a.jk-wide{display:none}}' +
    '@media (max-width:420px){.jk-bar{font-size:12px}.jk-bar a{padding:8px}}</style>';
  // Dans un volet (présentation, côte à côte), pas de barre de défilement : on défile à la molette ou au doigt
  if (embed) head += '<style>html{scrollbar-width:none}html::-webkit-scrollbar{display:none}</style>';
  let foot = '';

  if (version !== 'avant') {
    head += ['joskoo-pro.css', ...VERSIONS[version].css]
      .map((f) => '<link rel="stylesheet" href="' + ASSETS + f + '">').join('');
    foot += SCRIPTS.map((f) => '<script src="' + ASSETS + f + '" defer></script>').join('');
  }

  if (!embed) {
    const link = (key, slug, label) =>
      '<a' + (version === key ? ' aria-current="page"' : '') + ' href="' + BASE + '/v/' + slug + '/">' + label + '</a>';
    foot += '<nav class="jk-bar" aria-label="Versions de l\'aperçu">' +
      link('avant', 'actuelle', 'Actuelle') +
      Object.keys(VERSIONS).map((k) => link(k, k, VERSIONS[k].label)).join('') +
      '<a class="jk-back jk-wide" href="' + BASE + '/comparer">Côte à côte</a>' +
      '<a class="jk-back" href="' + BASE + '">Présentation</a></nav>';
  }

  html = html.replace('</head>', head + '\n</head>').replace('</body>', foot + '\n</body>');

  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
  res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60');
  res.end(html);
};
