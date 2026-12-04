// Interactive 3D dish viewer (Three.js r186). Loaded only when a customer opens a dish.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export function webglAvailable() {
  try { const c = document.createElement('canvas'); return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl'))); } catch { return false; }
}

const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const ease = (t) => 1 - Math.pow(1 - t, 3);

export class DishViewer {
  constructor(host, { onProgress, onInteract, onContextLost } = {}) {
    this.host = host; this.onProgress = onProgress; this.onInteract = onInteract; this.onContextLost = onContextLost;
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = 0.95;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    r.setClearColor(0x000000, 0);
    r.domElement.className = 'viewer-canvas';
    r.domElement.setAttribute('aria-label', 'Interactive 3D model. Drag to rotate, pinch or scroll to zoom.');
    host.appendChild(r.domElement);
    r.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.stop(); this.onContextLost && this.onContextLost(); });

    this.scene = new THREE.Scene();
    this.pmrem = new THREE.PMREMGenerator(r);
    this.envTex = this.pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envTex; this.scene.environmentIntensity = 0.55;
    this.scene.add(new THREE.HemisphereLight(0xfffaf0, 0xb59a7a, 0.45));
    const key = this.key = new THREE.DirectionalLight(0xfff1dc, 2.2);
    key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.radius = 5; key.shadow.bias = -0.0005; key.shadow.normalBias = 0.01;
    this.scene.add(key, key.target);
    const rim = new THREE.DirectionalLight(0xffffff, 0.8); rim.position.set(3, 2, -3); this.scene.add(rim);
    this.ground = new THREE.Mesh(new THREE.CircleGeometry(1, 64), new THREE.ShadowMaterial({ opacity: 0.22 }));
    this.ground.rotation.x = -Math.PI / 2; this.ground.receiveShadow = true; this.scene.add(this.ground);

    this.camera = new THREE.PerspectiveCamera(30, 1, 0.01, 100);
    const c = this.controls = new OrbitControls(this.camera, r.domElement);
    c.enableDamping = true; c.dampingFactor = 0.08; c.enablePan = false; c.rotateSpeed = 0.75; c.zoomSpeed = 0.9;
    c.minPolarAngle = THREE.MathUtils.degToRad(8); c.maxPolarAngle = THREE.MathUtils.degToRad(84);
    c.autoRotateSpeed = 1.1; this.userAutoRotate = !reduceMotion(); c.autoRotate = this.userAutoRotate;
    c.addEventListener('start', () => { this.tween = null; c.autoRotate = false; clearTimeout(this.idle); this.onInteract && this.onInteract(); });
    c.addEventListener('end', () => { clearTimeout(this.idle); this.idle = setTimeout(() => { c.autoRotate = this.userAutoRotate; }, 6000); });

    this.timer = new THREE.Timer(); this.timer.connect(document);
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(host);
    this.resize();
    this.loader = new GLTFLoader();
    this.model = null; this.loadToken = 0;
  }
  resize() {
    const w = this.host.clientWidth || 1, h = this.host.clientHeight || 1;
    this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    if (this.sphere) this.frame(false);
  }
  start() { this.renderer.setAnimationLoop(() => this.tick()); }
  stop() { this.renderer.setAnimationLoop(null); }
  tick() {
    this.timer.update(); const dt = Math.min(this.timer.getDelta(), 0.05);
    if (this.tween) {
      const tw = this.tween; tw.t = Math.min(1, tw.t + dt / tw.dur); const k = ease(tw.t);
      this.camera.position.lerpVectors(tw.fromPos, tw.toPos, k); this.controls.target.lerpVectors(tw.fromTarget, tw.toTarget, k);
      if (tw.t >= 1) this.tween = null;
    }
    if (this.intro && this.model) {
      this.intro.t = Math.min(1, this.intro.t + dt / 0.9); const k = ease(this.intro.t);
      this.model.scale.setScalar(0.86 + 0.14 * k); this.model.rotation.y = (1 - k) * -0.6;
      if (this.intro.t >= 1) this.intro = null;
    }
    this.controls.update(dt);
    this.renderer.render(this.scene, this.camera);
  }
  clearModel() {
    if (!this.model) return;
    this.scene.remove(this.model);
    this.model.traverse((o) => {
      if (!o.isMesh) return;
      o.geometry.dispose();
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        for (const v of Object.values(m)) if (v && v.isTexture) v.dispose();
        m.dispose();
      }
    });
    this.model = null; this.sphere = null;
  }
  async load(url) {
    const token = ++this.loadToken;
    const gltf = await new Promise((resolve, reject) => this.loader.load(url, resolve, (e) => {
      if (token === this.loadToken && this.onProgress && e.total) this.onProgress(e.loaded / e.total);
    }, reject));
    if (token !== this.loadToken) { gltf.scene.traverse((o) => { if (o.isMesh) o.geometry.dispose(); }); return false; }
    this.clearModel();
    const model = gltf.scene;
    model.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    const box = new THREE.Box3().setFromObject(model);
    const center = box.getCenter(new THREE.Vector3());
    model.position.x -= center.x; model.position.z -= center.z; model.position.y -= box.min.y; // sit on the ground
    const pivot = new THREE.Group(); pivot.add(model); this.scene.add(pivot); this.model = pivot;
    const b2 = new THREE.Box3().setFromObject(pivot); this.sphere = b2.getBoundingSphere(new THREE.Sphere());
    const r = this.sphere.radius;
    this.ground.scale.setScalar(r * 3); this.ground.position.y = 0.001;
    this.key.position.set(-2 * r, 4 * r, 2.5 * r); this.key.target.position.copy(this.sphere.center);
    const sc = this.key.shadow.camera; sc.left = -r * 1.6; sc.right = r * 1.6; sc.top = r * 1.6; sc.bottom = -r * 1.6; sc.near = 0.01; sc.far = r * 12; sc.updateProjectionMatrix();
    this.frame(true);
    this.intro = reduceMotion() ? null : { t: 0 };
    this.controls.autoRotate = this.userAutoRotate;
    return true;
  }
  homeView() {
    const s = this.sphere; const fov = THREE.MathUtils.degToRad(this.camera.fov / 2);
    const fitV = s.radius / Math.sin(fov); const fitH = s.radius / Math.sin(Math.atan(Math.tan(fov) * this.camera.aspect));
    const dist = Math.max(fitV, fitH) * 1.02;
    const e = THREE.MathUtils.degToRad(30), a = THREE.MathUtils.degToRad(18);
    return { pos: new THREE.Vector3(s.center.x + Math.sin(a) * Math.cos(e) * dist, s.center.y + Math.sin(e) * dist, s.center.z + Math.cos(a) * Math.cos(e) * dist), target: s.center.clone(), dist };
  }
  frame(snap) {
    const h = this.homeView(); this.home = h;
    this.controls.minDistance = h.dist * 0.35; this.controls.maxDistance = h.dist * 2.2;
    if (snap) { this.camera.position.copy(h.pos); this.controls.target.copy(h.target); this.controls.update(); }
  }
  animateTo(pos, target, dur = 0.7) {
    this.tween = { t: 0, dur: reduceMotion() ? 0.01 : dur, fromPos: this.camera.position.clone(), toPos: pos, fromTarget: this.controls.target.clone(), toTarget: target };
  }
  zoom(factor) {
    if (!this.sphere) return;
    const off = this.camera.position.clone().sub(this.controls.target);
    const len = THREE.MathUtils.clamp(off.length() * factor, this.controls.minDistance, this.controls.maxDistance);
    this.animateTo(this.controls.target.clone().add(off.setLength(len)), this.controls.target.clone(), 0.45);
  }
  reset() { if (this.home) this.animateTo(this.home.pos.clone(), this.home.target.clone(), 0.8); }
  setAutoRotate(on) { this.userAutoRotate = on; this.controls.autoRotate = on; }
  dispose() {
    this.stop(); clearTimeout(this.idle); this.ro.disconnect(); this.clearModel();
    this.controls.dispose(); this.envTex.dispose(); this.pmrem.dispose(); this.ground.geometry.dispose(); this.ground.material.dispose();
    this.timer.dispose(); this.renderer.dispose(); this.renderer.forceContextLoss(); this.renderer.domElement.remove();
  }
}
