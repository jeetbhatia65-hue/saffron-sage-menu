// "Living photo": gives a flat dish photo a sense of depth without pretending it is a 3D model.
// The photo tilts towards the finger/mouse, sways gently when idle, has a moving light sheen and a
// ground shadow that shifts with the tilt. Pinch, wheel and the zoom buttons zoom; drag pans when zoomed.
export class LivingPhoto {
  constructor(stage) {
    this.stage = stage;
    stage.innerHTML = '<div class="lp-shadow"></div><div class="lp-tilt"><img id="photoImg" alt="" draggable="false"><div class="lp-sheen"></div></div>';
    this.tilt = stage.querySelector('.lp-tilt'); this.img = stage.querySelector('img');
    this.sheen = stage.querySelector('.lp-sheen'); this.shadow = stage.querySelector('.lp-shadow');
    this.reduce = matchMedia('(prefers-reduced-motion: reduce)');
    this.rx = 0; this.ry = 0; this.trx = 0; this.try = 0; // current / target tilt (deg)
    this.zoom = 1; this.tzoom = 1; this.px = 0; this.py = 0; this.tpx = 0; this.tpy = 0;
    this.pointers = new Map(); this.lastInput = 0; this.running = false; this.t0 = performance.now();
    this._loop = this._loop.bind(this);
    this._bind();
  }
  setImage(src, alt) {
    this.img.src = src || ''; this.img.alt = alt || '';
    const mask = src ? `url("${src}")` : 'none';
    this.sheen.style.webkitMaskImage = mask; this.sheen.style.maskImage = mask;
    this.reset(true);
  }
  start() { if (!this.running) { this.running = true; this.t0 = performance.now(); requestAnimationFrame(this._loop); } }
  stop() { this.running = false; }
  zoomBy(f) { this.tzoom = Math.min(2.6, Math.max(0.8, this.tzoom * f)); if (this.tzoom <= 1.02) { this.tpx = 0; this.tpy = 0; } this.lastInput = performance.now(); }
  reset(instant = false) {
    this.tzoom = 1; this.tpx = 0; this.tpy = 0; this.trx = 0; this.try = 0;
    if (instant) { this.zoom = 1; this.px = 0; this.py = 0; this.rx = 0; this.ry = 0; }
  }
  _aim(clientX, clientY) {
    const r = this.stage.getBoundingClientRect();
    const x = (clientX - r.left) / r.width - 0.5, y = (clientY - r.top) / r.height - 0.5;
    this.try = Math.max(-1, Math.min(1, x * 2)) * 16; this.trx = Math.max(-1, Math.min(1, -y * 2)) * 12;
    this.lastInput = performance.now();
  }
  _bind() {
    const s = this.stage;
    s.addEventListener('pointerdown', (e) => {
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 2) { const [a, b] = [...this.pointers.values()]; this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z: this.tzoom }; }
      try { s.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      this.dragFrom = { x: e.clientX, y: e.clientY, px: this.tpx, py: this.tpy };
      if (this.tzoom <= 1.02) this._aim(e.clientX, e.clientY);
    });
    s.addEventListener('pointermove', (e) => {
      const p = this.pointers.get(e.pointerId);
      if (p) { p.x = e.clientX; p.y = e.clientY; }
      if (this.pointers.size === 2 && this.pinch) {
        const [a, b] = [...this.pointers.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y);
        this.tzoom = Math.min(2.6, Math.max(0.8, this.pinch.z * d / this.pinch.d)); this.lastInput = performance.now(); return;
      }
      if (p && this.tzoom > 1.02) { // pan while zoomed
        const r = s.getBoundingClientRect(), lim = (this.tzoom - 1) * 0.5;
        this.tpx = Math.max(-lim * r.width, Math.min(lim * r.width, this.dragFrom.px + e.clientX - this.dragFrom.x));
        this.tpy = Math.max(-lim * r.height, Math.min(lim * r.height, this.dragFrom.py + e.clientY - this.dragFrom.y));
        this.lastInput = performance.now(); return;
      }
      if (p || e.pointerType === 'mouse') this._aim(e.clientX, e.clientY);
    });
    const up = (e) => { this.pointers.delete(e.pointerId); if (this.pointers.size < 2) this.pinch = null; if (e.pointerType !== 'mouse') { this.trx = 0; this.try = 0; } };
    s.addEventListener('pointerup', up); s.addEventListener('pointercancel', up);
    s.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { this.trx = 0; this.try = 0; } });
    s.addEventListener('wheel', (e) => { e.preventDefault(); this.zoomBy(e.deltaY < 0 ? 1.12 : 1 / 1.12); }, { passive: false });
    s.addEventListener('dblclick', () => { if (this.tzoom > 1.05) this.reset(); else this.zoomBy(1.8); });
    // phones without a finger on the screen: follow how the phone is held (Android; iOS needs a permission prompt, skipped)
    window.addEventListener('deviceorientation', (e) => {
      if (!this.running || this.pointers.size || e.gamma == null) return;
      if (performance.now() - this.lastInput < 1500) return;
      this.orient = { ry: Math.max(-1, Math.min(1, e.gamma / 30)) * 10, rx: Math.max(-1, Math.min(1, (e.beta - 45) / 30)) * -8 };
    });
  }
  _loop(now) {
    if (!this.running) return;
    const reduce = this.reduce.matches;
    let trx = this.trx, tryy = this.try;
    const idle = now - this.lastInput > 2500 && !this.pointers.size;
    if (idle && this.orient && !reduce) { trx = this.orient.rx; tryy = this.orient.ry; }
    else if (idle && !reduce) { const t = (now - this.t0) / 1000; trx = Math.sin(t * 0.7) * 4; tryy = Math.sin(t * 0.45) * 7; }
    const k = reduce ? 1 : 0.09;
    this.rx += (trx - this.rx) * k; this.ry += (tryy - this.ry) * k;
    this.zoom += (this.tzoom - this.zoom) * (reduce ? 1 : 0.18);
    this.px += (this.tpx - this.px) * 0.25; this.py += (this.tpy - this.py) * 0.25;
    const bob = reduce || !idle ? 0 : Math.sin((now - this.t0) / 1000 * 1.1) * 5;
    this.tilt.style.transform = `translate3d(${this.px}px, ${this.py + bob}px, 0) scale(${this.zoom}) rotateX(${this.rx}deg) rotateY(${this.ry}deg)`;
    // light comes from the upper left, so the sheen slides opposite to the tilt
    this.sheen.style.setProperty('--sx', `${50 - this.ry * 2.6}%`); this.sheen.style.setProperty('--sy', `${32 + this.rx * 2.6}%`);
    const lift = 1 + Math.abs(this.rx) / 40 + bob / 60;
    this.shadow.style.transform = `translate(calc(-50% + ${-this.ry * 1.6 + this.px}px), ${this.py}px) scale(${this.zoom * (1.02 - Math.abs(this.ry) / 90)}, ${this.zoom / lift})`;
    this.shadow.style.opacity = String(0.55 - Math.min(0.25, Math.abs(bob) / 40));
    requestAnimationFrame(this._loop);
  }
}
