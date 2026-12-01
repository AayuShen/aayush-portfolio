/* Driving effects: exhaust (smoke + heat haze) and airflow streaks that follow
   the real bodywork of the loaded model. */
import * as THREE from 'three';

/* =====================================================================
   EXHAUST — CPU-simulated soft particles, drawn as one Points object
   ===================================================================== */
export function createExhaust(tips, parent) {
  const N = 320;
  const pos = new Float32Array(N * 3);
  const age = new Float32Array(N).fill(1);
  const size = new Float32Array(N);
  const kind = new Float32Array(N);          // 0 = smoke, 1 = heat haze
  const vel = new Float32Array(N * 3);
  const life = new Float32Array(N).fill(1);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aAge', new THREE.BufferAttribute(age, 1).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aKind', new THREE.BufferAttribute(kind, 1).setUsage(THREE.DynamicDrawUsage));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.5, -3), 6);

  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uScale: { value: 400 }, uOpacity: { value: 1 } },
    vertexShader: /* glsl */`
      attribute float aAge; attribute float aSize; attribute float aKind;
      uniform float uScale;
      varying float vAge; varying float vKind;
      void main() {
        vAge = aAge; vKind = aKind;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float grow = mix(0.35, 1.0, sqrt(aAge));
        gl_PointSize = aAge >= 1.0 ? 0.0 : aSize * grow * uScale / -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      uniform float uOpacity;
      varying float vAge; varying float vKind;
      void main() {
        vec2 p = gl_PointCoord * 2.0 - 1.0;
        float r = dot(p, p);
        if (r > 1.0) discard;
        float soft = pow(1.0 - r, 1.6);
        float fadeIn = smoothstep(0.0, 0.08, vAge);
        float fadeOut = pow(1.0 - vAge, 1.5);
        vec3 smoke = mix(vec3(0.72, 0.73, 0.76), vec3(0.42, 0.43, 0.46), vAge);
        vec3 haze = vec3(0.95, 0.9, 0.86);
        float a = soft * fadeIn * fadeOut * mix(0.2, 0.07, vKind) * uOpacity;
        gl_FragColor = vec4(mix(smoke, haze, vKind), a);
      }`,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 5;
  parent.add(points);

  let cursor = 0, carry = 0;
  function emit(tip, strength) {
    const i = cursor; cursor = (cursor + 1) % N;
    const j = i * 3;
    const haze = Math.random() < 0.35;
    pos[j] = tip.pos.x + (Math.random() - 0.5) * 0.03;
    pos[j + 1] = tip.pos.y + (Math.random() - 0.5) * 0.03;
    pos[j + 2] = tip.pos.z;
    const sp = 0.8 + strength * 3.2 + Math.random() * 0.6;
    vel[j] = tip.dir.x * sp + (Math.random() - 0.5) * 0.25;
    vel[j + 1] = tip.dir.y * sp + 0.12 + Math.random() * 0.15;
    vel[j + 2] = tip.dir.z * sp;
    age[i] = 0;
    life[i] = (haze ? 0.7 : 1.1) + Math.random() * 0.8;
    size[i] = (haze ? 0.6 : 0.36) + Math.random() * 0.25 + strength * 0.35;
    kind[i] = haze ? 1 : 0;
  }

  let active = false;
  function update(dt, level /* 0 idle .. 1 full throttle; <0 = engine off */) {
    if (level >= 0) {
      const rate = 6 + level * 85;              // particles / second across all tips
      carry += rate * dt;
      while (carry >= 1) { carry -= 1; emit(tips[(Math.random() * tips.length) | 0], level); }
    }
    let alive = false;
    for (let i = 0; i < N; i++) {
      if (age[i] >= 1) continue;
      age[i] = Math.min(1, age[i] + dt / life[i]);
      const j = i * 3;
      vel[j] *= 1 - 1.6 * dt; vel[j + 2] *= 1 - 1.6 * dt;   // air drag
      vel[j + 1] += 0.25 * dt;                                // hot gas rises
      vel[j] += (Math.random() - 0.5) * 0.9 * dt;             // turbulence
      pos[j] += vel[j] * dt; pos[j + 1] += vel[j + 1] * dt; pos[j + 2] += vel[j + 2] * dt;
      alive = true;
    }
    active = alive;
    geo.attributes.position.needsUpdate = true;
    geo.attributes.aAge.needsUpdate = true;
    geo.attributes.aSize.needsUpdate = true;
    geo.attributes.aKind.needsUpdate = true;
    return alive;
  }
  function puff(n = 26) { for (let k = 0; k < n; k++) emit(tips[k % tips.length], 0.35); }
  function setViewport(h, fov) { mat.uniforms.uScale.value = h / (2 * Math.tan(THREE.MathUtils.degToRad(fov) / 2)); }

  return { update, puff, setViewport, get active() { return active; }, dispose() { geo.dispose(); mat.dispose(); parent.remove(points); } };
}

