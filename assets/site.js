(() => {
  const root = document.documentElement;
  const button = document.querySelector('.menu-toggle');
  const menu = document.querySelector('.nav-links');
  if (button && menu) {
    button.addEventListener('click', () => {
      const open = button.getAttribute('aria-expanded') !== 'true';
      button.setAttribute('aria-expanded', String(open));
      button.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
      menu.classList.toggle('open', open);
    });
    menu.addEventListener('click', (event) => {
      if (event.target.closest('a')) {
        menu.classList.remove('open');
        button.setAttribute('aria-expanded', 'false');
        button.setAttribute('aria-label', 'Open menu');
      }
    });
  }
  // Videos: show a local thumbnail; load the YouTube player only when someone presses play.
  document.querySelectorAll('.video-frame[data-video]').forEach((link) => {
    link.addEventListener('click', (event) => {
      event.preventDefault();
      const p = new URLSearchParams({ autoplay: '1', rel: '0', modestbranding: '1', playsinline: '1' });
      if (link.dataset.start) p.set('start', link.dataset.start);
      if (link.dataset.end) p.set('end', link.dataset.end);
      const frame = document.createElement('iframe');
      frame.src = `https://www.youtube-nocookie.com/embed/${link.dataset.video}?${p}`;
      frame.title = link.dataset.title || 'YouTube video';
      frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
      frame.allowFullscreen = true;
      frame.referrerPolicy = 'strict-origin-when-cross-origin';
      const box = document.createElement('div');
      box.className = 'video-frame';
      box.appendChild(frame);
      link.replaceWith(box);
      frame.focus();
    });
  });
  document.querySelectorAll('#year, .footer-year').forEach((el) => { el.textContent = new Date().getFullYear(); });

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Fade and lift content in as it scrolls into view.
  const revealItems = document.querySelectorAll('.hero-copy, .hero-photo, .about-text, .about-photo, .section-head, .card, .project, .post, .video, .visual-tile, .step, .service-row, .split-callout, .band-copy, .cta-copy, .cta-photo');
  if (!reducedMotion && 'IntersectionObserver' in window) {
    root.classList.add('motion-ready');
    const revealObserver = new IntersectionObserver((entries, observer) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -36px 0px' });
    revealItems.forEach((item, index) => {
      item.classList.add('reveal-on-scroll');
      item.style.setProperty('--reveal-delay', `${Math.min(index % 4, 3) * 75}ms`);
      revealObserver.observe(item);
    });
  }

  // Rotating topic in the home hero.
  const heroTopic = document.querySelector('.hero-topic');
  if (heroTopic && !reducedMotion) {
    const topics = (heroTopic.dataset.topics || '').split('|').filter(Boolean);
    let topicIndex = 0;
    if (topics.length > 1) {
      window.setInterval(() => {
        if (document.visibilityState === 'hidden') return;
        heroTopic.classList.add('is-changing');
        window.setTimeout(() => {
          topicIndex = (topicIndex + 1) % topics.length;
          heroTopic.textContent = topics[topicIndex];
          heroTopic.classList.remove('is-changing');
        }, 240);
      }, 3200);
    }
  }

  // Count up the leading number in each fact ("12+ years") once it is on screen.
  const counters = [...document.querySelectorAll('.experience-band .fact b')]
    .map((el) => ({ el, match: el.textContent.match(/^(\d+)(.*)$/) }))
    .filter((c) => c.match);
  if (counters.length && !reducedMotion && 'IntersectionObserver' in window) {
    const run = ({ el, match }) => {
      const target = Number(match[1]);
      const start = performance.now();
      const step = (now) => {
        const t = Math.min(1, (now - start) / 1400);
        const eased = 1 - Math.pow(1 - t, 3);
        el.textContent = Math.round(target * eased) + match[2];
        if (t < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    };
    const countObserver = new IntersectionObserver((entries, observer) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        observer.unobserve(entry.target);
        counters.filter((c) => c.el === entry.target).forEach(run);
      });
    }, { threshold: 0.6 });
    counters.forEach((c) => { c.el.textContent = '0' + c.match[2]; countObserver.observe(c.el); });
  }

  // Scroll effects.
  //   data-parallax="hero"   the home hero photo drifts down and slowly zooms; the copy lifts and fades.
  //   data-parallax="inner"  the photo drifts inside its frame (data-speed = share of its height, e.g. 0.07).
  //   data-parallax="band"   a full-bleed photo with extra height drifts behind its section.
  //   data-parallax="depth"  the element itself floats (data-speed = pixels each way; negative floats the other way).
  const header = document.querySelector('.site-header');
  const items = [...document.querySelectorAll('[data-parallax]')].map((el) => ({
    el, mode: el.dataset.parallax, speed: parseFloat(el.dataset.speed || '0'),
  }));
  const hero = document.querySelector('.hero-full');
  const heroInner = hero && hero.querySelector('.hero-inner');
  const heroScroll = hero && hero.querySelector('.hero-scroll');
  if (!reducedMotion && items.length) root.classList.add('parallax-ready');

  let frameRequested = false;
  const update = () => {
    frameRequested = false;
    const vh = window.innerHeight;
    const y = window.scrollY;
    const scrollable = root.scrollHeight - vh;
    root.style.setProperty('--scroll-progress', (scrollable > 0 ? y / scrollable : 0).toFixed(4));
    if (header) header.classList.toggle('scrolled', y > 8);
    if (reducedMotion) return;

    items.forEach((item) => {
      const { el, mode, speed } = item;
      if (mode === 'hero') {
        const h = el.offsetHeight || vh;
        const s = Math.min(y, h * 1.2);
        const k = window.innerWidth < 820 ? 0.16 : 0.3;
        el.style.setProperty('--px-y', `${(s * k).toFixed(1)}px`);
        el.style.setProperty('--px-s', (1 + (s * k) / h + 0.02).toFixed(4));
        return;
      }
      const r = el.getBoundingClientRect();
      if (r.bottom < -200 || r.top > vh + 200) return;
      // -1 when the element is just leaving the top of the screen, +1 when it is just entering at the bottom.
      const p = Math.max(-1, Math.min(1, (r.top + r.height / 2 - vh / 2) / ((vh + r.height) / 2)));
      if (mode === 'inner') {
        const sp = speed || 0.07;
        el.style.setProperty('--px-y', `${(-p * sp * r.height).toFixed(1)}px`);
        el.style.setProperty('--px-s', (1 + 2 * sp + 0.01).toFixed(3));
      } else if (mode === 'band') {
        // the photo is 30% taller than its frame: 15% spare above and below
        el.style.setProperty('--px-y', `${(-p * 0.15 * r.height).toFixed(1)}px`);
      } else if (mode === 'depth') {
        el.style.setProperty('--px-y', `${(p * (speed || 24)).toFixed(1)}px`);
      }
    });

    if (hero && heroInner) {
      const h = hero.offsetHeight || vh;
      const t = Math.min(1, Math.max(0, y / (h * 0.75)));
      heroInner.style.setProperty('--hero-lift', `${(-y * 0.12).toFixed(1)}px`);
      heroInner.style.setProperty('--hero-fade', (1 - t * 0.7).toFixed(3));
      if (heroScroll) heroScroll.style.opacity = String(Math.max(0, 1 - y / 160));
    }
  };
  const request = () => {
    if (!frameRequested) {
      frameRequested = true;
      window.requestAnimationFrame(update);
    }
  };
  window.addEventListener('scroll', request, { passive: true });
  window.addEventListener('resize', request, { passive: true });
  window.addEventListener('load', request);
  request();
})();

