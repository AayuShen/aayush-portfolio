/* The car: loads the glTF Vantage, sizes it to real-world scale on the platform,
   and rigs it for the showroom (spinning wheels on their own pivots, a sprung
   body, paint / glass / light materials, number plates, exhaust tips). */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { plateTexture } from './plate.js';
import { PLATFORM_H } from './stage.js';

const LENGTH = 4.5;   // the 2025 Vantage is 4,495 mm long

export const PAINTS = {
  black:  { name: 'Obsidian Black',       color: '#020203', metalness: 0.12, roughness: 0.3,  coatRough: 0.02,  env: 0.42 },
  green:  { name: 'British Racing Green', color: '#08301e', metalness: 0.5,  roughness: 0.32, coatRough: 0.03,  env: 0.95 },
  yellow: { name: 'Golden Yellow',        color: '#c78608', metalness: 0.42, roughness: 0.36, coatRough: 0.03,  env: 0.8 },
};

const MATCH = {
  paint: /Paint_Material/i,
  window: /Vantage_2024Window_Material/i,
  lampGlass: /^glass_light$/i,
  redGlass: /^red_glass$/i,
  amberGlass: /^orange_glass$/i,
  lights: /LightA_Material/i,
  plate: /ManufacturerPlate/i,
  interior: /InteriorA_Material/i,
  wheel: /^3DWheel (Front|Rear) (L|R)$/i,
  caliper: /^Calliper (Front|Rear) (L|R)/i,
};