/* =====================================================================
   AIRFLOW — thin glowing ribbons laid over the real body surface.
   The profile comes from the model's own vertices (a height map over the
   roof/bonnet and a width map along the flanks), so the lines hug the car.
   ===================================================================== */
export function createAirflow(bodyMeshes, root, box) {
  const ZB = 90, XB = 28;
  const size = box.getSize(new THREE.Vector3());
  const zmin = box.min.z, zmax = box.max.z, xmin = box.min.x, xmax = box.max.x;
  const top = Array.from({ length: XB }, () => new Float32Array(ZB).fill(-Infinity));
  const sideBands = [0.42, 0.62].map((f) => ({ y: box.min.y + size.y * f, l: new Float32Array(ZB).fill(-Infinity), r: new Float32Array(ZB).fill(-Infinity) }));

  const v = new THREE.Vector3();
  const toRoot = new THREE.Matrix4();
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  for (const m of bodyMeshes) {
    const p = m.geometry.attributes.position;
    if (!p) continue;
    toRoot.multiplyMatrices(inv, m.matrixWorld);
    const step = Math.max(1, Math.floor(p.count / 40000));   // plenty of samples, bounded cost
    for (let i = 0; i < p.count; i += step) {
      v.fromBufferAttribute(p, i).applyMatrix4(toRoot);
      const zb = Math.floor(((v.z - zmin) / (zmax - zmin)) * (ZB - 1));
      const xb = Math.floor(((v.x - xmin) / (xmax - xmin)) * (XB - 1));
      if (zb < 0 || zb >= ZB || xb < 0 || xb >= XB) continue;
      if (v.y > top[xb][zb]) top[xb][zb] = v.y;
      for (const s of sideBands) {
        if (Math.abs(v.y - s.y) < size.y * 0.06) {
          if (v.x > s.r[zb]) s.r[zb] = v.x;
          if (-v.x > s.l[zb]) s.l[zb] = -v.x;
        }
      }
    }
  }

  const fill = (arr, fallback) => {
    // fill holes, then smooth
    let last = fallback;
    for (let i = 0; i < arr.length; i++) { if (arr[i] === -Infinity) arr[i] = last; else last = arr[i]; }
    const out = new Float32Array(arr.length);
    for (let i = 0; i < arr.length; i++) {
      let s = 0, n = 0;
      for (let k = -3; k <= 3; k++) { const q = arr[Math.min(arr.length - 1, Math.max(0, i + k))]; s += q; n++; }
      out[i] = s / n;
    }
    return out;
  };

  const zAt = (i) => zmin + (i / (ZB - 1)) * (zmax - zmin);
  const lead = size.z * 0.22, trail = size.z * 0.45, off = 0.045;
  const curves = [];

  // over the bonnet, roof and boot
  for (const f of [-0.62, -0.34, -0.08, 0.18, 0.44]) {
    const x = (xmin + xmax) / 2 + f * size.x * 0.5;
    const xb = Math.round(((x - xmin) / (xmax - xmin)) * (XB - 1));
    // highest point across this column and its neighbours, so small gaps don't dent the line
    const col = new Float32Array(ZB).fill(-Infinity);
    for (let k = -1; k <= 1; k++) {
      const c = top[Math.min(XB - 1, Math.max(0, xb + k))];
      for (let i = 0; i < ZB; i++) col[i] = Math.max(col[i], c[i]);
    }
    const ys = fill(col, box.min.y + size.y * 0.5);
    const pts = [];
    pts.push(new THREE.Vector3(x * 0.9, ys[ZB - 1] - 0.08, zmax + lead));
    for (let i = ZB - 1; i >= 0; i -= 3) pts.push(new THREE.Vector3(x, ys[i] + off, zAt(i)));
    pts.push(new THREE.Vector3(x * 1.05, ys[0] + off * 0.6 - 0.04, zmin - trail * 0.5));
    pts.push(new THREE.Vector3(x * 1.1, ys[0] - 0.1, zmin - trail));
    curves.push(pts);
  }
  // along both flanks
  for (const s of sideBands) {
    for (const side of [1, -1]) {
      const xs = fill(Float32Array.from(side > 0 ? s.r : s.l), size.x * 0.45);
      const pts = [];
      pts.push(new THREE.Vector3(side * (xs[ZB - 1] - 0.05), s.y, zmax + lead));
      for (let i = ZB - 1; i >= 0; i -= 3) pts.push(new THREE.Vector3(side * (xs[i] + off), s.y, zAt(i)));
      pts.push(new THREE.Vector3(side * (xs[0] + off * 0.5), s.y + 0.02, zmin - trail * 0.6));
      pts.push(new THREE.Vector3(side * (xs[0] - 0.05), s.y + 0.05, zmin - trail));
      curves.push(pts);
    }
  }

  const uniforms = { uTime: { value: 0 }, uLevel: { value: 0 } };
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms,
    vertexShader: /* glsl */`
      varying float vU;
      void main() { vU = uv.x; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`
      uniform float uTime; uniform float uLevel; uniform float uSeed; uniform float uSpeed;
      varying float vU;
      float streak(float u, float head, float len) {
        float d = fract(head - u);                 // distance behind the head, wrapping
        return d < len ? pow(1.0 - d / len, 2.2) : 0.0;
      }
      void main() {
        float t = uTime * uSpeed;
        float a = streak(vU, t + uSeed, 0.28) + 0.6 * streak(vU, t * 1.13 + uSeed + 0.47, 0.18);
        a *= smoothstep(0.0, 0.12, vU) * smoothstep(1.0, 0.8, vU);
        gl_FragColor = vec4(vec3(0.86, 0.9, 1.0), a * 0.55 * uLevel);
      }`,
  });

  const group = new THREE.Group();
  group.renderOrder = 6;
  const materials = [];
  curves.forEach((pts, i) => {
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    const tube = new THREE.TubeGeometry(curve, 140, 0.0055, 5, false);
    const m = mat.clone();
    m.uniforms = { uTime: uniforms.uTime, uLevel: uniforms.uLevel, uSeed: { value: (i * 0.37) % 1 }, uSpeed: { value: 0.55 + (i % 3) * 0.08 } };
    materials.push(m);
    const mesh = new THREE.Mesh(tube, m);
    mesh.frustumCulled = false;
    group.add(mesh);
  });
  group.visible = false;
  root.add(group);

  let shown = 0;
  function update(dt, level) {
    shown += (level - shown) * Math.min(1, dt * (level > shown ? 3 : 2.2));
    uniforms.uLevel.value = shown;
    uniforms.uTime.value += dt * (0.6 + level * 2.2);
    group.visible = shown > 0.004;
    return group.visible;
  }
  return {
    update,
    dispose() { group.children.forEach((c) => c.geometry.dispose()); materials.forEach((m) => m.dispose()); mat.dispose(); root.remove(group); },
  };
}
