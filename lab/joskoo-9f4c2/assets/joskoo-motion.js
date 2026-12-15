// ============================================================
//  JOSKOO — mouvement : entrée du hero, en-tête, lien de menu actif,
//  apparition décalée des cartes. Aucune dépendance, ~1 Ko.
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
})();
