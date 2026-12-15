// ============================================================
//  JOSKOO — jeu d'icônes dessiné pour la boutique
//  Remplace les icônes génériques (camion, cadenas, bulle…) et les emojis
//  du panier (📍 🎉 🏷 ⚠️) par un seul jeu cohérent : trait droit, angles
//  vifs, un élément en cyan. Styles dans joskoo-pro.css, section 14.
//
//  Ici le remplacement se fait à l'affichage, pour ne pas toucher à shop.js.
//  À terme, le plus propre est de coller ces tracés directement dans l'objet
//  ICON de shop.js et dans le HTML, puis de supprimer ce fichier.
// ============================================================
(() => {
  const ICONS = {
    colis: '<path d="M3.5 8.5h17V20h-17z"/><path d="M3.5 8.5 6 4h12l2.5 4.5"/><path class="a" d="M12 4v8"/>',
    carte: '<rect x="2.5" y="5.5" width="19" height="13" rx="1.5"/><path d="M2.5 10h19"/><rect class="f" x="5.5" y="13" width="4.5" height="2.5"/>',
    retour: '<path d="M3.5 12a8.5 8.5 0 1 0 2.5-6L3.5 8.5"/><path d="M3.5 4v4.5H8"/><circle class="f" cx="12" cy="12" r="1.75"/>',
    message: '<path d="M3.5 4.5h17v12H11l-4.5 4v-4h-3z"/><rect class="f" x="7.5" y="9.5" width="2" height="2"/><rect class="f" x="11" y="9.5" width="2" height="2"/><rect class="f" x="14.5" y="9.5" width="2" height="2"/>',
    faisceau: '<circle cx="7.5" cy="12" r="4.5"/><circle cx="7.5" cy="12" r="1.5"/><path class="a" d="M15 12h6M14.2 8l5.3-3M14.2 16l5.3 3"/>',
    telephone: '<rect x="6.5" y="2.5" width="11" height="19" rx="1.5"/><path d="M10.5 18.5h3"/><circle class="f" cx="12" cy="9.5" r="2.25"/>',
    ecrou: '<path d="M12 2.8l8 4.6v9.2l-8 4.6-8-4.6V7.4z"/><circle class="a" cx="12" cy="12" r="3.2"/>',
    pin: '<path d="M12 21.5c-3.6-3.7-6.5-7.3-6.5-11a6.5 6.5 0 0 1 13 0c0 3.7-2.9 7.3-6.5 11z"/><circle class="f" cx="12" cy="10.5" r="2.25"/>',
    etiquette: '<path d="M3.5 3.5h8.2l8.8 8.8-8.2 8.2-8.8-8.8z"/><circle class="f" cx="8" cy="8" r="1.6"/>',
    valide: '<circle cx="12" cy="12" r="8.5"/><path class="a" d="M8 12.3l2.7 2.7L16 9.6"/>',
    attention: '<path d="M12 3.5 21.5 20h-19z"/><path class="a" d="M12 10v4.5M12 17.2v.3"/>',
  };
  const svg = (name, extra = '') =>
    `<svg class="jk-ico ${extra}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;

  // Quel pictogramme pour quel bloc : on se repère au texte, pas à l'ordre.
  const BY_TEXT = [
    [/livraison|expédi/i, 'colis'],
    [/paiement/i, 'carte'],
    [/retour/i, 'retour'],
    [/support|question/i, 'message'],
    [/visibilit/i, 'faisceau'],
    [/téléphone|appli/i, 'telephone'],
    [/montage|fixation/i, 'ecrou'],
  ];
  const swapIcon = (box) => {
    const old = box.querySelector('svg:not(.jk-ico)');
    if (!old) return;
    const hit = BY_TEXT.find(([re]) => re.test(box.textContent));
    if (hit) old.outerHTML = svg(hit[1]);
  };

  // Emojis écrits dans les textes du panier et des fiches
  const EMOJI = { '📍': 'pin', '🎉': 'valide', '🏷': 'etiquette', '⚠': 'attention' };
  const RE = /(📍|🎉|🏷|⚠)️?\s*/u;
  const swapEmoji = (root) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const hits = [];
    while (walker.nextNode()) if (RE.test(walker.currentNode.nodeValue)) hits.push(walker.currentNode);
    hits.forEach((node) => {
      const m = node.nodeValue.match(RE);
      const rest = node.splitText(m.index);
      rest.nodeValue = rest.nodeValue.slice(m[0].length);
      const holder = document.createElement('span');
      holder.innerHTML = svg(EMOJI[m[1]], 'jk-ico-inline');
      rest.before(holder.firstChild);
    });
  };

  const refresh = () => {
    document.querySelectorAll('.trust > div, .feature-item, .pdp-perks > div').forEach(swapIcon);
    document.querySelectorAll('.drawer, .modal, .relay-picker').forEach(swapEmoji);
  };
  refresh();

  // Le panier et la fiche produit sont redessinés par shop.js : on repasse après chaque rendu.
  let queued = false;
  new MutationObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; refresh(); });
  }).observe(document.body, { childList: true, subtree: true });

  window.JoskooIcons = { svg, names: Object.keys(ICONS) };
})();
