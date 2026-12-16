/* ==========================================================================
   Baki — landing page interactions (vanilla JS, no dependencies)
   Header scroll state · scroll progress · mobile menu · reveals · FAQ · year
   ========================================================================== */
(() => {
  'use strict';

  const doc = document;
  const root = doc.documentElement;
  root.classList.add('js');

  // Safety net: if anything unexpected throws, never leave revealed content hidden.
  window.addEventListener('error', () => root.classList.remove('js'));

  const $ = (sel, ctx = doc) => ctx.querySelector(sel);
  const $$ = (sel, ctx = doc) => Array.from(ctx.querySelectorAll(sel));
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  /* ---------------------------------------------------------------- year */
  $$('[data-year]').forEach((el) => {
    el.textContent = String(new Date().getFullYear());
  });

  /* ------------------------------------------------ header + scroll progress */
  const header = $('[data-header]');
  const progressBar = $('[data-progress]');
  let ticking = false;

  const updateScrollUI = () => {
    ticking = false;
    const y = window.scrollY || root.scrollTop || 0;
    if (header) header.classList.toggle('is-scrolled', y > 14);
    if (progressBar) {
      const max = root.scrollHeight - window.innerHeight;
      const p = max > 0 ? Math.min(1, Math.max(0, y / max)) : 0;
      progressBar.style.transform = `scaleX(${p})`;
    }
  };

  const requestScrollUI = () => {
    if (ticking) return;
    ticking = true;
    window.requestAnimationFrame(updateScrollUI);
  };

  window.addEventListener('scroll', requestScrollUI, { passive: true });
  window.addEventListener('resize', requestScrollUI);
  updateScrollUI();

  /* ------------------------------------------------------------- mobile menu */
  const menuBtn = $('[data-menu-btn]');
  const nav = $('[data-nav]');
  const desktopQuery = window.matchMedia('(min-width: 961px)');

  const setMenu = (open, restoreFocus = false) => {
    if (!menuBtn || !nav) return;
    menuBtn.setAttribute('aria-expanded', String(open));
    menuBtn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    nav.classList.toggle('is-open', open);
    if (header) header.classList.toggle('is-menu', open);
    doc.body.classList.toggle('nav-open', open);

    if (open) {
      // Wait a frame so the panel's `visibility: visible` state is applied before focusing.
      window.requestAnimationFrame(() => {
        if (!nav.classList.contains('is-open')) return;
        const firstLink = nav.querySelector('a');
        if (firstLink) firstLink.focus({ preventScroll: true });
      });
    } else if (restoreFocus) {
      menuBtn.focus({ preventScroll: true });
    }
  };

  if (menuBtn && nav) {
    const menuIsOpen = () => menuBtn.getAttribute('aria-expanded') === 'true';

    menuBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      setMenu(!menuIsOpen());
    });

    nav.addEventListener('click', (event) => {
      const link = event.target.closest('a');
      if (link && menuIsOpen()) setMenu(false);
    });

    doc.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && menuIsOpen()) {
        setMenu(false, true);
      }
    });

    doc.addEventListener('click', (event) => {
      if (!menuIsOpen()) return;
      if (header && !header.contains(event.target)) setMenu(false);
    });

    const handleDesktopChange = (event) => {
      if (event.matches) setMenu(false);
    };
    if (desktopQuery.addEventListener) desktopQuery.addEventListener('change', handleDesktopChange);
    else if (desktopQuery.addListener) desktopQuery.addListener(handleDesktopChange);
  }

  /* ----------------------------------------------------------- reveal on scroll */
  const revealEls = $$('[data-reveal]');

  // Slight stagger for grouped cards when requested.
  $$('[data-stagger]').forEach((group) => {
    $$('[data-reveal]', group).forEach((el, index) => {
      el.style.setProperty('--reveal-delay', `${Math.min(index, 5) * 70}ms`);
    });
  });

  const revealAll = () => revealEls.forEach((el) => el.classList.add('is-in'));

  if (reduceMotion.matches || !('IntersectionObserver' in window)) {
    revealAll();
  } else {
    const revealObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-in');
            revealObserver.unobserve(entry.target);
          }
        });
      },
      { rootMargin: '0px 0px -6% 0px', threshold: 0.06 }
    );
    revealEls.forEach((el) => revealObserver.observe(el));
  }

  const handleMotionPreference = (event) => {
    if (event.matches) revealAll();
  };
  if (reduceMotion.addEventListener) reduceMotion.addEventListener('change', handleMotionPreference);
  else if (reduceMotion.addListener) reduceMotion.addListener(handleMotionPreference);

  /* --------------------------------------------------------------- scroll spy */
  const spyLinks = $$('.nav a[href^="#"]');
  const spySections = spyLinks
    .map((link) => doc.getElementById(link.getAttribute('href').slice(1)))
    .filter(Boolean);

  if ('IntersectionObserver' in window && spyLinks.length) {
    const topSection = doc.getElementById('top');
    const spyTargets = [topSection, ...spySections].filter(Boolean);

    const spyObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          spyLinks.forEach((link) => {
            if (link.getAttribute('href') === `#${entry.target.id}`) {
              link.setAttribute('aria-current', 'location');
            } else {
              link.removeAttribute('aria-current');
            }
          });
        });
      },
      { rootMargin: '-42% 0px -52% 0px', threshold: 0 }
    );
    spyTargets.forEach((section) => spyObserver.observe(section));
  }

  /* --------------------------------------------------------------------- FAQ */
  $$('[data-faq]').forEach((list) => {
    const items = $$('details', list);
    items.forEach((item) => {
      item.addEventListener('toggle', () => {
        if (!item.open) return;
        items.forEach((other) => {
          if (other !== item && other.open) other.open = false;
        });
      });
    });
  });
})();
