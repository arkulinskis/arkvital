/* Portfolio Orbit: a 3D navigator of the Addanapp portfolio (Addanapp in the middle, four hubs around it, every app
   orbiting its hub). Plain canvas 2D with a small perspective projection: no libraries.
   Master copy: APP_MAKER/portfolio-orbit/orbit.js -> copied to ArkVital/assets/orbit.js and addanapp-forms/theme/assets/.

   PortfolioOrbit.mount(canvas, data, opts) -> {focus(hubKey), destroy()}
     data = {center: {name}, hubs: [{key, name, domain, pending, line, color, countText (optional), sections: [{name, apps: [{key, name, url, host, pending}]}]}]}
     opts = {ink, muted, line, font, pendingLabel, pendingTip, words: {...}, onHub(key or null), listHref(key)}
   Navigation: a bar of homes above the picture (All + one button per home) and zoom buttons; picking a home flies the
   camera to it and opens a panel listing its apps as real links. Apps whose address still waits for its HTTPS
   certificate are shown with "Opens soon" and no link. Drag to turn, hover for names, click a home to fly there,
   click an app to open its site. Keys: left/right = previous/next home, +/- = zoom, Esc = everything.
   Honours prefers-reduced-motion (no auto-turn, no flights) and pauses while off screen or in a hidden tab. */
