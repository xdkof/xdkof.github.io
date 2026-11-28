(() => {
  const root = document.documentElement;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const coarsePointer = window.matchMedia('(pointer: coarse)').matches;

  const scrollToSection = (section, animated) => {
    if (!section) return;
    if (!animated) {
      const previousBehavior = root.style.scrollBehavior;
      root.style.scrollBehavior = 'auto';
      section.scrollIntoView({ block: 'start' });
      requestAnimationFrame(() => {
        root.style.scrollBehavior = previousBehavior;
      });
      return;
    }
    section.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const revealTargets = document.querySelectorAll('.reveal, .rule');
  if (reduceMotion || !('IntersectionObserver' in window)) {
    revealTargets.forEach((el) => el.classList.add('is-visible'));
  } else {
    const revealObserver = new IntersectionObserver(
      (entries, observer) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.05 }
    );
    revealTargets.forEach((el) => revealObserver.observe(el));
  }

  const themeButton = document.querySelector('.theme-toggle');
  const syncThemeButton = () => {
    const isDark = root.classList.contains('dark');
    const label = isDark ? 'Switch to light theme' : 'Switch to dark theme';
    themeButton.setAttribute('aria-label', label);
    themeButton.title = label;
  };
  syncThemeButton();

  themeButton.addEventListener('click', () => {
    const isDark = !root.classList.contains('dark');
    root.classList.toggle('dark', isDark);
    root.style.colorScheme = isDark ? 'dark' : 'light';
    try {
      localStorage.setItem('theme', isDark ? 'dark' : 'light');
    } catch (_) {}
    syncThemeButton();
  });

  const navList = document.querySelector('.nav-links');
  const navLinks = [...navList.querySelectorAll('a[data-nav]')];
  const routes = {
    top: '/',
    projects: '/projects',
    writing: '/writings',
    connect: '/links',
  };
  const routeToId = Object.fromEntries(Object.entries(routes).map(([id, path]) => [path, id]));

  const setActive = (id) => {
    const active = navLinks.find((link) => link.dataset.nav === id);
    navLinks.forEach((link) => {
      if (link === active) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    if (!active) {
      navList.classList.remove('has-active');
      return;
    }
    const item = active.parentElement;
    navList.style.setProperty('--nav-x', `${item.offsetLeft}px`);
    navList.style.setProperty('--nav-width', `${item.offsetWidth}px`);
    navList.classList.add('has-active');
  };

  let navigatingTo = null;
  let navTimer;

  const finishNavigation = () => {
    navigatingTo = null;
  };

  const syncUrl = (id, mode = 'replace') => {
    const path = routes[id] || '/';
    if (location.pathname === path) return;
    history[mode === 'push' ? 'pushState' : 'replaceState']({ section: id }, '', path);
  };

  const navigateTo = (id, mode = 'push') => {
    const section = document.getElementById(id);
    if (!section) return;
    navigatingTo = id;
    setActive(id);
    syncUrl(id, mode);
    scrollToSection(section, !reduceMotion && !coarsePointer);
    window.clearTimeout(navTimer);
    navTimer = window.setTimeout(finishNavigation, reduceMotion || coarsePointer ? 0 : 3000);
  };

  document.querySelectorAll('a[href^="#"]').forEach((anchor) => {
    const id = anchor.getAttribute('href').slice(1);
    if (!Object.prototype.hasOwnProperty.call(routes, id)) return;
    anchor.addEventListener('click', (event) => {
      event.preventDefault();
      navigateTo(id);
    });
  });

  window.addEventListener('popstate', () => {
    navigateTo(routeToId[location.pathname] || 'top', 'replace');
  });

  const initialPath = location.pathname.replace(/\/$/, '') || '/';
  const hashId = location.hash.slice(1);
  const initialId =
    (Object.prototype.hasOwnProperty.call(routes, hashId) ? hashId : null) ||
    routeToId[initialPath] ||
    'top';
  setActive(initialId);
  if (initialId !== 'top') syncUrl(initialId, 'replace');

  const settleInitialRoute = () => {
    const current = navLinks.find((link) => link.getAttribute('aria-current') === 'page');
    if (current) {
      const indicator = navList.querySelector('.nav-indicator');
      indicator.style.transition = 'none';
      setActive(current.dataset.nav);
      requestAnimationFrame(() => {
        indicator.style.transition = '';
      });
    }
    if (initialId !== 'top') scrollToSection(document.getElementById(initialId), false);
  };

  if (document.fonts?.ready) {
    document.fonts.ready.then(settleInitialRoute);
  } else {
    requestAnimationFrame(settleInitialRoute);
  }

  if ('IntersectionObserver' in window) {
    const sectionObserver = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        if (visible[0]) {
          const id = visible[0].target.id;
          if (navigatingTo === id) navigatingTo = null;
          if (!navigatingTo) setActive(id);
        }
      },
      { rootMargin: '-45% 0px -50% 0px', threshold: [0, 0.01, 0.25, 0.5] }
    );
    navLinks.forEach((link) => {
      const section = document.getElementById(link.dataset.nav);
      if (section) sectionObserver.observe(section);
    });
  }

  window.addEventListener('resize', () => {
    const current = navLinks.find((link) => link.getAttribute('aria-current') === 'page');
    if (current) setActive(current.dataset.nav);
  });

  const copyButton = document.querySelector('.copy-button');
  let copyTimer;

  const flashCopied = (message) => {
    copyButton.textContent = message;
    copyButton.classList.add('is-copied');
    clearTimeout(copyTimer);
    copyTimer = setTimeout(() => {
      copyButton.textContent = 'Copy email';
      copyButton.classList.remove('is-copied');
    }, 1600);
  };

  copyButton.addEventListener('click', async () => {
    const text = copyButton.dataset.copy;
    try {
      await navigator.clipboard.writeText(text);
      flashCopied('Copied');
    } catch (_) {
      const input = document.createElement('textarea');
      input.value = text;
      input.setAttribute('readonly', '');
      input.style.position = 'fixed';
      input.style.opacity = '0';
      document.body.appendChild(input);
      input.select();
      const copied = document.execCommand('copy');
      input.remove();
      flashCopied(copied ? 'Copied' : 'Select the email');
    }
  });
})();