// Home page: three apps picked at random from all of them (data from tools/seo.py), plus Shuffle.
(() => {
  const box = document.querySelector('[data-app-picks]');
  const data = document.getElementById('app-picks-data');
  if (!box || !data) return;
  let apps;
  try { apps = JSON.parse(data.textContent); } catch (e) { return; }
  if (!Array.isArray(apps) || apps.length < 4) return;
  // translated pages live one folder down (/fr/ etc.): take the path to assets/ from this script's own src
  const base = ((document.querySelector('script[src*="site.js"]') || {}).getAttribute?.('src') || '').replace(/assets\/site\.js.*$/, '');
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // "Certificate pending" label, already translated in the page (hidden template made by tools/seo.py)
  const tpl = document.getElementById('cert-pending-tpl');
  const pendingTag = tpl ? `<span class="cert-pending" title="${esc(tpl.title)}">${esc(tpl.textContent)}</span>` : '';
  const card = (a) => `<a class="project app-pick" href="${esc(a.url)}" target="_blank" rel="noopener">`
    + `<img src="${base}assets/img/apps/${esc(a.key)}.webp" alt="" width="720" height="450" loading="lazy">`
    + `<div><span class="project-type">${esc(a.group)}</span><h3>${esc(a.name)}</h3><p>${esc(a.description)}</p>`
    + `<span class="project-link">${esc(a.host)} ↗</span>${a.pending ? pendingTag : ''}</div></a>`;
  let shown = [...box.querySelectorAll('[data-key]')].map((el) => el.dataset.key);
  const pick = () => {
    const pool = apps.filter((a) => !shown.includes(a.key));
    const out = [];
    while (out.length < 3 && pool.length) out.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
    shown = out.map((a) => a.key);
    box.innerHTML = out.map(card).join('');
    box.querySelectorAll('.app-pick').forEach((el, i) => { el.dataset.key = shown[i]; });
  };
  pick();
  const btn = document.querySelector('[data-app-shuffle]');
  if (btn) {
    btn.hidden = false;
    btn.addEventListener('click', () => {
      pick();
      const live = document.getElementById('app-picks-status');
      if (live) live.textContent = 'Now showing ' + shown.map((k) => apps.find((a) => a.key === k).name).join(', ') + '.';
    });
  }
})();