export async function loadCar(url, scene, onProgress) {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.loadAsync(url, (e) => { if (e.total) onProgress(e.loaded / e.total); });
  const model = gltf.scene;

  /* ---- real-world scale, centred, wheels resting on the platform ---- */
  model.updateMatrixWorld(true);
  const raw = new THREE.Box3().setFromObject(model);
  const rawSize = raw.getSize(new THREE.Vector3());
  model.scale.multiplyScalar(LENGTH / rawSize.z);
  model.updateMatrixWorld(true);
  const box0 = new THREE.Box3().setFromObject(model);
  const c0 = box0.getCenter(new THREE.Vector3());
  model.position.x -= c0.x;
  model.position.z -= c0.z;
  model.position.y += PLATFORM_H - box0.min.y;

  const root = new THREE.Group();
  root.name = 'vantage';
  scene.add(root);
  root.add(model);
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);

  /* ---- find the parts ---- */
  const wheelNodes = [], caliperNodes = [];
  model.traverse((o) => {
    if (MATCH.wheel.test(o.name)) wheelNodes.push(o);
    else if (MATCH.caliper.test(o.name)) caliperNodes.push(o);
  });

  // wheels: each on a pivot at its own axle, so it can really roll
  const wheels = wheelNodes.map((node) => {
    const b = new THREE.Box3().setFromObject(node);
    const centre = b.getCenter(new THREE.Vector3());
    const pivot = new THREE.Group();
    pivot.name = `pivot ${node.name}`;
    pivot.position.copy(centre);
    root.add(pivot);
    pivot.updateMatrixWorld(true);
    pivot.attach(node);
    return { node, pivot, radius: (b.max.y - b.min.y) / 2, front: /front/i.test(node.name), centre };
  });
  // calipers stay put (they don't turn with the wheel)
  caliperNodes.forEach((n) => root.attach(n));

  // everything else is the sprung body: pitch / dive / shake happen around the axle line
  const axleY = wheels.length ? wheels[0].centre.y : box.min.y + 0.35;
  const springs = new THREE.Group();
  springs.position.set(0, axleY, 0);
  root.add(springs);
  const shell = new THREE.Group();
  shell.position.set(0, -axleY, 0);
  springs.add(shell);
  root.updateMatrixWorld(true);
  shell.attach(model);

  /* ---- materials ---- */
  const toRoot = (m) => new THREE.Matrix4().copy(root.matrixWorld).invert().multiply(m.matrixWorld);
  let paint = null;
  const bodyMeshes = [];
  const lights = { front: null, rear: null };
  const lamps = { head: [], tail: [] };
  const plates = [];
  let interior = null, redGlass = null;
  const disposables = [];

  const meshes = [];
  root.traverse((o) => { if (o.isMesh) meshes.push(o); });
  root.updateMatrixWorld(true);

  for (const mesh of meshes) {
    mesh.castShadow = true;
    mesh.receiveShadow = false;
    const mat = mesh.material;
    const n = mat.name || '';
    if (mat.envMapIntensity !== undefined) mat.envMapIntensity = 1;

    if (MATCH.paint.test(n)) {
      if (!paint) {
        paint = new THREE.MeshPhysicalMaterial({
          name: n, color: new THREE.Color(PAINTS.green.color),
          metalness: PAINTS.green.metalness, roughness: PAINTS.green.roughness,
          clearcoat: 1, clearcoatRoughness: PAINTS.green.coatRough,
          envMapIntensity: 1.25,
        });
        disposables.push(paint);
      }
      mat.dispose();
      mesh.material = paint;
      bodyMeshes.push(mesh);
    } else if (MATCH.window.test(n)) {
      // slightly tinted glass; no transmission pass (cheap, and looks right)
      mesh.material = new THREE.MeshPhysicalMaterial({
        name: n, color: 0x0b0f12, metalness: 0, roughness: 0.02, transparent: true, opacity: 0.5,
        envMapIntensity: 1.6, clearcoat: 1, clearcoatRoughness: 0.02, depthWrite: false, side: THREE.DoubleSide,
      });
      mat.dispose(); disposables.push(mesh.material);
      mesh.renderOrder = 2;
    } else if (MATCH.lampGlass.test(n)) {
      mesh.material = new THREE.MeshPhysicalMaterial({
        name: n, color: 0x16181b, metalness: 0, roughness: 0.03, transparent: true, opacity: 0.32,
        envMapIntensity: 1.6, clearcoat: 1, depthWrite: false,
      });
      mat.dispose(); disposables.push(mesh.material);
      mesh.renderOrder = 2;
      bodyMeshes.push(mesh);
    } else if (MATCH.redGlass.test(n)) {
      redGlass = new THREE.MeshPhysicalMaterial({
        name: n, color: 0x7a0d0b, metalness: 0, roughness: 0.08, transparent: true, opacity: 0.72,
        emissive: new THREE.Color(0xff1a10), emissiveIntensity: 0.08, envMapIntensity: 1.2, depthWrite: false,
      });
      mesh.material = redGlass;
      mat.dispose(); disposables.push(redGlass);
      mesh.renderOrder = 2;
    } else if (MATCH.amberGlass.test(n)) {
      mesh.material = new THREE.MeshPhysicalMaterial({
        name: n, color: 0x8c3d05, metalness: 0, roughness: 0.08, transparent: true, opacity: 0.6, envMapIntensity: 1.2, depthWrite: false,
      });
      mat.dispose(); disposables.push(mesh.material);
      mesh.renderOrder = 2;
    } else if (MATCH.lights.test(n)) {
      // one mesh holds every lamp: split it so head- and tail-lights can be driven separately
      const m = toRoot(mesh);
      const split = splitByZ(mesh.geometry, m);
      const front = mat.clone(); front.name = `${n} (front)`;
      const rear = mat.clone(); rear.name = `${n} (rear)`;
      front.emissiveIntensity = 0.25; rear.emissiveIntensity = 0.25;
      rear.emissive = new THREE.Color(0xff2a1a);
      const fm = new THREE.Mesh(split.front, front);
      const rm = new THREE.Mesh(split.rear, rear);
      [fm, rm].forEach((x) => { x.castShadow = true; x.matrixAutoUpdate = mesh.matrixAutoUpdate; x.position.copy(mesh.position); x.quaternion.copy(mesh.quaternion); x.scale.copy(mesh.scale); });
      mesh.parent.add(fm, rm);
      mesh.parent.remove(mesh);
      mesh.geometry.dispose();
      mat.dispose();
      disposables.push(front, rear, split.front, split.rear);
      lights.front = front; lights.rear = rear;
      lamps.head = split.frontCentres; lamps.tail = split.rearCentres;
      bodyMeshes.push(fm, rm);
    } else if (MATCH.plate.test(n)) {
      plates.push(mesh);
      bodyMeshes.push(mesh);
    } else if (MATCH.interior.test(n)) {
      interior = mat;
      interior.emissiveIntensity = 0;
    } else if (!/Wheel|Calliper/i.test(n)) {
      bodyMeshes.push(mesh);
    }
  }

  /* ---- AAYUSH number plates ---- */
  root.updateMatrixWorld(true);
  const plateInfo = plates.map((p) => new THREE.Box3().setFromObject(p));
  const plateMeshes = makePlates(root, shell, box, plateInfo, disposables);

  /* ---- soft contact shadow under the car (grounds it on the deck) ---- */
  const size = box.getSize(new THREE.Vector3());
  const contact = new THREE.Mesh(
    new THREE.PlaneGeometry(size.x * 1.35, size.z * 1.12),
    new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false, opacity: 0.95, toneMapped: false }),
  );
  contact.rotation.x = -Math.PI / 2;
  contact.position.y = PLATFORM_H + 0.002;
  root.add(contact);
  disposables.push(contact.geometry, contact.material, contact.material.map);

  /* ---- headlight beams and brake-light glow ---- */
  const beams = lamps.head.length ? lamps.head : [new THREE.Vector3(0.62, 0.68, box.max.z - 0.25), new THREE.Vector3(-0.62, 0.68, box.max.z - 0.25)];
  const headSpots = beams.map((p) => {
    const s = new THREE.SpotLight(0xf3f6ff, 0, 14, THREE.MathUtils.degToRad(24), 0.6, 1.4);
    s.position.copy(p);
    s.target.position.set(p.x * 1.4, 0, p.z + 6);
    shell.add(s, s.target);
    return s;
  });
  const tails = lamps.tail.length ? lamps.tail : [new THREE.Vector3(0.6, 0.85, box.min.z + 0.1), new THREE.Vector3(-0.6, 0.85, box.min.z + 0.1)];
  const tailGlows = tails.map((p) => {
    const l = new THREE.PointLight(0xff2a1a, 0, 2.8, 1.8);
    l.position.set(p.x, p.y, p.z - 0.25);
    shell.add(l);
    return l;
  });

  // soft halos on the lamps, so lit lights read from across the room
  const haloTex = glowTexture();
  disposables.push(haloTex);
  const halo = (color, size, pos) => {
    const m = new THREE.SpriteMaterial({ map: haloTex, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, opacity: 0 });
    const s = new THREE.Sprite(m);
    s.scale.set(size, size * 0.62, 1);
    s.position.copy(pos);
    shell.add(s);
    disposables.push(m);
    return s;
  };
  // put each halo just outside the lamp's real surface (found by casting a ray at the body)
  const ray = new THREE.Raycaster();
  const surface = (p, dirZ) => {
    ray.set(new THREE.Vector3(p.x, p.y, dirZ > 0 ? box.min.z - 1 : box.max.z + 1), new THREE.Vector3(0, 0, dirZ));
    const hit = ray.intersectObject(model, true)[0];
    return hit ? hit.point.z : p.z;
  };
  root.updateMatrixWorld(true);
  const headHalos = beams.map((p) => halo(0xeaf1ff, 0.78, new THREE.Vector3(p.x, p.y, surface(p, -1) + 0.05)));
  const tailHalos = tails.map((p) => halo(0xff2a18, 0.9, new THREE.Vector3(p.x, p.y, surface(p, 1) - 0.05)));

  /* ---- exhaust tips: the Vantage's quad pipes, a pair at each rear corner (measured from the model) ---- */
  const exhaustTips = [-0.69, -0.575, 0.575, 0.69].map((x) => ({
    pos: new THREE.Vector3(x, box.min.y + 0.345, box.min.z + 0.07),
    dir: new THREE.Vector3(0, 0.08, -1).normalize(),
  }));

  /* ---- paint changes ---- */
  let paintAnim = null;
  function setPaint(key, instant = false) {
    const p = PAINTS[key];
    if (!p || !paint) return;
    const to = { color: new THREE.Color(p.color), metalness: p.metalness, roughness: p.roughness, coat: p.coatRough, env: p.env };
    if (instant) {
      paint.color.copy(to.color); paint.metalness = to.metalness; paint.roughness = to.roughness; paint.clearcoatRoughness = to.coat; paint.envMapIntensity = to.env;
      paintAnim = null; return;
    }
    paintAnim = { t: 0, from: { color: paint.color.clone(), metalness: paint.metalness, roughness: paint.roughness, coat: paint.clearcoatRoughness, env: paint.envMapIntensity }, to };
  }
  function stepPaint(dt) {
    if (!paintAnim) return false;
    paintAnim.t = Math.min(1, paintAnim.t + dt / 0.9);
    const e = 1 - (1 - paintAnim.t) ** 3;
    paint.color.lerpColors(paintAnim.from.color, paintAnim.to.color, e);
    paint.metalness = THREE.MathUtils.lerp(paintAnim.from.metalness, paintAnim.to.metalness, e);
    paint.roughness = THREE.MathUtils.lerp(paintAnim.from.roughness, paintAnim.to.roughness, e);
    paint.clearcoatRoughness = THREE.MathUtils.lerp(paintAnim.from.coat, paintAnim.to.coat, e);
    paint.envMapIntensity = THREE.MathUtils.lerp(paintAnim.from.env, paintAnim.to.env, e);
    if (paintAnim.t >= 1) paintAnim = null;
    return true;
  }

  /* ---- per-frame rig ---- */
  let spinAngle = 0;
  function pose({ wheelSpeed = 0, pitch = 0, heave = 0, roll = 0, shakeX = 0, shakeY = 0, head = 0, brake = 0, cabin = 0, facing = { front: 1, rear: 1 } }, dt) {
    headHalos.forEach((s) => { s.material.opacity = Math.min(1, head * 0.62) * facing.front; s.visible = s.material.opacity > 0.003; });
    tailHalos.forEach((s) => { s.material.opacity = Math.min(1, head * 0.1 + brake * 0.75) * facing.rear; s.visible = s.material.opacity > 0.003; });
    spinAngle += wheelSpeed * dt;
    for (const w of wheels) w.pivot.rotation.x = spinAngle;
    springs.rotation.x = pitch;
    springs.rotation.z = roll;
    springs.position.set(shakeX, axleY + heave + shakeY, 0);
    if (lights.front) lights.front.emissiveIntensity = 0.25 + head * 5.5;
    if (lights.rear) lights.rear.emissiveIntensity = 0.25 + head * 1.4 + brake * 7;
    if (redGlass) redGlass.emissiveIntensity = 0.08 + head * 0.35 + brake * 2.6;
    headSpots.forEach((s) => { s.intensity = head * 60; });
    tailGlows.forEach((l) => { l.intensity = brake * 4 + head * 0.3; });
    if (interior) interior.emissiveIntensity = cabin * 1.2;
  }

  function dispose() {
    scene.remove(root);
    root.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) [].concat(o.material).forEach((m) => { Object.values(m).forEach((v) => v && v.isTexture && v.dispose()); m.dispose(); });
    });
    disposables.forEach((d) => d.dispose && d.dispose());
  }

  setPaint('green', true);
  return {
    root, shell, model, box, wheels, bodyMeshes, exhaustTips, plateMeshes,
    get wheelRadius() { return wheels[0] ? wheels[0].radius : 0.36; },
    setPaint, stepPaint, pose, dispose,
    debug: { plateInfo, lamps, axleY },
  };
}

