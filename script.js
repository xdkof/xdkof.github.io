(() => {
  const root = document.documentElement;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const standalonePage = Boolean(document.body.dataset.page);

  // Eases wheel and trackpad scrolling; touch stays native, and reduced motion is respected.
  const lenis = window.Lenis ? new window.Lenis({ autoRaf: true, lerp: 0.12 }) : null;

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
    if (lenis) lenis.scrollTo(section);
    else section.scrollIntoView({ behavior: 'smooth', block: 'start' });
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
    if (!themeButton) return;
    const isDark = root.classList.contains('dark');
    const label = isDark ? 'Switch to light theme' : 'Switch to dark theme';
    themeButton.setAttribute('aria-label', label);
    themeButton.title = label;
  };
  syncThemeButton();

  if (themeButton) {
    themeButton.addEventListener('click', () => {
      const isDark = !root.classList.contains('dark');
      root.classList.toggle('dark', isDark);
      root.style.colorScheme = isDark ? 'dark' : 'light';
      try {
        localStorage.setItem('theme', isDark ? 'dark' : 'light');
      } catch (_) {}
      syncThemeButton();
    });
  }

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
    // file:// pages cannot change their path; history would throw and block the scroll.
    if (location.protocol === 'file:' || location.pathname === path) return;
    history[mode === 'push' ? 'pushState' : 'replaceState']({ section: id }, '', path);
  };

  const navigateTo = (id, mode = 'push') => {
    const section = document.getElementById(id);
    if (!section) return;
    navigatingTo = id;
    setActive(id);
    syncUrl(id, mode);
    scrollToSection(section, !reduceMotion);
    window.clearTimeout(navTimer);
    navTimer = window.setTimeout(finishNavigation, reduceMotion ? 0 : 3000);
  };

  document.querySelectorAll('a[href^="#"]').forEach((anchor) => {
    const id = anchor.getAttribute('href').slice(1);
    // A standalone page keeps its own address, so its anchors are left to the browser.
    if (standalonePage || !Object.prototype.hasOwnProperty.call(routes, id)) return;
    anchor.addEventListener('click', (event) => {
      event.preventDefault();
      navigateTo(id);
    });
  });

  window.addEventListener('popstate', () => {
    // Hash links fire popstate too.
    if (!standalonePage) navigateTo(routeToId[location.pathname] || 'top', 'replace');
  });

  const initialPath = location.pathname.replace(/\/$/, '') || '/';
  const hashId = location.hash.slice(1);
  const initialId =
    (Object.prototype.hasOwnProperty.call(routes, hashId) ? hashId : null) ||
    routeToId[initialPath] ||
    'top';
  setActive(initialId);
  if (standalonePage) setActive('writing');
  if (initialId !== 'top' && !standalonePage) syncUrl(initialId, 'replace');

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

  if (!standalonePage) {
    // Highlight the last section whose top has passed 30% of the screen; above them all is Home.
    const spy = () => {
      let current = 'top';
      navLinks.forEach((link) => {
        const section = link.dataset.nav !== 'top' && document.getElementById(link.dataset.nav);
        if (section && section.getBoundingClientRect().top <= window.innerHeight * 0.3) {
          current = link.dataset.nav;
        }
      });
      if (window.scrollY > 0 && window.innerHeight + window.scrollY >= root.scrollHeight - 2) {
        current = navLinks[navLinks.length - 1].dataset.nav;
      }
      setActive(current);
    };

    window.addEventListener(
      'scroll',
      () => {
        if (!navigatingTo) {
          spy();
          return;
        }
        // Keep the clicked item highlighted until its scroll settles.
        window.clearTimeout(navTimer);
        navTimer = window.setTimeout(finishNavigation, 150);
      },
      { passive: true }
    );
  }

  window.addEventListener('resize', () => {
    const current = navLinks.find((link) => link.getAttribute('aria-current') === 'page');
    if (current) setActive(current.dataset.nav);
  });

  const filterBar = document.querySelector('.tag-filters');
  if (filterBar) {
    const chips = [...filterBar.querySelectorAll('[data-filter]')];
    const rows = [...document.querySelectorAll('.post-row[data-tags]')];
    const sections = [...document.querySelectorAll('.writing-section')];

    chips.forEach((chip) => {
      chip.addEventListener('click', () => {
        const selected = chip.dataset.filter;
        chips.forEach((other) => {
          const active = other === chip;
          other.classList.toggle('is-active', active);
          other.setAttribute('aria-pressed', String(active));
        });
        rows.forEach((row) => {
          const tags = row.dataset.tags.split(' ').filter(Boolean);
          row.hidden = selected !== 'all' && !tags.includes(selected);
        });
        sections.forEach((section) => {
          section.hidden = ![...section.querySelectorAll('.post-row')].some((row) => !row.hidden);
        });
      });
    });

    const showMore = filterBar.querySelector('.tag-show-more');
    if (showMore) {
      showMore.addEventListener('click', () => {
        const expanded = showMore.getAttribute('aria-expanded') === 'true';
        filterBar.querySelectorAll('.tag-chip--extra').forEach((chip) => {
          chip.hidden = expanded;
        });
        showMore.setAttribute('aria-expanded', String(!expanded));
        showMore.textContent = expanded ? 'show more' : 'show less';
      });
    }
  }

  const copyButton = document.querySelector('.copy-button');
  if (copyButton) {
    let copyTimer;

    const flashCopied = () => {
      copyButton.classList.add('is-copied');
      copyButton.setAttribute('aria-label', 'Copied');
      clearTimeout(copyTimer);
      copyTimer = setTimeout(() => {
        copyButton.classList.remove('is-copied');
        copyButton.setAttribute('aria-label', 'Copy email');
      }, 1600);
    };

    copyButton.addEventListener('click', async () => {
      const text = copyButton.dataset.copy;
      try {
        await navigator.clipboard.writeText(text);
        flashCopied();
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
        if (copied) flashCopied();
      }
    });
  }

  const nowPlaying = document.querySelector('.hero-now');
  const listener = nowPlaying?.dataset.listenbrainzUser;
  const workerUrl = nowPlaying?.dataset.nowPlayingUrl;
  if (listener || workerUrl) {
    const api = `https://api.listenbrainz.org/1/user/${encodeURIComponent(listener)}`;
    const getListen = async (path) =>
      (await (await fetch(`${api}/${path}`)).json()).payload?.listens?.[0];

    // The Spotify Worker is used once its address is set; ListenBrainz until then.
    const getTrack = async () => {
      if (workerUrl) return (await fetch(workerUrl)).json();
      const current = await getListen('playing-now');
      const listen = current || (await getListen('listens?count=1'));
      return {
        playing: Boolean(current),
        track: listen?.track_metadata.track_name,
        artist: listen?.track_metadata.artist_name,
      };
    };

    const updateNowPlaying = async () => {
      try {
        const { playing, track, artist } = await getTrack();
        if (!track) return;
        const link = document.createElement('a');
        link.href = 'https://open.spotify.com/user/vav5ul416dmjkkcx3m2kbmchm';
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = `${track} · ${artist}`;
        const bars = document.createElement('span');
        bars.className = playing ? 'eq' : 'eq eq--paused';
        bars.setAttribute('role', 'img');
        bars.setAttribute('aria-label', playing ? 'Now playing' : 'Last played');
        bars.append(...[0, 1, 2].map(() => document.createElement('i')));
        nowPlaying.replaceChildren(bars, link);
        nowPlaying.hidden = false;
      } catch (_) {}
    };

    updateNowPlaying();
    setInterval(() => {
      if (!document.hidden) updateNowPlaying();
    }, 30000);
  }
})();
