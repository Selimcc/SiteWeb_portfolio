// ============================================================
//  JOSKOO — blocs ajoutés à la page d'accueil
//  1. La réassurance (livraison, paiement, retours, support) remonte
//     juste sous le premier écran, en version compacte.
//  2. Un comparateur des feux, construit depuis le catalogue : un feu ajouté
//     au catalogue y apparaît sans rien toucher.
//  3. Dans le panier, le total de la ligne s'affiche dès que la quantité dépasse 1.
//  Styles dans joskoo-pro.css, sections 15 et 18. Chaque bloc est indépendant.
// ============================================================
(() => {
  const store = window.__STORE__ || {};
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const eur = (n) => Number(n).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });

  // 1. Réassurance sous le hero
  const hero = document.querySelector('.hero');
  const trust = document.querySelector('.trust');
  const trustSection = trust && trust.closest('section');
  if (hero && trustSection) {
    trustSection.classList.add('jk-strip');
    hero.after(trustSection);
  }

  // 2. Comparateur des feux
  const feux = (store.products || []).filter((p) => p.category === 'feux' && p.active !== false);
  const boutique = document.getElementById('boutique');
  if (boutique && feux.length >= 2) {
    const col = (p) => {
      const out = Number(p.stock) <= 0;
      return `<article class="jk-cmp-col">
        <div class="jk-cmp-media" data-open="${esc(p.id)}"><img src="${esc(p.images && p.images[0])}" alt="${esc(p.name)}" loading="lazy"></div>
        <h3><small>${esc(p.badge || '')}</small>${esc(p.name.replace(/^Feux additionnels\s+/i, ''))}</h3>
        <span class="price">${eur(p.price)}</span>
        <ul class="specs">${(p.specs || []).map((s) => `<li>${esc(s)}</li>`).join('')}</ul>
        <div class="jk-cmp-foot">
          <a class="jk-cmp-more" href="?produit=${esc(p.id)}" data-open="${esc(p.id)}">Voir le détail</a>
          <button class="add-btn" data-add="${esc(p.id)}"${out ? ' disabled style="opacity:.4"' : ''}>Ajouter</button>
        </div>
      </article>`;
    };
    const section = document.createElement('section');
    section.id = 'comparer';
    section.className = 'jk-compare';
    section.innerHTML = `<div class="container">
      <div class="section-head reveal">
        <div><span class="kicker">Comparer</span><h2>Quel feu pour votre moto ?</h2></div>
        <p>Les ${feux.length} modèles côte à côte, avec leurs caractéristiques et leur prix.</p>
      </div>
      <div class="jk-cmp reveal">${feux.map(col).join('')}</div>
    </div>`;
    boutique.after(section);
    if (typeof observeReveal === 'function') observeReveal(); // apparition au défilement, gérée par shop.js
    else section.querySelectorAll('.reveal').forEach((el) => el.classList.add('in'));
  }

  // 3. Panier : total de la ligne (shop.js n'affiche que le prix à l'unité)
  const cartBody = document.getElementById('cart-body');
  if (cartBody) {
    const addTotals = () => cartBody.querySelectorAll('.cart-line').forEach((line) => {
      const price = line.querySelector('.info > span');
      const qty = Number((line.querySelector('.qty span') || {}).textContent);
      if (!price || !(qty > 1) || price.querySelector('.jk-line-total')) return;
      const unit = parseFloat(price.textContent.replace(/[^\d,]/g, '').replace(',', '.'));
      if (!Number.isNaN(unit)) price.insertAdjacentHTML('beforeend', `<span class="jk-line-total">× ${qty} = ${eur(unit * qty)}</span>`);
    });
    new MutationObserver(addTotals).observe(cartBody, { childList: true });
    addTotals();
  }
})();