/* split an indexed geometry into front / rear halves by triangle centre (root space z) */
function splitByZ(geo, m) {
  const pos = geo.attributes.position;
  const idx = geo.index ? geo.index.array : Array.from({ length: pos.count }, (_, i) => i);
  const f = [], r = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const fb = [], rb = [];
  for (let i = 0; i < idx.length; i += 3) {
    a.fromBufferAttribute(pos, idx[i]).applyMatrix4(m);
    b.fromBufferAttribute(pos, idx[i + 1]).applyMatrix4(m);
    c.fromBufferAttribute(pos, idx[i + 2]).applyMatrix4(m);
    const z = (a.z + b.z + c.z) / 3, x = (a.x + b.x + c.x) / 3, y = (a.y + b.y + c.y) / 3;
    if (z > 0) { f.push(idx[i], idx[i + 1], idx[i + 2]); fb.push([x, y, z]); } else { r.push(idx[i], idx[i + 1], idx[i + 2]); rb.push([x, y, z]); }
  }
  const make = (list) => {
    const g = new THREE.BufferGeometry();
    for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]);
    g.setIndex(list);
    return g;
  };
  // left / right lamp centres for the light sources
  const centres = (pts) => [1, -1].map((side) => {
    const s = pts.filter((p) => Math.sign(p[0]) === side);
    if (!s.length) return null;
    const v = new THREE.Vector3();
    s.forEach((p) => v.add(new THREE.Vector3(...p)));
    return v.divideScalar(s.length);
  }).filter(Boolean);
  return { front: make(f), rear: make(r), frontCentres: centres(fb), rearCentres: centres(rb) };
}

