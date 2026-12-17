// 3D incident cascade: one incident's cause tree as a holographic scene (three.js, pinned via the page's
// import map). The flat SVG tree renders first and stays if three.js cannot load, WebGL is missing, or the
// load takes longer than LOAD_TIMEOUT_MS, so the page never depends on the CDN. Positions come from the
// pure, tested layoutCascade(); this file only draws them. A slow CDN only delays the 3D: after
// LOAD_TIMEOUT_MS the flat tree counts as ready, and the scene still replaces it if three.js arrives later.
//   const c = mountCascade(el, rows, { color: (domain) => 'var(--d-power)', label, onReady: (mode) => {} });
//   c.replay(); c.destroy();
import { layoutCascade } from './cascade-layout.js';
import { tree as treeSvg, esc } from './svg.js';

const LOAD_TIMEOUT_MS = 4000;
const SCALE = { x: 4.2, y: 1.9, z: 1.7 };
const NODE_R = { ROOT: 0.3, SECONDARY: 0.23, AUXILIARY: 0.18 };
const TRAVEL_MS = 650;

let threePromise, webgl;
const loadThree = () => (threePromise ||= import('three'));
// Probe once per page: every probe would otherwise hold a WebGL context, and browsers cap them.
const hasWebGL = () => {
  if (webgl === undefined) {
    try {
      const c = document.createElement('canvas'), gl = window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl'));
      webgl = !!gl;
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    } catch { webgl = false; }
  }
  return webgl;
};
const lagText = (n) => (n.tier === 'ROOT' ? 'root' : `${n.lagSec >= 0 ? '+' : '−'}${Math.abs(Math.round(n.lagSec))} s`);

