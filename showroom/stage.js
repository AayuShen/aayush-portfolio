/* The showroom: renderer, camera + orbit controls, studio lighting,
   a reflective charcoal floor and a stationary illuminated platform. */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Reflector } from 'three/addons/objects/Reflector.js';

const BG = 0x09090a;

export const PLATFORM_R = 3.35;     // metres; the car is ~4.5 m long
export const PLATFORM_H = 0.06;

function radialTexture(stops, size = 256) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  stops.forEach(([o, col]) => grd.addColorStop(o, col));
  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createStage(canvas, host) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setClearColor(BG, 1);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(BG);
  scene.fog = new THREE.Fog(BG, 11, 26);

  // studio reflections: a softbox room baked into an environment map
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new RoomEnvironment(renderer);
  const envMap = pmrem.fromScene(envScene, 0.035).texture;
  scene.environment = envMap;
  envScene.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
  pmrem.dispose();

  /* ---- camera + controls ---- */
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 80);
  const DEFAULT = { target: new THREE.Vector3(0, 0.62, 0), pos: new THREE.Vector3(6.6, 2.35, 7.4) };
  camera.position.copy(DEFAULT.pos);

  const controls = new OrbitControls(camera, canvas);
  controls.target.copy(DEFAULT.target);
  controls.enableDamping = true;          // inertia after release
  controls.dampingFactor = 0.075;
  controls.rotateSpeed = 0.75;
  controls.zoomSpeed = 0.7;
  controls.enablePan = false;
  controls.minDistance = 4.2;
  controls.maxDistance = 13.5;
  controls.minPolarAngle = 0.06;                          // bird's-eye, never flips over the top
  controls.maxPolarAngle = THREE.MathUtils.degToRad(112); // dips under the floor to see the underbody
  controls.autoRotateSpeed = 0.55;
  controls.update();

  /* ---- lights ---- */
  scene.add(new THREE.HemisphereLight(0xdfe4ee, 0x0a0a0a, 0.35));

  const spot = new THREE.SpotLight(0xfff4e8, 140, 0, THREE.MathUtils.degToRad(34), 0.75, 1.6);
  spot.position.set(0.8, 8.5, 1.6);
  spot.target.position.set(0, 0, 0);
  spot.castShadow = true;
  spot.shadow.mapSize.set(2048, 2048);
  spot.shadow.camera.near = 4;
  spot.shadow.camera.far = 14;
  spot.shadow.bias = -0.00012;
  spot.shadow.normalBias = 0.02;
  spot.shadow.radius = 5;
  scene.add(spot, spot.target);

  const key = new THREE.DirectionalLight(0xffffff, 1.1);
  key.position.set(-6, 4, 5);
  const rim = new THREE.DirectionalLight(0xcfd8ff, 1.4);
  rim.position.set(4, 3.2, -7);
  const fill = new THREE.DirectionalLight(0xfff0e0, 0.45);
  fill.position.set(7, 1.5, 2);
  scene.add(key, rim, fill);

  /* ---- floor: a real mirror under a dark satin overlay, fading into the dark ---- */
  const floorGroup = new THREE.Group();
  scene.add(floorGroup);

  const mirror = new Reflector(new THREE.CircleGeometry(16, 64), {
    textureWidth: 1024, textureHeight: 1024, color: 0x8a8a8a, clipBias: 0.003,
  });
  mirror.rotation.x = -Math.PI / 2;
  mirror.position.y = -0.002;
  floorGroup.add(mirror);

  const satin = new THREE.Mesh(
    new THREE.CircleGeometry(16, 64),
    new THREE.MeshStandardMaterial({ color: 0x0a0a0b, roughness: 0.85, metalness: 0, transparent: true, opacity: 0.86, envMapIntensity: 0.02 }),
  );
  satin.rotation.x = -Math.PI / 2;
  satin.receiveShadow = true;
  floorGroup.add(satin);

  // pool of light from the spot, and a vignette that melts the floor into the background
  const pool = new THREE.Mesh(
    new THREE.CircleGeometry(7.5, 64),
    new THREE.MeshBasicMaterial({ map: radialTexture([[0, 'rgba(255,246,236,.16)'], [0.45, 'rgba(255,246,236,.06)'], [1, 'rgba(255,246,236,0)']]), transparent: true, depthWrite: false }),
  );
  pool.rotation.x = -Math.PI / 2;
  pool.position.y = 0.001;
  floorGroup.add(pool);

  const vignette = new THREE.Mesh(
    new THREE.RingGeometry(6.5, 16.5, 96),
    new THREE.MeshBasicMaterial({ color: BG, transparent: true, depthWrite: false, alphaMap: null, opacity: 1 }),
  );
  // a ring whose alpha rises toward the outside
  {
    const pos = vignette.geometry.attributes.position;
    const col = new Float32Array(pos.count * 4);
    for (let i = 0; i < pos.count; i++) {
      const r = Math.hypot(pos.getX(i), pos.getY(i));
      const a = THREE.MathUtils.smoothstep(r, 6.5, 13);
      col.set([1, 1, 1, a], i * 4);
    }
    vignette.geometry.setAttribute('color', new THREE.BufferAttribute(col, 4));
    vignette.material.vertexColors = true;
    vignette.material.color.set(BG);
  }
  vignette.rotation.x = -Math.PI / 2;
  vignette.position.y = 0.003;
  floorGroup.add(vignette);

  /* ---- the platform: stationary, satin black, with a soft illuminated edge ---- */
  const platform = new THREE.Group();
  scene.add(platform);
  const deck = new THREE.Mesh(
    new THREE.CircleGeometry(PLATFORM_R, 128),
    // satin black deck; the mirror underneath shows through faintly as a reflection of the car
    new THREE.MeshStandardMaterial({ color: 0x0d0d0f, roughness: 0.82, metalness: 0, envMapIntensity: 0.02, transparent: true, opacity: 0.8 }),
  );
  deck.rotation.x = -Math.PI / 2;
  deck.position.y = PLATFORM_H;
  deck.receiveShadow = true;
  platform.add(deck);

  const skirt = new THREE.Mesh(
    new THREE.CylinderGeometry(PLATFORM_R, PLATFORM_R + 0.02, PLATFORM_H, 128, 1, true),
    new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.4, metalness: 0.6, envMapIntensity: 0.25, side: THREE.FrontSide }),
  );
  skirt.position.y = PLATFORM_H / 2;
  platform.add(skirt);

  // a thin warm-white light line around the edge, plus its glow on the floor
  const edge = new THREE.Mesh(
    new THREE.RingGeometry(PLATFORM_R - 0.035, PLATFORM_R - 0.012, 160),
    new THREE.MeshBasicMaterial({ color: 0xf2c27c, transparent: true, opacity: 0.9, toneMapped: false }),   // golden edge light
  );
  edge.rotation.x = -Math.PI / 2;
  edge.position.y = PLATFORM_H + 0.001;
  platform.add(edge);

  const glowTex = (() => {
    const s = 512, c = document.createElement('canvas');
    c.width = c.height = s;
    const g = c.getContext('2d');
    const inner = (PLATFORM_R / (PLATFORM_R + 0.9)) * (s / 2);
    const grd = g.createRadialGradient(s / 2, s / 2, inner * 0.9, s / 2, s / 2, s / 2);
    grd.addColorStop(0, 'rgba(236,176,104,0)');
    grd.addColorStop(0.12, 'rgba(236,176,104,.32)');
    grd.addColorStop(0.35, 'rgba(236,176,104,.08)');
    grd.addColorStop(1, 'rgba(236,176,104,0)');
    g.fillStyle = grd; g.fillRect(0, 0, s, s);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const glow = new THREE.Mesh(
    new THREE.PlaneGeometry((PLATFORM_R + 0.9) * 2, (PLATFORM_R + 0.9) * 2),
    new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
  );
  glow.rotation.x = -Math.PI / 2;
  glow.position.y = 0.004;
  platform.add(glow);

  // ignition pulse: a ring of light that runs out across the deck
  const pulse = new THREE.Mesh(
    new THREE.RingGeometry(0.96, 1, 128),
    new THREE.MeshBasicMaterial({ color: 0xf5d29a, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
  );
  pulse.rotation.x = -Math.PI / 2;
  pulse.position.y = PLATFORM_H + 0.003;
  platform.add(pulse);
  let pulseT = -1;

  // floor elements are one-sided, so diving under the floor reveals the underbody
  [mirror, satin, pool, vignette, deck, edge, glow, pulse].forEach((m) => { m.material.side = THREE.FrontSide; });

  /* ---- sizing: keep the car in the empty part of the layout ---- */
  let W = 1, H = 1, shiftX = 0, shiftY = 0;
  function resize() {
    const r = host.getBoundingClientRect();
    W = Math.max(1, Math.round(r.width));
    H = Math.max(1, Math.round(r.height));
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    // narrow / portrait screens: pull back so the whole car fits the width
    camera.zoom = THREE.MathUtils.clamp(camera.aspect / 1.15, 0.64, 1);
    const wide = W > 900;
    shiftX = wide ? W * 0.17 : 0;           // desktop: car sits right of the text
    shiftY = wide ? 0 : -H * 0.1;           // mobile: car sits in the upper part
    camera.setViewOffset(W, H, -shiftX, -shiftY, W, H);
    camera.updateProjectionMatrix();
    const px = renderer.getPixelRatio();
    mirror.getRenderTarget().setSize(Math.round(W * px * 0.5), Math.round(H * px * 0.5));
  }

  /* ---- double-click: glide back to the default view ---- */
  let glide = null;
  function resetView() {
    glide = {
      t: 0,
      fromPos: camera.position.clone(), fromTarget: controls.target.clone(),
      fromSph: new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target)),
      toSph: new THREE.Spherical().setFromVector3(DEFAULT.pos.clone().sub(DEFAULT.target)),
    };
    // turn the short way round
    let d = glide.toSph.theta - glide.fromSph.theta;
    d = ((d + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
    glide.toSph.theta = glide.fromSph.theta + d;
  }
  const sph = new THREE.Spherical();
  function stepGlide(dt) {
    if (!glide) return false;
    glide.t = Math.min(1, glide.t + dt / 1.3);
    const e = glide.t < 0.5 ? 4 * glide.t ** 3 : 1 - (-2 * glide.t + 2) ** 3 / 2;
    controls.target.lerpVectors(glide.fromTarget, DEFAULT.target, e);
    sph.radius = THREE.MathUtils.lerp(glide.fromSph.radius, glide.toSph.radius, e);
    sph.phi = THREE.MathUtils.lerp(glide.fromSph.phi, glide.toSph.phi, e);
    sph.theta = THREE.MathUtils.lerp(glide.fromSph.theta, glide.toSph.theta, e);
    camera.position.setFromSpherical(sph).add(controls.target);
    if (glide.t >= 1) glide = null;
    return true;
  }
  controls.addEventListener('start', () => { glide = null; });

  function firePulse() { pulseT = 0; }
  function stepPulse(dt) {
    if (pulseT < 0) return false;
    pulseT += dt / 1.6;
    const e = 1 - (1 - Math.min(1, pulseT)) ** 3;
    const r = 0.6 + e * (PLATFORM_R - 0.7);
    pulse.scale.setScalar(r);
    pulse.material.opacity = 0.75 * (1 - Math.min(1, pulseT)) ** 1.4;
    if (pulseT >= 1) { pulseT = -1; pulse.material.opacity = 0; }
    return true;
  }

  function dispose() {
    controls.dispose();
    scene.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) [].concat(o.material).forEach((m) => { Object.values(m).forEach((v) => v && v.isTexture && v.dispose()); m.dispose(); });
    });
    envMap.dispose();
    renderer.dispose();
  }

  return {
    renderer, scene, camera, controls, spot, platform, edge, glow,
    resize, resetView, stepGlide, firePulse, stepPulse, dispose,
    get size() { return { W, H }; },
  };
}
