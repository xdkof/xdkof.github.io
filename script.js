(() => {
  const root = document.documentElement;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const standalonePage = Boolean(document.body.dataset.page);

  // Eases wheel and trackpad scrolling; touch stays native, and reduced motion is respected.
  const lenis = !reduceMotion && window.Lenis ? new window.Lenis({ autoRaf: true, lerp: 0.12 }) : null;

  // Third-party data is a bonus, never a requirement: give every request a deadline and treat a bad status as a failure.
  const getJson = async (url, ms = 8000) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ms);
    try {
      const res = await fetch(url, { cache: 'no-store', signal: controller.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } finally {
      clearTimeout(timer);
    }
  };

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

    // The button label changes silently, so a status region says the outcome out loud.
    const copyStatus = document.createElement('span');
    copyStatus.className = 'sr-only';
    copyStatus.setAttribute('role', 'status');
    copyButton.after(copyStatus);

    const flashCopied = () => {
      copyButton.classList.add('is-copied');
      copyButton.setAttribute('aria-label', 'copied');
      copyStatus.textContent = 'email address copied';
      clearTimeout(copyTimer);
      copyTimer = setTimeout(() => {
        copyButton.classList.remove('is-copied');
        copyButton.setAttribute('aria-label', 'copy email');
        copyStatus.textContent = '';
      }, 1600);
    };

    // When every copy method is refused, select the address so Ctrl/Cmd+C finishes the job.
    const offerManualCopy = () => {
      const link = document.querySelector('.email-link');
      if (link) {
        const range = document.createRange();
        range.selectNodeContents(link);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
      }
      copyStatus.textContent = 'copy was blocked. the address is selected; press ctrl or cmd c.';
      clearTimeout(copyTimer);
      copyTimer = setTimeout(() => {
        copyStatus.textContent = '';
      }, 4000);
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
        let copied = false;
        try {
          copied = document.execCommand('copy');
        } catch (_) {}
        input.remove();
        if (copied) flashCopied();
        else offerManualCopy();
      }
    });
  }

  const nowPlaying = document.querySelector('.hero-now');
  const listener = nowPlaying?.dataset.listenbrainzUser;
  const workerUrl = nowPlaying?.dataset.nowPlayingUrl;
  if (listener || workerUrl) {
    const api = `https://api.listenbrainz.org/1/user/${encodeURIComponent(listener)}`;
    const getListen = async (path) => (await getJson(`${api}/${path}`)).payload?.listens?.[0];

    // The Spotify Worker is used once its address is set; ListenBrainz until then.
    const getTrack = async () => {
      if (workerUrl) return getJson(workerUrl);
      const current = await getListen('playing-now');
      const listen = current || (await getListen('listens?count=1'));
      return {
        playing: Boolean(current),
        track: listen?.track_metadata.track_name,
        artist: listen?.track_metadata.artist_name,
      };
    };

    // One request at a time, and no repaint unless the track or its state changed, so a screen reader hears each change once.
    let inFlight = false;
    let shown = '';
    const updateNowPlaying = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const { playing, track, artist } = await getTrack();
        if (!track) return;
        const key = `${playing}|${track}|${artist}`;
        if (key === shown) return;
        const link = document.createElement('a');
        link.href = 'https://open.spotify.com/user/vav5ul416dmjkkcx3m2kbmchm';
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = `${track} · ${artist}`;
        const bars = document.createElement('span');
        bars.className = playing ? 'eq' : 'eq eq--paused';
        bars.setAttribute('role', 'img');
        bars.setAttribute('aria-label', playing ? 'now playing' : 'last played');
        bars.append(...[0, 1, 2].map(() => document.createElement('i')));
        nowPlaying.replaceChildren(bars, link);
        nowPlaying.hidden = false;
        // Announce changes, but never the first paint: nobody asked to hear a song on arrival.
        if (shown) nowPlaying.setAttribute('aria-live', 'polite');
        shown = key;
      } catch (_) {
        // Offline or the worker is down: keep whatever was last shown, or stay hidden.
      } finally {
        inFlight = false;
      }
    };

    const refreshNowPlaying = () => {
      if (!document.hidden) updateNowPlaying();
    };

    updateNowPlaying();
    setInterval(refreshNowPlaying, 15000);
    // Phones pause timers in the background, so check again as soon as the page is back.
    document.addEventListener('visibilitychange', refreshNowPlaying);
    window.addEventListener('pageshow', (event) => {
      if (event.persisted) refreshNowPlaying();
    });
  }
  // Activity heatmap: a square for each of the last 53 weeks' days, shaded by how busy the day was.
  const activity = document.getElementById('activity');
  if (activity && workerUrl) {
    const DAY = 86400000;
    const iso = (ms) => new Date(ms).toISOString().slice(0, 10);

    // Each site gets a cool shade from the penguin scene's blue-to-ice range; a day with several sites is their blend.
    const SOURCES = [
      { id: 'lc', color: '#2a8fd6' },
      { id: 'cf', color: '#52a8ff' },
      { id: 'gh', color: '#cfe0fa' },
      { id: 'cc', color: '#6f7fe0' },
    ];
    const BG = [11, 11, 12];
    const FADE = [0.3, 0.5, 0.75, 1];
    const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const linear = (c) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    const gamma = (c) => Math.max(0, Math.min(255, Math.round(255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055))));
    // Blending in Oklab keeps orange plus blue from turning to mud.
    const toLab = ([r, g, b]) => {
      [r, g, b] = [linear(r), linear(g), linear(b)];
      const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
      const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
      const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
      return [
        0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
        1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
        0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
      ];
    };
    const fromLab = ([L, a, b]) => {
      const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
      const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
      const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
      return [
        4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
        -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
        -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
      ].map(gamma);
    };
    const blend = (colors) => {
      const labs = colors.map((c) => toLab(rgb(c)));
      const [L, a, b] = [0, 1, 2].map((k) => labs.reduce((sum, lab) => sum + lab[k], 0) / labs.length);
      // Averaging pulls colour toward grey, so put back the sources' average chroma.
      const want = labs.reduce((sum, lab) => sum + Math.hypot(lab[1], lab[2]), 0) / labs.length;
      const k = Math.hypot(a, b) > 0.01 ? want / Math.hypot(a, b) : 1;
      return fromLab([L, a * k, b * k]);
    };
    const shade = (color, level) => `rgb(${color.map((c, i) => Math.round(BG[i] + (c - BG[i]) * FADE[level - 1])).join(' ')})`;

    const drawActivity = (days) => {
      const now = new Date();
      const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
      // Weeks run Sunday to Saturday, and the grid starts on the Sunday 52 weeks back.
      const start = today - (52 * 7 + new Date(today).getUTCDay()) * DAY;
      const dates = [];
      for (let t = start; t <= today; t += DAY) dates.push(t);
      const by = dates.map((t) => days[iso(t)] || {});
      const counts = by.map((d) => Object.values(d).reduce((a, b) => a + b, 0));

      // Shade by how a day compares with the rest of your busy days, so a quiet year still shows contrast.
      const busy = counts.filter(Boolean).sort((a, b) => a - b);
      const cut = (p) => busy[Math.min(busy.length - 1, Math.floor(p * busy.length))];
      const edges = busy.length >= 4 ? [cut(0.25), cut(0.5), cut(0.75)] : [1, 2, 4];
      const level = (n) => (n ? 1 + edges.filter((e) => n > e).length : 0);

      const grid = activity.querySelector('.activity-grid');
      const months = activity.querySelector('.activity-months');
      grid.replaceChildren();
      months.replaceChildren();
      let lastMonth = -1;
      let lastLabel = -9;
      dates.forEach((t, i) => {
        const cell = document.createElement('span');
        const n = counts[i];
        cell.className = n ? 'hm' : 'hm hm-0';
        if (n) {
          const used = SOURCES.filter((s) => by[i][s.id]);
          cell.style.background = shade(blend(used.map((s) => s.color)), level(n));
          cell.dataset.tip = `${iso(t)} · ${n}  (${used.map((s) => `${s.id} ${by[i][s.id]}`).join(', ')})`;
        } else {
          cell.dataset.tip = `${iso(t)} · 0`;
        }
        grid.append(cell);
        if (i % 7) return;
        const label = document.createElement('span');
        const month = new Date(t).getUTCMonth();
        if (month !== lastMonth && i / 7 - lastLabel >= 3) {
          label.textContent = new Date(t).toLocaleString('en', { month: 'short', timeZone: 'UTC' }).toLowerCase();
          lastLabel = i / 7;
        }
        lastMonth = month;
        months.append(label);
      });

      // A title attribute never shows on touch, so use our own tooltip: hover on desktop, tap on a phone.
      const tip = document.createElement('div');
      tip.className = 'activity-tip';
      tip.hidden = true;
      activity.append(tip);
      const hideTip = () => { tip.hidden = true; };
      const showTip = (cell) => {
        tip.textContent = cell.dataset.tip;
        tip.hidden = false;
        const r = cell.getBoundingClientRect();
        const w = tip.offsetWidth;
        tip.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2))}px`;
        tip.style.top = `${r.top - tip.offsetHeight - 8}px`;
      };
      grid.addEventListener('pointerover', (e) => { if (e.pointerType === 'mouse' && e.target.dataset.tip) showTip(e.target); });
      grid.addEventListener('pointerout', (e) => { if (e.pointerType === 'mouse') hideTip(); });
      grid.addEventListener('click', (e) => { if (e.target.dataset.tip) showTip(e.target); });
      document.addEventListener('pointerdown', (e) => { if (!grid.contains(e.target)) hideTip(); });
      activity.querySelector('.activity-scroll').addEventListener('scroll', hideTip, { passive: true });
      addEventListener('scroll', hideTip, { passive: true });

      const total = counts.reduce((a, b) => a + b, 0);
      activity.querySelector('.activity-total').textContent = `${total} contributions in the last year · lc, cf, gh, cc combined`;
      activity.querySelector('.activity-sources').replaceChildren(
        ...SOURCES.map((s) => {
          const key = document.createElement('span');
          const dot = document.createElement('i');
          dot.className = 'hm';
          dot.style.background = s.color;
          key.append(dot, s.id);
          return key;
        }),
      );
      activity.hidden = false;
      // On a phone the grid is wider than the screen, so start at the latest week.
      activity.querySelector('.activity-scroll').scrollLeft = 1e5;
    };

    // A failed or malformed response leaves the section hidden; the page is complete without it.
    getJson(new URL('activity', workerUrl), 12000)
      .then((data) => data?.days && typeof data.days === 'object' && Object.keys(data.days).length && drawActivity(data.days))
      .catch(() => {});
  }

  // Single-letter navigation (h, p, w, l). It stays out of the way of typing and of browser shortcuts,
  // and can be switched off, because one-key shortcuts must not be forced on anyone (WCAG 2.1.4).
  const keysToggle = document.querySelector('.keys-toggle');
  const keysAreOn = () => !root.classList.contains('keys-off');
  const syncKeysToggle = () => {
    if (!keysToggle) return;
    keysToggle.setAttribute('aria-pressed', String(keysAreOn()));
    keysToggle.textContent = keysAreOn() ? 'keys: on' : 'keys: off';
  };
  syncKeysToggle();
  keysToggle?.addEventListener('click', () => {
    root.classList.toggle('keys-off');
    try {
      localStorage.setItem('xdkof-keys', keysAreOn() ? 'on' : 'off');
    } catch (_) {}
    syncKeysToggle();
    // The key hints change the nav's width, so the sliding pill has to measure again.
    window.dispatchEvent(new Event('resize'));
  });

  document.addEventListener('keydown', (event) => {
    if (!keysAreOn() || event.defaultPrevented || event.repeat || event.isComposing) return;
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    const target = event.target;
    if (target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
    const link = navLinks.find((item) => item.dataset.key === event.key.toLowerCase());
    if (link) {
      event.preventDefault();
      link.click();
    }
  });
})();
