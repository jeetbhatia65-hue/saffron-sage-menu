// Interactive 3D dish viewer (Three.js r186). Loaded only when a customer opens a dish.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

export function webglAvailable() {
  try { const c = document.createElement('canvas'); return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl'))); } catch { return false; }
}

const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const ease = (t) => 1 - Math.pow(1 - t, 3);

// Glass, ice and drinks: a tint that deepens towards the edge (as real glass does) plus pure reflections on top.
// order = draw order from inside to outside; tint, opacity in the middle and at the edge, how fast the edge starts, reflection strength
const CLEAR = {
  liquid: { order: 1, tint: 0xead373, mid: 0.27, edge: 0.60, pow: 1.7, shine: 0.0, rough: 0.30 },
  oil: { order: 1, tint: 0xd8ac2c, mid: 0.50, edge: 0.75, pow: 2.0, shine: 0.60, rough: 0.06 },
  ice: { order: 2, tint: 0x9fb4bd, mid: 0.07, edge: 0.60, pow: 1.4, shine: 0.10, rough: 0.18 },
  glass: { order: 3, tint: 0x46524f, mid: 0.02, edge: 0.60, pow: 2.4, shine: 0.10, rough: 0.05 },
};

export class DishViewer {
  constructor(host, { onProgress, onInteract, onContextLost } = {}) {
    this.host = host; this.onProgress = onProgress; this.onInteract = onInteract; this.onContextLost = onContextLost;
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = 1.0;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.VSMShadowMap; r.shadowMap.autoUpdate = false; // soft shadow, redrawn only while the dish itself moves
    r.setClearColor(0x000000, 0);
    r.domElement.className = 'viewer-canvas';
    r.domElement.setAttribute('aria-label', 'Interactive 3D model. Drag to rotate, pinch or scroll to zoom.');
    host.appendChild(r.domElement);
    r.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.stop(); this.onContextLost && this.onContextLost(); });

    this.scene = new THREE.Scene();
    this.pmrem = new THREE.PMREMGenerator(r);
    this.envTex = this.pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envTex; this.scene.environmentIntensity = 0.58;
    // real photo-studio light (Poly Haven, CC0): gives sauces, glass and porcelain believable reflections
    new HDRLoader().load(new URL('../assets/env/studio.hdr', import.meta.url).href, (hdr) => {
      if (this.disposed) { hdr.dispose(); return; }
      hdr.mapping = THREE.EquirectangularReflectionMapping;
      const real = this.pmrem.fromEquirectangular(hdr).texture; hdr.dispose();
      this.scene.environment = real; this.scene.environmentRotation.y = 2.1; this.envTex.dispose(); this.envTex = real;
    }, undefined, () => { /* keep the built-in room light */ });
    this.scene.add(new THREE.HemisphereLight(0xffefd9, 0xd8b98f, 0.62));
    const key = this.key = new THREE.DirectionalLight(0xfff0dc, 2.9); // window light from the upper left, as in the photos
    key.castShadow = true; key.shadow.mapSize.set(512, 512); key.shadow.radius = 11; key.shadow.blurSamples = 25; key.shadow.intensity = 0.8; key.shadow.bias = -0.0004; key.shadow.normalBias = 0.006;
    this.scene.add(key, key.target);
    const rim = this.rim = new THREE.DirectionalLight(0xffffff, 0.7); this.scene.add(rim);
    this.ground = new THREE.Mesh(new THREE.CircleGeometry(1, 64), new THREE.ShadowMaterial({ opacity: 0.15 }));
    this.ground.rotation.x = -Math.PI / 2; this.ground.receiveShadow = true; this.scene.add(this.ground);
    // contact shadow: drawn once per dish from its real outline near the table, then blurred
    const target = () => new THREE.WebGLRenderTarget(256, 256, { depthBuffer: false });
    this.contactRT = [target(), target()];
    this.contact = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.contactRT[0].texture, color: 0x2a1c10, transparent: true, depthWrite: false, toneMapped: false, opacity: 0.5 }));
    this.contact.rotation.x = -Math.PI / 2; this.contact.renderOrder = -1;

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
    this.loader = new GLTFLoader(); this.loader.setMeshoptDecoder(MeshoptDecoder);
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
      this.renderer.shadowMap.needsUpdate = true;
      if (this.intro.t >= 1) this.intro = null;
    }
    this.controls.update(dt);
    this.renderer.render(this.scene, this.camera);
  }
  clearModel() {
    if (!this.model) return;
    this.contact.removeFromParent(); this.scene.remove(this.model);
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
    const aniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    const clearParts = [];
    model.traverse((o) => {
      if (!o.isMesh) return;
      const m = o.material; const clear = CLEAR[m.name.split('.')[0]];
      o.castShadow = !clear; o.receiveShadow = !clear;
      for (const t of [m.map, m.normalMap, m.roughnessMap]) if (t) t.anisotropy = aniso;
      if (clear) clearParts.push([o, clear]);
    });
    for (const [o, c] of clearParts) this.makeClear(o, c);
    const box = new THREE.Box3().setFromObject(model);
    const center = box.getCenter(new THREE.Vector3());
    model.position.x -= center.x; model.position.z -= center.z; model.position.y -= box.min.y; // sit on the ground
    const pivot = new THREE.Group(); pivot.add(model); this.scene.add(pivot); this.model = pivot;
    const b2 = new THREE.Box3().setFromObject(pivot); this.sphere = b2.getBoundingSphere(new THREE.Sphere());
    const r = this.sphere.radius;
    this.ground.scale.setScalar(r * 3); this.ground.position.y = 0.001;
    this.drawContact(pivot, r);
    this.key.position.set(-2.3 * r, 4.6 * r, -0.7 * r); this.key.target.position.copy(this.sphere.center); this.rim.position.set(2.4 * r, 2 * r, 3 * r);
    const sc = this.key.shadow.camera; sc.left = -r * 1.6; sc.right = r * 1.6; sc.top = r * 1.6; sc.bottom = -r * 1.6; sc.near = 0.01; sc.far = r * 12; sc.updateProjectionMatrix();
    this.frame(true); this.renderer.shadowMap.needsUpdate = true;
    this.intro = reduceMotion() ? null : { t: 0 };
    this.controls.autoRotate = this.userAutoRotate;
    return true;
  }
  makeClear(o, c) {
    o.material.dispose();
    o.material = new THREE.ShaderMaterial({
      uniforms: { tint: { value: new THREE.Color(c.tint) }, mid: { value: c.mid }, edge: { value: c.edge }, p: { value: c.pow } }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: 'varying vec3 vN, vV; void main() { vec4 m = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = -m.xyz; gl_Position = projectionMatrix * m; }',
      fragmentShader: 'uniform vec3 tint; uniform float mid, edge, p; varying vec3 vN, vV; void main() { float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), p); gl_FragColor = vec4(tint, mix(mid, edge, f)); #include <colorspace_fragment> }'.replace('#include', '\n#include').replace('> }', '>\n}'),
    });
    o.renderOrder = c.order * 2;
    if (!c.shine) return;
    const shine = new THREE.Mesh(o.geometry, new THREE.MeshStandardMaterial({ color: 0x000000, roughness: c.rough, metalness: 0, envMapIntensity: 1.6 * c.shine, transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor })); // adds light only, the page stays visible behind
    shine.renderOrder = c.order * 2 + 1; o.add(shine);
  }
  drawContact(pivot, r) {
    const re = this.renderer, half = r * 1.3, slab = r * 0.14;
    const cam = new THREE.OrthographicCamera(-half, half, half, -half, 0, slab); cam.position.set(0, 0, 0); cam.up.set(0, 0, -1); cam.lookAt(0, -1, 0); cam.position.y = slab;
    const near = new THREE.ShaderMaterial({
      uniforms: { slab: { value: slab } }, side: THREE.DoubleSide, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      vertexShader: 'varying float vH; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vH = w.y; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: 'uniform float slab; varying float vH; void main() { if (vH > slab) discard; float a = 1.0 - max(vH, 0.0) / slab; gl_FragColor = vec4(1.0, 1.0, 1.0, a * a); }',
    });
    const blur = new THREE.ShaderMaterial({
      uniforms: { t: { value: null }, d: { value: new THREE.Vector2() } }, depthTest: false, depthWrite: false, blending: THREE.NoBlending,
      vertexShader: 'varying vec2 v; void main() { v = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: 'uniform sampler2D t; uniform vec2 d; varying vec2 v; void main() { float a = 0.0, w = 0.0; for (int i = -8; i <= 8; i++) { float x = float(i), g = exp(-x * x / 26.0); a += texture2D(t, v + d * x).a * g; w += g; } gl_FragColor = vec4(1.0, 1.0, 1.0, a / w); }',
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), blur), qs = new THREE.Scene(), qc = new THREE.Camera(); quad.frustumCulled = false; qs.add(quad);
    const own = new THREE.Scene(); own.overrideMaterial = near; const parent = pivot.parent; own.add(pivot);
    const oldTarget = re.getRenderTarget(), oldAlpha = re.getClearAlpha(); re.setClearAlpha(0);
    const [a, b] = this.contactRT;
    re.setRenderTarget(a); re.clear(); re.render(own, cam);
    for (const k of [1.6, 0.8]) for (const [src, dst, dx, dy] of [[a, b, k / 256, 0], [b, a, 0, k / 256]]) { blur.uniforms.t.value = src.texture; blur.uniforms.d.value.set(dx, dy); re.setRenderTarget(dst); re.clear(); re.render(qs, qc); }
    re.setRenderTarget(oldTarget); re.setClearAlpha(oldAlpha);
    if (parent) parent.add(pivot);
    this.contact.scale.set(half * 2, half * 2, 1); this.contact.position.set(0, 0.0006, 0); pivot.add(this.contact); // turns together with the dish
    near.dispose(); blur.dispose(); quad.geometry.dispose();
  }
  homeView() {
    const s = this.sphere; const fov = THREE.MathUtils.degToRad(this.camera.fov / 2);
    const fitV = s.radius / Math.sin(fov); const fitH = s.radius / Math.sin(Math.atan(Math.tan(fov) * this.camera.aspect));
    const dist = Math.max(fitV, fitH) * 0.87;
    const e = THREE.MathUtils.degToRad(34), a = THREE.MathUtils.degToRad(4);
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
    this.disposed = true; this.stop(); clearTimeout(this.idle); this.ro.disconnect(); this.clearModel();
    this.controls.dispose(); this.envTex.dispose(); this.pmrem.dispose(); this.ground.geometry.dispose(); this.ground.material.dispose(); this.contact.geometry.dispose(); this.contact.material.dispose(); for (const t of this.contactRT) t.dispose();
    this.timer.dispose(); this.renderer.dispose(); this.renderer.forceContextLoss(); this.renderer.domElement.remove();
  }
}
