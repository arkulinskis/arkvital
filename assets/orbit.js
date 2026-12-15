/* Portfolio Orbit: a 3D navigator of the Addanapp portfolio (Addanapp in the middle, four hubs around it, every app
   orbiting its hub). Plain canvas 2D with a small perspective projection: no libraries, ~10 KB.
   Master copy: APP_MAKER/portfolio-orbit/orbit.js -> copied to ArkVital/assets/orbit.js and addanapp-forms/theme/assets/.

   PortfolioOrbit.mount(canvas, data, opts) -> {focus(hubKey), destroy()}
     data = {center: {name}, hubs: [{key, name, domain, line, color, sections: [{name, apps: [{key, name, url, host, pending}]}]}]}
     opts = {ink, muted, line, font, pendingLabel, onHub(key), onApp(app, hub)}  (onApp default: open app.url in a new tab)
   Drag to turn, hover for names, click a hub to bring it to the front (and call onHub), click an app to open it.
   Honours prefers-reduced-motion (no auto-turn) and pauses while off screen or in a hidden tab.
   The canvas is a picture for screen readers (role=img + label); pages keep real links (hub cards, app lists) beside it. */
(function () {
  'use strict';

  function fib(n, i) { // point i of n spread evenly on a unit sphere
    var y = 1 - (i + 0.5) * 2 / n, r = Math.sqrt(1 - y * y), t = i * 2.399963;
    return [Math.cos(t) * r, y, Math.sin(t) * r];
  }

  function hexA(hex, a) {
    var h = hex.replace('#', ''); if (h.length === 3) h = h.replace(/./g, '$&$&');
    var n = parseInt(h, 16);
    return 'rgba(' + (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + a + ')';
  }

  function mount(canvas, data, opts) {
    opts = opts || {};
    var ink = opts.ink || '#1d1b16', muted = opts.muted || '#6b6458', lineCol = opts.line || 'rgba(0,0,0,.12)';
    var font = opts.font || 'Inter, system-ui, sans-serif';
    var pendingLabel = opts.pendingLabel || 'Certificate pending';
    var still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    var ctx = canvas.getContext('2d');

    // ---- the 3D model: hubs on a ring, apps on a small shell round their hub (sections kept together)
    var nodes = [], hubs = [], H = data.hubs.length;
    var center = { kind: 'center', name: data.center.name, p: [0, 0, 0], r: 15 };
    nodes.push(center);
    data.hubs.forEach(function (h, i) {
      var a = i / H * Math.PI * 2;
      var hub = { kind: 'hub', key: h.key, name: h.name, line: h.line || '', domain: h.domain, color: h.color,
                  p: [Math.cos(a), (i % 2 ? 0.12 : -0.12), Math.sin(a)], r: 11, apps: [] };
      hubs.push(hub); nodes.push(hub);
      var all = [];
      h.sections.forEach(function (s) { s.apps.forEach(function (ap) { all.push({ app: ap, sec: s.name }); }); });
      var shell = 0.24 + Math.min(all.length, 30) * 0.006;
      all.forEach(function (it, j) {
        var f = fib(all.length, j);
        var n = { kind: 'app', app: it.app, sec: it.sec, hub: hub, color: h.color, r: 4.2,
                  p: [hub.p[0] + f[0] * shell, hub.p[1] + f[1] * shell * 0.8, hub.p[2] + f[2] * shell] };
        hub.apps.push(n); nodes.push(n);
      });
    });
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', data.center.name + ': ' + hubs.map(function (h) {
      return h.name + ' (' + h.apps.length + ')'; }).join(', '));

    // ---- camera
    var yaw = 0.5, pitch = 0.42, yawTo = null, spin = still ? 0 : 0.0016;
    var W = 0, Hh = 0, dpr = 1, scale = 1, cx = 0, cy = 0;
    var focus = null, hover = null, drag = null, raf = 0, visible = true, last = 0;

    function size() {
      var b = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = b.width; Hh = b.height;
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(Hh * dpr);
      // the ring plus an app shell reaches ~1.45 x scale at the front (perspective), so frame for that
      scale = Math.min(W * 0.31, Hh * 0.4); cx = W / 2; cy = Hh * 0.45;
      draw();
    }

    function project(p) {
      var cy_ = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
      var x = p[0] * cy_ - p[2] * sy, z = p[0] * sy + p[2] * cy_;
      var y = p[1] * cp - z * sp; z = p[1] * sp + z * cp;
      var k = 3.2 / (3.2 + z);
      return { x: cx + x * scale * k, y: cy + y * scale * k, z: z, k: k };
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
      var c = center.s;

      // orbit ring of the hubs
      ctx.beginPath();
      for (var t = 0; t <= 64; t++) {
        var a = t / 64 * Math.PI * 2, q = project([Math.cos(a), 0, Math.sin(a)]);
        if (t) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y);
      }
      ctx.strokeStyle = lineCol; ctx.lineWidth = 1; ctx.setLineDash([3, 5]); ctx.stroke(); ctx.setLineDash([]);

      // spokes: centre -> hub -> apps
      hubs.forEach(function (h) {
        var on = !focus || focus === h;
        ctx.strokeStyle = hexA(h.color, on ? 0.35 : 0.1); ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(h.s.x, h.s.y); ctx.stroke();
        ctx.lineWidth = 0.7;
        h.apps.forEach(function (n) {
          ctx.strokeStyle = hexA(h.color, (on ? 0.22 : 0.05) * n.s.k);
          ctx.beginPath(); ctx.moveTo(h.s.x, h.s.y); ctx.lineTo(n.s.x, n.s.y); ctx.stroke();
        });
      });

      // nodes back to front
      var order = nodes.slice().sort(function (a, b) { return b.s.z - a.s.z; });
      order.forEach(function (n) {
        var s = n.s, dim = focus && n.kind === 'app' && n.hub !== focus;
        var depth = Math.max(0.35, Math.min(1, 1.15 - s.z * 0.45));
        var r = n.r * s.k * (n === hover ? 1.5 : 1);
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
        } else {
          ctx.fillStyle = col; ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, 7); ctx.fill();
          if (n.app.pending) { // dashed ring: address waiting for its certificate
            ctx.strokeStyle = '#B7791F'; ctx.setLineDash([2, 2]); ctx.lineWidth = 1.2;
            ctx.beginPath(); ctx.arc(s.x, s.y, r + 2.5, 0, 7); ctx.stroke(); ctx.setLineDash([]);
          }
        }
        ctx.globalAlpha = 1;
      });

      // labels: centre, hubs, and the focused hub's apps that face us
      ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      ctx.font = '700 13px ' + font;
      label(center.name, c.x, c.y + center.r * c.k + 6, ink);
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
      if (focus) {
        ctx.font = '500 11px ' + font; ctx.fillStyle = ink; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        focus.apps.forEach(function (n) {
          if (n.s.z < 0.05 || n === hover) label(n.app.name, n.s.x + 7, n.s.y, ink);
        });
      }
      if (hover) tip(hover);
    }

    function tip(n) {
      var lines = n.kind === 'app' ? [n.app.name, n.hub.name + ' · ' + n.sec, n.app.host + (n.app.pending ? '  ·  ' + pendingLabel : '')]
                : n.kind === 'hub' ? [n.name, n.line, n.domain + ' · ' + n.apps.length]
                : [n.name];
      ctx.font = '600 12px ' + font;
      var w = Math.max.apply(null, lines.map(function (l) { return ctx.measureText(l).width; })) + 20, h = lines.length * 17 + 12;
      var x = Math.min(W - w - 6, Math.max(6, n.s.x + 12)), y = Math.min(Hh - h - 6, Math.max(6, n.s.y - h - 10));
      ctx.fillStyle = 'rgba(255,255,255,.96)'; ctx.strokeStyle = lineCol; ctx.lineWidth = 1;
      ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w, h, 8); else ctx.rect(x, y, w, h); ctx.fill(); ctx.stroke();
      ctx.textAlign = 'left'; ctx.textBaseline = 'top';
      lines.forEach(function (l, i) {
        ctx.font = (i ? '500 11px ' : '700 12px ') + font;
        ctx.fillStyle = i === 2 && n.kind === 'app' && n.app.pending ? '#B7791F' : i ? muted : ink;
        ctx.fillText(l, x + 10, y + 7 + i * 17);
      });
    }

    function pick(ev) {
      var b = canvas.getBoundingClientRect(), x = ev.clientX - b.left, y = ev.clientY - b.top, best = null, bd = 1e9;
      nodes.forEach(function (n) {
        if (!n.s) return;
        var d = Math.hypot(n.s.x - x, n.s.y - y), lim = Math.max(9, n.r * n.s.k + 5);
        if (d < lim && (d - n.s.z * 4) < bd) { bd = d - n.s.z * 4; best = n; }
      });
      return best;
    }

    function focusHub(h) {
      focus = h;
      if (h) { // turn so the hub faces us (its z most negative)
        var a = Math.atan2(h.p[2], h.p[0]);
        var target = -Math.PI / 2 - a, d = target - yaw;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        yawTo = yaw + d;
      }
      kick();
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
      if (!n || n.kind === 'center') { focusHub(null); return; }
      if (n.kind === 'hub') { focusHub(n); if (opts.onHub) opts.onHub(n.key); return; }
      if (opts.onApp) opts.onApp(n.app, n.hub.key);
      else if (n.app.url) window.open(n.app.url, '_blank', 'noopener');
    });

    // ---- loop: slow turn, eases to a focused hub; sleeps when off screen, hidden or still
    function frame(t) {
      raf = 0;
      var dt = last ? Math.min(50, t - last) : 16; last = t;
      var busy = false;
      if (yawTo !== null) {
        var d = yawTo - yaw; yaw += d * Math.min(1, dt * 0.006);
        if (Math.abs(d) < 0.002) { yaw = yawTo; yawTo = null; } busy = true;
      } else if (spin && !drag && !hover && !focus) { yaw += spin * dt; busy = true; }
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
    size(); kick();

    return {
      focus: function (key) { focusHub(hubs.filter(function (h) { return h.key === key; })[0] || null); },
      destroy: function () { if (raf) cancelAnimationFrame(raf); if (io) io.disconnect(); if (ro) ro.disconnect(); }
    };
  }

  window.PortfolioOrbit = { mount: mount };
})();