// Close the header's language and CV menus on an outside click or Escape
(function () {
  function closeAll(except) {
    document.querySelectorAll(".site-header details[open]").forEach(function (d) { if (d !== except) d.removeAttribute("open"); });
  }
  document.addEventListener("click", function (e) { closeAll(e.target.closest && e.target.closest(".site-header details")); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeAll(null); });
})();

// Audiobook players (Interests page): chapters + audio stream from the arkvital-media Worker on Cloudflare R2,
// only once a player is opened. The place you stopped (chapter + second) is kept in localStorage per edition.
(function () {
  document.querySelectorAll("details.audiobook[data-src]").forEach(function (box) {
    var base = box.dataset.src, audio = box.querySelector("audio"), list = box.querySelector(".audiobook-chapters");
    var key = "audiobook:" + base.split("/").filter(Boolean).pop(), chapters = [], cur = -1, loaded = false, lastSave = 0;
    function load() { try { return JSON.parse(localStorage.getItem(key)) || null; } catch (e) { return null; } }
    function save(force) {
      var now = Date.now();
      if (!force && now - lastSave < 5000) return;
      lastSave = now;
      try { localStorage.setItem(key, JSON.stringify({ n: cur, t: Math.floor(audio.currentTime || 0) })); } catch (e) {}
    }
    function pick(i, at, play) {
      if (i < 0 || i >= chapters.length) return;
      cur = i;
      audio.src = base + chapters[i].file;
      if (at) {
        audio.addEventListener("loadedmetadata", function seek() { audio.currentTime = at; audio.removeEventListener("loadedmetadata", seek); });
        audio.preload = "metadata";
      }
      list.querySelectorAll("button").forEach(function (b, j) {
        if (j === i) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current");
      });
      if (play) audio.play().catch(function () {});
      save(true);
    }
    var ru = document.documentElement.lang === "ru", MIN = ru ? " мин" : " min", HR = ru ? " ч " : " h ";
    function fmt(s) { var m = Math.max(1, Math.round(s / 60)); return m < 60 ? m + MIN : Math.floor(m / 60) + HR + (m % 60) + MIN; }
    box.addEventListener("toggle", function () {
      if (!box.open || loaded) return;
      loaded = true;
      fetch(base + "chapters.json").then(function (r) { return r.json(); }).then(function (d) {
        chapters = d.chapters;
        chapters.forEach(function (c, i) {
          var li = document.createElement("li"), b = document.createElement("button");
          b.type = "button";
          b.innerHTML = "<span></span><small></small>";
          b.firstChild.textContent = c.title;
          b.lastChild.textContent = fmt(c.seconds);
          b.addEventListener("click", function () { pick(i, 0, true); });
          li.appendChild(b);
          list.appendChild(li);
        });
        var last = load();
        if (last && last.n >= 0 && last.n < chapters.length) {
          pick(last.n, last.t, false);
          var btn = list.querySelectorAll("button")[last.n];
          if (btn) list.scrollTop = btn.offsetTop - list.offsetTop - 8;
        } else pick(0, 0, false);
      }).catch(function () { loaded = false; });
    });
    audio.addEventListener("timeupdate", function () { save(false); });
    audio.addEventListener("pause", function () { save(true); });
    audio.addEventListener("ended", function () {
      if (cur + 1 < chapters.length) pick(cur + 1, 0, true);
      else { cur = 0; try { localStorage.removeItem(key); } catch (e) {} }
    });
  });
})();

// Lab: the 3D portfolio navigator (assets/orbit.js). Hub lines and section names are read from the page itself, so
// translated pages show them in their own language, and so are the navigator's words (#orbit-words).
(() => {
  const canvas = document.getElementById('orbit');
  const src = document.getElementById('orbit-data');
  if (!canvas || !src || !window.PortfolioOrbit) return;
  let data;
  try { data = JSON.parse(src.textContent); } catch (e) { return; }
  data.hubs.forEach((h) => {
    const line = document.querySelector('.hub-card[href="#' + h.key + '"] .hub-line');
    if (line) h.line = line.textContent;
    const heads = document.querySelectorAll('#' + h.key + ' .hub-sec > h3');
    h.sections.forEach((s, i) => { if (heads[i] && heads[i].firstChild) s.name = heads[i].firstChild.textContent.trim(); });
  });
  const tpl = document.getElementById('cert-pending-tpl');
  const words = {};
  document.querySelectorAll('#orbit-words [data-k]').forEach((s) => { words[s.dataset.k] = s.textContent; });
  const css = getComputedStyle(document.documentElement);
  PortfolioOrbit.mount(canvas, data, {
    ink: css.getPropertyValue('--ink').trim() || '#1d1b16',
    muted: css.getPropertyValue('--muted').trim() || '#6b6458',
    font: 'Inter, system-ui, sans-serif',
    pendingLabel: tpl ? tpl.textContent : 'Certificate pending',
    pendingTip: tpl ? tpl.title : '',
    words,
    listHref: (key) => '#' + key,
  });
})();