export function mountCascade(el, rows, { color = () => 'var(--series-1)', label = 'incident cause tree', onReady = () => {} } = {}) {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const { nodes, links } = layoutCascade(rows);
  el.classList.add('c3d');
  delete el.dataset.mode;
  el.innerHTML = `<div class="c3d-flat">${treeSvg(rows, { color, label, width: 640, height: 320 })}</div>
    <ul class="sr-only">${nodes.map((n) => `<li>${esc(n.name)}, ${esc(n.domain)}, ${n.tier}, ${lagText(n)}</li>`).join('')}</ul>
    <div class="c3d-axis" aria-hidden="true">TIER ↕ · TIME →</div>`;

  let dead = false, cleanup = () => {}, timer = 0;
  const settle = (mode, why) => {
    if (dead) return;
    el.dataset.mode = mode;
    if (why) console.info(`Cascade shown flat for now: ${why}`);
    onReady(mode);
  };

  if (!hasWebGL()) settle('flat', 'WebGL is not available');
  else {
    timer = setTimeout(() => { if (!el.dataset.mode) settle('flat', 'three.js is still loading'); }, LOAD_TIMEOUT_MS);
    loadThree().then((THREE) => {
      clearTimeout(timer);
      if (dead) return;
      try { cleanup = build(THREE); bootAt = performance.now(); settle('3d'); } catch (e) { settle('flat', e.message); }
    }, (e) => { clearTimeout(timer); settle('flat', e.message); });
  }

  let bootAt = performance.now();

  function build(THREE) {
    const css = getComputedStyle(el);
    const resolve = (c) => { const m = /^var\((--[\w-]+)\)$/.exec(c); return (m ? css.getPropertyValue(m[1]).trim() : c) || '#34e4ff'; };
    const W = () => Math.max(el.clientWidth, 1), H = () => Math.max(el.clientHeight, 1);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(W(), H(), false);
    el.prepend(renderer.domElement);
    renderer.domElement.setAttribute('aria-hidden', 'true');

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0x050b12, 9, 20);
    const camera = new THREE.PerspectiveCamera(38, W() / H(), 0.1, 100);
    const cyan = new THREE.Color('#34e4ff');

    const grid = new THREE.GridHelper(12, 24, cyan, cyan);
    grid.position.y = -SCALE.y - 0.7;
    grid.material.transparent = true; grid.material.opacity = 0.16;
    scene.add(grid);

    // Centre the tree on its own time extent so a one-sided cascade still sits mid-frame.
    const xMid = (Math.min(...nodes.map((n) => n.x)) + Math.max(...nodes.map((n) => n.x))) / 2;
    const pos = new Map();
    const items = nodes.map((n) => {
      const p = new THREE.Vector3((n.x - xMid) * SCALE.x, n.y * SCALE.y, n.z * SCALE.z);
      pos.set(n.name, p);
      const col = new THREE.Color(resolve(color(n.domain)));
      const r = NODE_R[n.tier] ?? 0.15;
      const core = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 2), new THREE.MeshBasicMaterial({ color: col }));
      const halo = new THREE.Mesh(new THREE.SphereGeometry(r * 2.3, 20, 14),
        new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false }));
      const ring = new THREE.Mesh(new THREE.RingGeometry(r * 1.6, r * 1.75, 40),
        new THREE.MeshBasicMaterial({ color: cyan, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false }));
      ring.rotation.x = Math.PI / 2;
      const group = new THREE.Group();
      group.add(core, halo, ring);
      group.position.copy(p);
      const drop = new THREE.Line(new THREE.BufferGeometry().setFromPoints([p, new THREE.Vector3(p.x, grid.position.y, p.z)]),
        new THREE.LineDashedMaterial({ color: cyan, transparent: true, opacity: 0.22, dashSize: 0.08, gapSize: 0.08 }));
      drop.computeLineDistances();
      scene.add(group, drop);
      const appearAt = n.tier === 'ROOT' ? 0 : (links.find((l) => l.to === n.name)?.delayMs ?? 0) + TRAVEL_MS;
      return { n, group, halo, ring, drop, appearAt };
    });

    const linkItems = links.map((l) => {
      const a = pos.get(l.from), b = pos.get(l.to);
      if (!a || !b) return null;
      const mid = a.clone().lerp(b, 0.5); mid.y += 0.45;
      const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getPoints(40)),
        new THREE.LineBasicMaterial({ color: cyan, transparent: true, opacity: 0.55 }));
      const pulse = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending }));
      scene.add(line, pulse);
      return { l, curve, line, pulse };
    }).filter(Boolean);
    const cycleMs = Math.max(0, ...linkItems.map((k) => k.l.delayMs)) + TRAVEL_MS + 1800;

    // HTML labels: crisp, focusable, and they carry the tooltip.
    const labelLayer = document.createElement('div');
    labelLayer.className = 'c3d-labels';
    const tip = document.createElement('div');
    tip.className = 'c3d-tip'; tip.hidden = true;
    const labels = items.map(({ n }) => {
      const s = document.createElement('span');
      s.className = `c3d-label${n.tier === 'ROOT' ? ' root' : ''}`;
      s.tabIndex = 0;
      s.innerHTML = `${esc(n.name)}<small>${lagText(n)}</small>`;
      const show = () => {
        tip.innerHTML = `<b>${esc(n.name)}</b><br>${esc(n.domain)} · ${n.tier}<br>${n.tier === 'ROOT' ? 'Root of this incident' : `${lagText(n)} after the root`}`;
        tip.hidden = false;
        const r = s.getBoundingClientRect(), box = el.getBoundingClientRect();
        tip.style.left = `${Math.min(Math.max(r.left - box.left, 4), box.width - 200)}px`;
        tip.style.top = `${r.bottom - box.top + 6}px`;
      };
      const hide = () => { tip.hidden = true; };
      s.addEventListener('pointerenter', show); s.addEventListener('focus', show);
      s.addEventListener('pointerleave', hide); s.addEventListener('blur', hide);
      labelLayer.append(s);
      return s;
    });
    el.append(labelLayer, tip);

    // Orbit: drag to turn, gentle drift when motion is allowed.
    let theta = -0.3, phi = 1.16, drag = null, dirty = true;
    const canvas = renderer.domElement;
    const down = (e) => { drag = { x: e.clientX, y: e.clientY, t: theta, p: phi }; canvas.setPointerCapture?.(e.pointerId); };
    const move = (e) => {
      if (!drag) return;
      theta = drag.t - (e.clientX - drag.x) * 0.008;
      phi = Math.min(1.45, Math.max(0.75, drag.p - (e.clientY - drag.y) * 0.005));
      dirty = true;
    };
    const up = () => { drag = null; };
    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);

    const ro = new ResizeObserver(() => { renderer.setSize(W(), H(), false); camera.aspect = W() / H(); camera.updateProjectionMatrix(); dirty = true; });
    ro.observe(el);
    let visible = true;
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) dirty = true; });
    io.observe(el);

    const v = new THREE.Vector3();
    let raf = 0;
    const frame = (now) => {
      raf = requestAnimationFrame(frame);
      if (!visible || (reduced && !dirty)) return;
      dirty = false;
      const t = reduced ? Infinity : now - bootAt;
      const drift = reduced || drag ? 0 : Math.sin(now * 0.00016) * 0.35;
      const radius = W() < 520 ? 11.5 : 8.6;
      camera.position.setFromSphericalCoords(radius, phi, theta + drift);
      camera.lookAt(0, -0.2, 0);

      for (const it of items) {
        const k = Math.min(1, Math.max(0, (t - it.appearAt) / 300));
        const sc = k === 0 ? 0.0001 : 0.6 + 0.4 * k;
        it.group.scale.setScalar(sc);
        it.drop.visible = k > 0;
        const beat = reduced ? 0 : (Math.sin(now * 0.004 + it.n.order) + 1) / 2;
        it.ring.scale.setScalar(1 + beat * 0.35);
        it.ring.material.opacity = 0.5 - beat * 0.35;
      }
      for (const k of linkItems) {
        const since = t - k.l.delayMs;
        k.line.visible = since >= 0;
        const phase = reduced ? -1 : (t < cycleMs ? since : ((t - k.l.delayMs) % cycleMs));
        const p = phase / TRAVEL_MS;
        k.pulse.visible = p >= 0 && p <= 1;
        if (k.pulse.visible) k.curve.getPoint(p, k.pulse.position);
      }
      renderer.render(scene, camera);

      // Place labels above their nodes, then nudge any that would overlap a label already placed.
      const w = W(), h = H();
      const placed = [];
      items.map((it, i) => {
        v.copy(it.group.position).project(camera);
        return { i, x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h, shown: it.group.scale.x > 0.5 && v.z < 1 };
      }).sort((a, b) => a.y - b.y).forEach((p) => {
        const s = labels[p.i];
        s.style.visibility = p.shown ? 'visible' : 'hidden';
        if (!p.shown) return;
        const lw = s.offsetWidth || 120, lh = (s.offsetHeight || 18) + 2;
        let top = p.y - lh - 8;
        const left = Math.min(Math.max(p.x - lw / 2, 2), w - lw - 2);
        for (let guard = 0; guard < 12; guard++) {
          const hit = placed.find((q) => left < q.left + q.w && left + lw > q.left && top < q.top + q.h && top + lh > q.top);
          if (!hit) break;
          top = hit.top + hit.h;
        }
        placed.push({ left, top, w: lw, h: lh });
        s.style.transform = `translate(${left}px, ${top}px)`;
      });
      if (!reduced) dirty = true;
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect(); io.disconnect();
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('pointercancel', up);
      scene.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
      renderer.dispose();
      renderer.forceContextLoss();
    };
  }

  return {
    replay() { if (!reduced) bootAt = performance.now(); },
    destroy() { dead = true; clearTimeout(timer); cleanup(); el.innerHTML = ''; el.classList.remove('c3d'); delete el.dataset.mode; },
  };
}
