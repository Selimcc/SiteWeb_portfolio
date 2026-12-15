// ============================================================
//  JOSKOO — mouvement : entrée du hero, en-tête, lien de menu actif,
//  apparition décalée des listes, confirmation au clic sur « Ajouter ».
//  Aucune dépendance.
//  À charger en fin de <body>, après shop.js :
//    <script src="js/joskoo-motion.js" defer></script>
//  Chaque bloc est indépendant : supprimer un bloc ne casse pas les autres.
// ============================================================
(() => {
  const root = document.documentElement;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // 1. Entrée des blocs "hero" (titre, texte, boutons, puis le modèle 3D)
  if (!reduce && 'IntersectionObserver' in window) {
    root.classList.add('jk');
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (!e.isIntersecting) return;
        e.target.classList.add('jk-in');
        io.unobserve(e.target);
      });
    }, { threshold: 0.25 });
    document.querySelectorAll('.hero').forEach((h) => io.observe(h));
  }

  // 2. En-tête compact dès qu'on défile
  const header = document.querySelector('.header');
  if (header) {
    const onScroll = () => header.classList.toggle('is-scrolled', scrollY > 24);
    addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

  // 3. Lien du menu correspondant à la section visible
  const links = [...document.querySelectorAll('.nav a[href^="#"]')];
  const targets = links
    .map((a) => document.getElementById(a.getAttribute('href').slice(1)))
    .filter(Boolean);
  if (targets.length && 'IntersectionObserver' in window) {
    const spy = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (!e.isIntersecting) return;
        links.forEach((a) => a.classList.toggle('is-current', a.getAttribute('href') === '#' + e.target.id));
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    targets.forEach((t) => spy.observe(t));
  }

  // 4. Apparition décalée dans les listes (catégories, réassurance, guide)
  if (!reduce) {
    document.querySelectorAll('.cats, .feature-list, .guide-cols').forEach((group) => {
      [...group.children].forEach((el, i) => {
        if (el.classList.contains('reveal')) el.style.transitionDelay = i * 90 + 'ms';
      });
    });
  }

  // 5. Bouton « Ajouter » : il confirme l'ajout pendant une seconde et demie.
  //    On lit le compteur du panier avant et après : si le stock est atteint,
  //    shop.js n'ajoute rien et le bouton ne ment pas.
  const count = document.getElementById('cart-count');
  const CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  document.addEventListener('click', (e) => {
    const btn = e.target.closest ? e.target.closest('.add-btn') : null;
    if (!btn || btn.disabled || btn.classList.contains('is-added')) return;
    const before = count ? Number(count.textContent) : 0;
    setTimeout(() => {
      if (count && Number(count.textContent) <= before) return;
      const label = btn.innerHTML;
      btn.classList.add('is-added');
      btn.innerHTML = CHECK + ' Ajouté';
      setTimeout(() => { btn.classList.remove('is-added'); btn.innerHTML = label; }, 1500);
    }, 0);
  }, true);

  // 6. La photo d'une fiche se charge dès que la souris ou le doigt approche du produit :
  //    elle est déjà là quand la fiche s'ouvre, au lieu d'apparaître après coup.
  const seen = new Set();
  const preload = (e) => {
    const t = e.target.closest ? e.target.closest('[data-open]') : null;
    if (!t || seen.has(t.dataset.open)) return;
    seen.add(t.dataset.open);
    const p = ((window.__STORE__ || {}).products || []).find((x) => x.id === t.dataset.open);
    if (p && p.images && p.images[0]) new Image().src = p.images[0];
  };
  document.addEventListener('pointerover', preload, { passive: true });
  document.addEventListener('touchstart', preload, { passive: true });
})();
