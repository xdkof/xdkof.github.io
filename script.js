(() => {
  const root = document.documentElement;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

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

  setActive('top');
  navLinks.forEach((link) => link.addEventListener('click', () => setActive(link.dataset.nav)));

  if ('IntersectionObserver' in window) {
    const sectionObserver = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        if (visible[0]) setActive(visible[0].target.id);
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

  document.getElementById('year').textContent = String(new Date().getFullYear());
})();