function glowTexture() {
  const s = 128, c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.18, 'rgba(255,255,255,.55)');
  grd.addColorStop(0.45, 'rgba(255,255,255,.12)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, s, s);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function blobTexture() {
  const s = 256, c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(s / 2, s / 2, s * 0.06, s / 2, s / 2, s / 2);
  grd.addColorStop(0, 'rgba(0,0,0,.92)');
  grd.addColorStop(0.55, 'rgba(0,0,0,.55)');
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, s, s);
  const t = new THREE.CanvasTexture(c);
  return t;
}

/* Plates: the model has a rear plate recess; we mount a real plate mesh front and rear. */
function makePlates(root, shell, box, plateBoxes, disposables) {
  const W = 0.52, H = 0.11, D = 0.008;
  const mk = (rear) => {
    const tex = plateTexture('AAYUSH', { rear, aspect: W / H });
    const face = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.38, metalness: 0.05, envMapIntensity: 0.6 });
    const edge = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.5 });
    // box faces: +x,-x,+y,-y,+z,-z — the plate graphic goes on the outward face
    const mats = [edge, edge, edge, edge, rear ? edge : face, rear ? face : edge];
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(W, H, D), mats);
    mesh.castShadow = true;
    disposables.push(tex, face, edge, mesh.geometry);
    return mesh;
  };
  const front = mk(false);
  const rear = mk(true);
  const pb = plateBoxes[0];
  if (pb && !pb.isEmpty()) {
    const c = pb.getCenter(new THREE.Vector3());
    rear.position.set(0, c.y, pb.min.z - 0.012);
  } else {
    rear.position.set(0, box.min.y + 0.55, box.min.z + 0.04);
  }
  front.position.set(0, box.min.y + 0.3, box.max.z - 0.02);
  shell.add(front, rear);
  return { front, rear };
}