(function () {
  'use strict';

  var WORDS = { all: 'All homes', zoomIn: 'Zoom in', zoomOut: 'Zoom out', close: 'Back to all homes',
                soon: 'Opens soon', visit: 'Visit', list: 'See them in the list', nav: 'Portfolio navigator',
                apps: '{n} apps' };

  function fib(n, i) { // point i of n spread evenly on a unit sphere
    var y = 1 - (i + 0.5) * 2 / n, r = Math.sqrt(1 - y * y), t = i * 2.399963;
    return [Math.cos(t) * r, y, Math.sin(t) * r];
  }

  function hexA(hex, a) {
    var h = hex.replace('#', ''); if (h.length === 3) h = h.replace(/./g, '$&$&');
    var n = parseInt(h, 16);
    return 'rgba(' + (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + a + ')';
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  var CSS = '.po-bar{display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:12px 12px 0}' +
    '.po-bar button{font:inherit;font-size:.82rem;font-weight:600;line-height:1;padding:8px 12px;border-radius:999px;border:1px solid var(--po-line);background:rgba(255,255,255,.85);color:var(--po-ink);cursor:pointer;display:inline-flex;align-items:center;gap:6px;min-height:34px}' +
    '.po-bar button:hover{border-color:var(--po-ink)}' +
    '.po-bar button[aria-pressed=true]{background:var(--po-ink);color:#fff;border-color:var(--po-ink)}' +
    '.po-bar button:focus-visible,.po-panel a:focus-visible,.po-panel button:focus-visible{outline:2px solid var(--po-ink);outline-offset:2px}' +
    '.po-dot{width:9px;height:9px;border-radius:50%;flex:none}' +
    '.po-zoom{margin-left:auto;display:flex;gap:6px}.po-zoom button{width:34px;justify-content:center;padding:0;font-size:1.05rem}' +
    '.po-stage{position:relative}' +
    '.po-panel{position:absolute;top:10px;right:10px;bottom:10px;width:300px;overflow:auto;background:rgba(255,255,255,.95);border:1px solid var(--po-line);border-radius:14px;padding:14px 16px;box-shadow:0 10px 30px rgba(0,0,0,.08);color:var(--po-ink);font-size:.86rem;text-align:left}' +
    '.po-panel[hidden]{display:none}' +
    '.po-ph{display:flex;align-items:center;gap:8px}.po-ph strong{font-size:1.05rem;flex:1}' +
    '.po-ph button{font:inherit;border:1px solid var(--po-line);background:#fff;color:var(--po-ink);border-radius:999px;width:30px;height:30px;cursor:pointer;font-size:1rem;line-height:1}' +
    '.po-line{margin:4px 0 8px;color:var(--po-muted)}' +
    '.po-dom{margin:0 0 6px;display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center}' +
    '.po-panel a{color:var(--po-ink);font-weight:600;text-decoration:underline;text-underline-offset:2px}' +
    '.po-sec h4{margin:12px 0 4px;font-size:.72rem;letter-spacing:.06em;text-transform:uppercase;color:var(--po-muted)}' +
    '.po-sec h4 span{font-weight:500}' +
    '.po-sec ul{list-style:none;margin:0;padding:0}.po-sec li{padding:3px 0;display:flex;flex-wrap:wrap;gap:4px 8px;align-items:baseline}' +
    '.po-sec li.on{background:rgba(0,0,0,.05);border-radius:6px;margin:0 -6px;padding:3px 6px}' +
    '.po-host{color:var(--po-muted);font-size:.76rem}' +
    '.po-off{font-weight:600;color:var(--po-muted)}' +
    '.po-soon{font-size:.7rem;font-weight:600;color:#8a5a12;border:1px dashed #B7791F;border-radius:999px;padding:1px 7px;white-space:nowrap}' +
    '.po-more{display:inline-block;margin-top:12px}' +
    '@media(max-width:720px){.po-panel{position:static;width:auto;margin:0 10px 12px;max-height:none;box-shadow:none}.po-zoom{margin-left:0}}';

  function mount(canvas, data, opts) {
    opts = opts || {};
    var ink = opts.ink || '#1d1b16', muted = opts.muted || '#6b6458', lineCol = opts.line || 'rgba(0,0,0,.12)';
    var font = opts.font || 'Inter, system-ui, sans-serif';
    var words = {}; for (var w in WORDS) words[w] = (opts.words && opts.words[w]) || WORDS[w];
    var pendingLabel = opts.pendingLabel || 'Certificate pending';
    var pendingTip = opts.pendingTip || '';
    var still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    var ctx = canvas.getContext('2d');

    // ---- the 3D model: hubs on a ring, each hub's sections (sub-groups) round it, apps on a small shell round their section
    var nodes = [], hubs = [], secs = [], H = data.hubs.length;
    var center = { kind: 'center', name: data.center.name, p: [0, 0, 0], r: 15 };
    nodes.push(center);
    data.hubs.forEach(function (h, i) {
      var a = i / H * Math.PI * 2;
      var hub = { kind: 'hub', key: h.key, name: h.name, line: h.line || '', domain: h.domain, pending: !!h.pending, countText: h.countText,
                  color: h.color, sections: h.sections, p: [Math.cos(a), (i % 2 ? 0.12 : -0.12), Math.sin(a)], r: 11, apps: [] };
      hubs.push(hub); nodes.push(hub);
      // sections fan out in an arc above the hub (screen up is -y), so the hub's own label below stays clear from
      // any angle; a little outward so they clear the centre spokes
      var u = [Math.cos(a), 0, Math.sin(a)], tg = [-Math.sin(a), 0, Math.cos(a)];
      var list = h.sections.filter(function (s) { return s.apps.length; }), K = list.length, R = K > 1 ? 0.36 : 0.25;
      hub.secs = [];
      list.forEach(function (s, j) {
        var b = -Math.PI / 2 + (K > 1 ? (j / (K - 1) - 0.5) * 2.1 : 0), cb = Math.cos(b), sb = Math.sin(b);
        var shell = 0.05 + Math.min(s.apps.length, 20) * 0.0045;
        var sec = { kind: 'sec', name: s.name, data: s, hub: hub, color: h.color, r: 6, shell: shell, apps: [],
                    p: [hub.p[0] + R * cb * tg[0] + 0.14 * u[0], hub.p[1] + R * sb, hub.p[2] + R * cb * tg[2] + 0.14 * u[2]] };
        hub.secs.push(sec); secs.push(sec); nodes.push(sec);
        s.apps.forEach(function (ap, k) {
          var f = fib(s.apps.length, k);
          var n = { kind: 'app', app: ap, sec: s.name, secNode: sec, hub: hub, color: h.color, r: 4,
                    p: [sec.p[0] + f[0] * shell, sec.p[1] + f[1] * shell, sec.p[2] + f[2] * shell] };
          sec.apps.push(n); hub.apps.push(n); nodes.push(n);
        });
      });
    });
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', data.center.name + ': ' + hubs.map(function (h) {
      return h.name + ' (' + h.apps.length + ')'; }).join(', '));

    // ---- the controls round the canvas: bar of homes + zoom above, panel of the chosen home's apps
    var wrap = canvas.parentNode;
    if (!document.getElementById('po-css')) { var st = el('style'); st.id = 'po-css'; st.textContent = CSS; document.head.appendChild(st); }
    wrap.style.setProperty('--po-ink', ink); wrap.style.setProperty('--po-muted', muted); wrap.style.setProperty('--po-line', lineCol);
    var bar = el('div', 'po-bar'); bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', words.nav);
    var stage = el('div', 'po-stage');
    wrap.insertBefore(bar, canvas); wrap.insertBefore(stage, canvas); stage.appendChild(canvas);
    var panel = el('div', 'po-panel'); panel.hidden = true; panel.setAttribute('aria-live', 'polite');
    stage.appendChild(panel);
    var btns = [];
    function addBtn(label, hub, color) {
      var b = el('button'); b.type = 'button';
      if (color) { var d = el('span', 'po-dot'); d.style.background = color; b.appendChild(d); }
      b.appendChild(document.createTextNode(label));
      b.addEventListener('click', function () { focusHub(hub, true); });
      bar.appendChild(b); btns.push({ b: b, hub: hub });
    }
    addBtn(words.all, null);
    hubs.forEach(function (h) { addBtn(h.name, h, h.color); });
    var zoomBox = el('span', 'po-zoom');
    [['−', words.zoomOut, 1 / 1.3], ['+', words.zoomIn, 1.3]].forEach(function (z) {
      var b = el('button', '', z[0]); b.type = 'button'; b.setAttribute('aria-label', z[1]); b.title = z[1];
      b.addEventListener('click', function () { zoomBy(z[2]); });
      zoomBox.appendChild(b);
    });
    bar.appendChild(zoomBox);

    var rows = {}, secBoxes = {}; // app key -> panel row, section name -> panel box, for highlighting
    function domainLink(host, pending, label) {
      if (pending) {
        var s = el('span'); s.appendChild(el('span', 'po-off', host)); s.appendChild(document.createTextNode(' '));
        var t = el('span', 'po-soon', words.soon); if (pendingTip) t.title = pendingTip; s.appendChild(t); return s;
      }
      var a = el('a', '', (label ? label + ' ' : '') + host + ' ↗'); a.href = 'https://' + host; a.target = '_blank'; a.rel = 'noopener';
      return a;
    }
    function fillPanel(h) {
      panel.textContent = ''; rows = {}; secBoxes = {};
      if (!h) { panel.hidden = true; return; }
      var head = el('div', 'po-ph'), d = el('span', 'po-dot'); d.style.background = h.color;
      head.appendChild(d); head.appendChild(el('strong', '', h.name));
      var x = el('button', '', '×'); x.type = 'button'; x.setAttribute('aria-label', words.close); x.title = words.close;
      x.addEventListener('click', function () { focusHub(null, true); });
      head.appendChild(x); panel.appendChild(head);
      panel.appendChild(el('p', 'po-line', h.line + ' · ' + (h.countText || words.apps.replace('{n}', h.apps.length))));
      var dom = el('p', 'po-dom'); dom.appendChild(domainLink(h.domain, h.pending, words.visit)); panel.appendChild(dom);
      h.sections.forEach(function (s) {
        if (!s.apps.length) return;
        var box = el('div', 'po-sec'), hd = el('h4', '', s.name + ' '); hd.appendChild(el('span', '', '' + s.apps.length));
        box.appendChild(hd);
        var secNode = h.secs.filter(function (x) { return x.data === s; })[0];
        hd.addEventListener('mouseenter', function () { hl = secNode; draw(); });
        hd.addEventListener('mouseleave', function () { hl = null; draw(); });
        secBoxes[s.name] = box;
        var ul = el('ul');
        s.apps.forEach(function (ap) {
          var li = el('li');
          if (ap.pending || !ap.url) {
            li.appendChild(el('span', 'po-off', ap.name));
            var t = el('span', 'po-soon', words.soon); if (pendingTip) t.title = pendingTip; li.appendChild(t);
          } else {
            var a = el('a', '', ap.name); a.href = ap.url; a.target = '_blank'; a.rel = 'noopener';
            li.appendChild(a); li.appendChild(el('span', 'po-host', ap.host || ''));
          }
          var node = h.apps.filter(function (n) { return n.app === ap; })[0];
          li.addEventListener('mouseenter', function () { hl = node; draw(); });
          li.addEventListener('mouseleave', function () { hl = null; draw(); });
          rows[ap.key] = li; ul.appendChild(li);
        });
        box.appendChild(ul); panel.appendChild(box);
      });
      if (opts.listHref) {
        var more = el('a', 'po-more', words.list); more.href = opts.listHref(h.key); panel.appendChild(more);
      }
      panel.hidden = false; panel.scrollTop = 0;
    }

    // ---- camera: yaw/pitch turn the model, look = the point we fly to, zoom = how close
    var yaw = 0.5, pitch = 0.42, yawTo = null, spin = still ? 0 : 0.00014; // radians per ms: one turn in ~45 s
    var look = [0, 0, 0], lookTo = [0, 0, 0], zoom = 1, zoomTo = 1, userZoom = 1;
    var W = 0, Hh = 0, dpr = 1, scale = 1, cx = 0, cy = 0;
    var focus = null, hover = null, hl = null, drag = null, raf = 0, visible = true, last = 0;

    function size() {
      var b = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = b.width; Hh = b.height;
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(Hh * dpr);
      // the ring plus an app shell reaches ~1.45 x scale at the front (perspective), so frame for that
      scale = Math.min(W * 0.31, Hh * 0.4);
      var side = focus && W > 720 ? 320 : 0; // the panel covers the right side on wide screens
      cx = (W - side) / 2; cy = Hh * (focus ? 0.5 : 0.52); // the groups sit above their homes, so the picture is top-heavy
      draw();
    }

    function project(p) {
      var px = p[0] - look[0], py = p[1] - look[1], pz = p[2] - look[2];
      var cy_ = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
      var x = px * cy_ - pz * sy, z = px * sy + pz * cy_;
      var y = py * cp - z * sp; z = py * sp + z * cp;
      var k = 3.2 / (3.2 + z), sc = scale * zoom;
      return { x: cx + x * sc * k, y: cy + y * sc * k, z: z, k: k * Math.sqrt(zoom) };
    }

    function label(text, x, y, col) { // text with a soft halo so it reads over dots and lines
      ctx.lineJoin = 'round'; ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(255,255,255,.88)';
      ctx.strokeText(text, x, y); ctx.fillStyle = col; ctx.fillText(text, x, y);
    }

    function draw() {
      if (!W) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, Hh);
      nodes.forEach(function (n) { n.s = project(n.p); });
      var c = center.s, mark = hover || hl;

      // orbit ring of the hubs
      ctx.beginPath();
      for (var t = 0; t <= 64; t++) {
        var a = t / 64 * Math.PI * 2, q = project([Math.cos(a), 0, Math.sin(a)]);
        if (t) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y);
      }
      ctx.strokeStyle = lineCol; ctx.lineWidth = 1; ctx.setLineDash([3, 5]); ctx.stroke(); ctx.setLineDash([]);

      // spokes: centre -> hub -> section -> apps
      hubs.forEach(function (h) {
        var on = !focus || focus === h;
        ctx.strokeStyle = hexA(h.color, on ? 0.35 : 0.1); ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(h.s.x, h.s.y); ctx.stroke();
        h.secs.forEach(function (sc) {
          ctx.strokeStyle = hexA(h.color, on ? 0.4 : 0.08); ctx.lineWidth = 1.1;
          ctx.beginPath(); ctx.moveTo(h.s.x, h.s.y); ctx.lineTo(sc.s.x, sc.s.y); ctx.stroke();
          ctx.lineWidth = 0.7;
          sc.apps.forEach(function (n) {
            ctx.strokeStyle = hexA(h.color, (on ? 0.22 : 0.05) * Math.min(1, n.s.k));
            ctx.beginPath(); ctx.moveTo(sc.s.x, sc.s.y); ctx.lineTo(n.s.x, n.s.y); ctx.stroke();
          });
        });
      });

      // nodes back to front
      var order = nodes.slice().sort(function (a, b) { return b.s.z - a.s.z; });
      order.forEach(function (n) {
        var s = n.s, dim = focus && n.kind !== 'hub' && n.hub && n.hub !== focus;
        var depth = Math.max(0.35, Math.min(1, 1.15 - s.z * 0.45));
        var r = n.r * s.k * (n === mark ? 1.6 : mark && mark.kind === 'sec' && n.secNode === mark ? 1.3 : 1);
        if (n.kind === 'center') {
          var g = ctx.createRadialGradient(s.x - r * 0.4, s.y - r * 0.4, 1, s.x, s.y, r * 1.2);
          g.addColorStop(0, '#ffffff'); g.addColorStop(1, ink);
          ctx.fillStyle = g; ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, 7); ctx.fill();
          return;
        }
        var col = n.color;
        ctx.globalAlpha = dim ? 0.18 : depth;
        if (n.kind === 'hub') {
          var g2 = ctx.createRadialGradient(s.x - r * 0.4, s.y - r * 0.4, 1, s.x, s.y, r * 1.3);
          g2.addColorStop(0, hexA(col, 0.55)); g2.addColorStop(1, col);
          ctx.fillStyle = g2; ctx.beginPath(); ctx.arc(s.x, s.y, r * (focus === n ? 1.25 : 1), 0, 7); ctx.fill();
        } else if (n.kind === 'sec') { // a ring: a group, not a product
          ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, 7); ctx.fill();
          ctx.strokeStyle = col; ctx.lineWidth = 2.2; ctx.stroke();
          ctx.fillStyle = hexA(col, 0.35); ctx.beginPath(); ctx.arc(s.x, s.y, r * 0.42, 0, 7); ctx.fill();
          if (n === mark) { ctx.strokeStyle = ink; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(s.x, s.y, r + 4, 0, 7); ctx.stroke(); }
        } else {
          ctx.fillStyle = n.app.pending ? '#fff' : col; ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, 7); ctx.fill();
          if (n.app.pending) { // hollow + dashed: address waiting for its certificate
            ctx.strokeStyle = col; ctx.lineWidth = 1.6; ctx.stroke();
            ctx.strokeStyle = '#B7791F'; ctx.setLineDash([2, 2]); ctx.lineWidth = 1.2;
            ctx.beginPath(); ctx.arc(s.x, s.y, r + 2.5, 0, 7); ctx.stroke(); ctx.setLineDash([]);
          }
          if (n === mark) { ctx.strokeStyle = ink; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(s.x, s.y, r + 4, 0, 7); ctx.stroke(); }
        }
        ctx.globalAlpha = 1;
      });

      // labels: centre, hubs, and the focused hub's apps that face us
      ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      ctx.font = '700 13px ' + font;
      ctx.globalAlpha = focus ? 0.45 : 1; label(center.name, c.x, c.y + center.r * c.k + 6, ink); ctx.globalAlpha = 1;
      hubs.forEach(function (h) {
        var s = h.s, a = focus && focus !== h ? 0.45 : 1;
        ctx.globalAlpha = a * Math.max(0.5, Math.min(1, 1.2 - s.z * 0.5));
        var fk = Math.max(0.85, Math.min(1.15, s.k));
        ctx.font = '700 ' + Math.round(14 * fk) + 'px ' + font;
        label(h.name, s.x, s.y + h.r * s.k + 8, ink);
        ctx.font = '500 ' + Math.round(11 * fk) + 'px ' + font;
        label(h.line + ' · ' + h.apps.length, s.x, s.y + h.r * s.k + 8 + 17 * fk, muted);
        ctx.globalAlpha = 1;
      });
      // section names above their cluster of apps (hidden for homes that are not the chosen one)
      ctx.textBaseline = 'bottom';
      secs.forEach(function (sc) {
        if (focus && sc.hub !== focus) return;
        var s = sc.s, top = s.y - sc.shell * scale * zoom * s.k - 3;
        ctx.globalAlpha = Math.max(0.45, Math.min(1, 1.15 - s.z * 0.5));
        ctx.font = (focus ? '700 12px ' : '600 10.5px ') + font;
        label(sc.name + ' · ' + sc.apps.length, s.x, top, focus ? ink : muted);
        ctx.globalAlpha = 1;
      });
      if (focus) {
        ctx.font = '500 11px ' + font; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        focus.apps.forEach(function (n) {
          if ((n.s.z - focus.s.z < 0.02 && zoom > 2.6) || n === mark || (mark && mark === n.secNode)) label(n.app.name, n.s.x + 8, n.s.y, n.app.pending ? muted : ink);
        });
      }
      if (hover) tip(hover);
    }

    function tip(n) {
      var lines = n.kind === 'app' ? [n.app.name, n.hub.name + ' · ' + n.sec, n.app.host + (n.app.pending ? '  ·  ' + pendingLabel : '')]
                : n.kind === 'hub' ? [n.name, n.line, n.domain + ' · ' + n.apps.length]
                : n.kind === 'sec' ? [n.name, n.hub.name + ' · ' + words.apps.replace('{n}', n.apps.length)]
                : [n.name];
      ctx.font = '600 12px ' + font;
      var w = Math.max.apply(null, lines.map(function (l) { return ctx.measureText(l).width; })) + 20, h = lines.length * 17 + 12;
      var x = Math.min(W - w - 6, Math.max(6, n.s.x + 12)), y = Math.min(Hh - h - 6, Math.max(6, n.s.y - h - 10));
      ctx.fillStyle = 'rgba(255,255,255,.96)'; ctx.strokeStyle = lineCol; ctx.lineWidth = 1;
      ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w, h, 8); else ctx.rect(x, y, w, h); ctx.fill(); ctx.stroke();
      ctx.textAlign = 'left'; ctx.textBaseline = 'top';
      lines.forEach(function (l, i) {
        ctx.font = (i ? '500 11px ' : '700 12px ') + font;
        ctx.fillStyle = i === 2 && n.kind === 'app' && n.app.pending ? '#8a5a12' : i ? muted : ink;
        ctx.fillText(l, x + 10, y + 7 + i * 17);
      });
    }

    function pick(ev) {
      var b = canvas.getBoundingClientRect(), x = ev.clientX - b.left, y = ev.clientY - b.top, best = null, bd = 1e9;
      nodes.forEach(function (n) {
        if (!n.s) return;
        if (focus && n.kind !== 'hub' && n.hub && n.hub !== focus) return; // only the chosen home's apps are clickable
        var d = Math.hypot(n.s.x - x, n.s.y - y), lim = Math.max(9, n.r * n.s.k + 5);
        if (d < lim && (d - n.s.z * 4) < bd) { bd = d - n.s.z * 4; best = n; }
      });
      return best;
    }

    function focusHub(h, fromUser) {
      focus = h;
      btns.forEach(function (x) { x.b.setAttribute('aria-pressed', x.hub === h ? 'true' : 'false'); });
      if (h) { // turn so the hub faces us (its z most negative), fly to it and come closer
        var a = Math.atan2(h.p[2], h.p[0]);
        var target = -Math.PI / 2 - a, d = target - yaw;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        yawTo = yaw + d; lookTo = [h.p[0], h.p[1] - 0.17, h.p[2]]; zoomTo = 2.1 * userZoom; // aim between hub and its groups
      } else { lookTo = [0, 0, 0]; zoomTo = userZoom; }
      if (still) { if (yawTo !== null) yaw = yawTo; yawTo = null; look = lookTo.slice(); zoom = zoomTo; }
      hover = null; hl = null;
      fillPanel(h);
      size();
      if (fromUser && opts.onHub) opts.onHub(h ? h.key : null);
      kick();
    }

    function zoomBy(f) {
      userZoom = Math.max(0.6, Math.min(2.2, userZoom * f));
      zoomTo = (focus ? 2.1 : 1) * userZoom;
      if (still) zoom = zoomTo;
      kick();
    }

    function openApp(n) {
      if (n.app.pending || !n.app.url) { // no working address yet: show it in its home's list instead
        if (focus !== n.hub) focusHub(n.hub, true);
        var row = rows[n.app.key];
        if (row) { row.className = 'on'; row.scrollIntoView({ block: 'nearest' }); setTimeout(function () { row.className = ''; }, 2200); }
        return;
      }
      window.open(n.app.url, '_blank', 'noopener');
    }

    function openSec(sc) { // fly to its home and point at the section in the list
      if (focus !== sc.hub) focusHub(sc.hub, true);
      var box = secBoxes[sc.name];
      if (box) { panel.scrollTop = box.offsetTop - 8; hl = sc; draw(); setTimeout(function () { if (hl === sc) { hl = null; draw(); } }, 2200); }
    }

    // ---- input
    canvas.addEventListener('pointerdown', function (ev) {
      drag = { x: ev.clientX, y: ev.clientY, yaw: yaw, pitch: pitch, moved: false };
      canvas.setPointerCapture && canvas.setPointerCapture(ev.pointerId);
    });
    canvas.addEventListener('pointermove', function (ev) {
      if (drag) {
        var dx = ev.clientX - drag.x, dy = ev.clientY - drag.y;
        if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
        yaw = drag.yaw + dx * 0.008; yawTo = null;
        pitch = Math.max(0.05, Math.min(1.1, drag.pitch + dy * 0.004));
        draw(); return;
      }
      var n = pick(ev);
      if (n !== hover) { hover = n; canvas.style.cursor = n && n.kind !== 'center' ? 'pointer' : 'grab'; draw(); }
    });
    canvas.addEventListener('pointerleave', function () { if (!drag && hover) { hover = null; draw(); } });
    canvas.addEventListener('pointerup', function (ev) {
      var moved = drag && drag.moved; drag = null;
      if (moved) return;
      var n = pick(ev);
      if (!n || n.kind === 'center') { if (focus) focusHub(null, true); return; }
      if (n.kind === 'hub') { focusHub(n === focus ? null : n, true); return; }
      if (n.kind === 'sec') { openSec(n); return; }
      openApp(n);
    });
    wrap.addEventListener('keydown', function (ev) {
      var t = ev.target; if (t && (t.tagName === 'A')) return;
      var i = hubs.indexOf(focus);
      if (ev.key === 'ArrowRight') { focusHub(hubs[(i + 1) % H], true); }
      else if (ev.key === 'ArrowLeft') { focusHub(hubs[(i - 1 + H) % H], true); }
      else if (ev.key === '+' || ev.key === '=') { zoomBy(1.3); }
      else if (ev.key === '-') { zoomBy(1 / 1.3); }
      else if (ev.key === 'Escape' && focus) { focusHub(null, true); }
      else return;
      ev.preventDefault();
      var on = btns.filter(function (x) { return x.hub === focus; })[0];
      if (on && bar.contains(document.activeElement)) on.b.focus();
    });

    // ---- loop: slow turn, eases to the chosen home; sleeps when off screen, hidden or still
    function ease(cur, to, f) { return Math.abs(to - cur) < 0.0015 ? to : cur + (to - cur) * f; }
    function frame(t) {
      raf = 0;
      var dt = last ? Math.min(50, t - last) : 16; last = t;
      var busy = false, f = Math.min(1, dt * 0.006);
      if (yawTo !== null) {
        yaw = ease(yaw, yawTo, f); if (yaw === yawTo) yawTo = null; busy = true;
      } else if (spin && !drag && !hover && !focus) { yaw += spin * dt; busy = true; }
      for (var i = 0; i < 3; i++) { if (look[i] !== lookTo[i]) { look[i] = ease(look[i], lookTo[i], f); busy = true; } }
      if (zoom !== zoomTo) { zoom = ease(zoom, zoomTo, f); busy = true; }
      draw();
      if (busy && visible && !document.hidden) raf = requestAnimationFrame(frame);
      else last = 0;
    }
    function kick() { if (!raf) raf = requestAnimationFrame(frame); }
    canvas.addEventListener('pointerleave', kick);
    document.addEventListener('visibilitychange', kick);
    var io = window.IntersectionObserver && new IntersectionObserver(function (e) { visible = e[0].isIntersecting; if (visible) kick(); });
    if (io) io.observe(canvas);
    var ro = window.ResizeObserver && new ResizeObserver(size);
    if (ro) ro.observe(canvas); else window.addEventListener('resize', size);
    focusHub(null); kick();

    return {
      focus: function (key) { focusHub(hubs.filter(function (h) { return h.key === key; })[0] || null); },
      destroy: function () {
        if (raf) cancelAnimationFrame(raf); if (io) io.disconnect(); if (ro) ro.disconnect();
        document.removeEventListener('visibilitychange', kick);
        if (bar.parentNode) bar.parentNode.removeChild(bar);
        if (stage.parentNode) { stage.parentNode.insertBefore(canvas, stage); stage.parentNode.removeChild(stage); }
      }
    };
  }

  window.PortfolioOrbit = { mount: mount };
})();
