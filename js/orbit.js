// Small orbit camera: drag to turn, pinch or wheel to zoom. Mouse and touch.
import * as THREE from 'three';

export function makeOrbit(camera, el, o = {}) {
  const s = {
    theta: o.theta ?? 0.5, phi: o.phi ?? 1.28, radius: o.radius ?? 3.6, zoom: 1,
    target: new THREE.Vector3(0, o.targetY ?? 0.72, 0),
    minPhi: 0.3, maxPhi: 1.54, minZoom: 0.45, maxZoom: 2.2,
  };
  const pts = new Map();
  let pinch = 0;
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const dist = () => { const [a, b] = [...pts.values()]; return Math.hypot(a.x - b.x, a.y - b.y) || 1; };

  el.addEventListener('pointerdown', (ev) => {
    try { el.setPointerCapture(ev.pointerId); } catch (_) { /* older browsers */ }
    pts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (pts.size === 2) pinch = dist();
  });
  el.addEventListener('pointermove', (ev) => {
    const p = pts.get(ev.pointerId);
    if (!p) return;
    const dx = ev.clientX - p.x, dy = ev.clientY - p.y;
    p.x = ev.clientX; p.y = ev.clientY;
    if (pts.size === 1) {
      s.theta -= dx * 0.008;
      s.phi = clamp(s.phi - dy * 0.008, s.minPhi, s.maxPhi);
    } else if (pts.size === 2) {
      const d = dist();
      s.zoom = clamp(s.zoom * (pinch / d), s.minZoom, s.maxZoom);
      pinch = d;
    }
  });
  const end = (ev) => { pts.delete(ev.pointerId); if (pts.size === 2) pinch = dist(); };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
  el.addEventListener('wheel', (ev) => {
    ev.preventDefault();
    s.zoom = clamp(s.zoom * Math.exp(ev.deltaY * 0.001), s.minZoom, s.maxZoom);
  }, { passive: false });

  s.update = () => {
    const r = s.radius * s.zoom, sp = Math.sin(s.phi);
    camera.position.set(
      s.target.x + r * sp * Math.sin(s.theta),
      s.target.y + r * Math.cos(s.phi),
      s.target.z + r * sp * Math.cos(s.theta),
    );
    camera.lookAt(s.target);
  };
  return s;
}
