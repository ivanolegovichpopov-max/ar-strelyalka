// Режим «Призраки»: игрок стоит на месте и поворачивается с телефоном, призраки летят к нему со всех сторон — сверху, снизу, сбоку.
// Мир — отдельная сцена three.js (weapons.world), камера мира поворачивается по датчику телефона.
// Призраки нарисованы кодом (без чужих моделей): тело-простыня с волнистым подолом, светящиеся глаза, руки, ореол.
import * as THREE from "./vendor/three/three.module.js";
import { createTracker } from "./track.js?v=2";

// три вида призраков
export const KINDS = {
  wisp:  { name: "Призрак",     body: 0xdfe9ff, glow: 0x7fc8ff, eye: 0x66d9ff, size: 1.0,  hp: 100, speed: 0.95, bite: 22, rate: 1.0 },
  blink: { name: "Мелькающий",  body: 0xbfffd6, glow: 0x4dff9a, eye: 0x33ff88, size: 0.72, hp: 60,  speed: 1.25, bite: 15, rate: 1.45 },
  brute: { name: "Тяжёлый",     body: 0x5a0d18, glow: 0xff3a3a, eye: 0xff2a1a, size: 1.5,  hp: 280, speed: 0.5,  bite: 40, rate: 0.62 },
};

export function createZombies({ weapons, video, camKey, play, onAttack, onKill, onWave, onWaveClear }){
  const world = weapons.world, cam = weapons.worldCam;
  const root = new THREE.Group(); world.add(root);
  const fwd = new THREE.Vector3(), tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();
  function load(){ return Promise.resolve(true); }

  // ---------- гироскоп ----------
  let orient = null, gyroSeen = false;
  const euler = new THREE.Euler(), qT = new THREE.Quaternion(), q1 = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5)), q0 = new THREE.Quaternion(), zee = new THREE.Vector3(0, 0, 1);
  const D = Math.PI / 180, qRoll = new THREE.Quaternion(), qNow = new THREE.Quaternion();
  const tr = video ? createTracker(video) : null, cal = tr ? tr.state : { fovH: 0, lag: 70, roll: 0, ok: false };
  const screenAngle = () => ((screen.orientation && screen.orientation.angle) ?? window.orientation ?? 0);
  addEventListener("deviceorientation", e => {
    if (e.alpha == null) return;
    orient = e; gyroSeen = true;
    euler.set(e.beta * D, e.alpha * D, -e.gamma * D, "YXZ");
    qT.setFromEuler(euler).multiply(q1).multiply(q0.setFromAxisAngle(zee, -screenAngle() * D));
    if (tr) tr.pushGyro(performance.now(), qT);
  });
  // прошлые измерения этой камеры: угол обзора и задержка видео
  const KEY = () => "zcal:" + (camKey ? camKey() : "");
  let saveT = 0, loadedKey = "";
  function loadCal(){
    if (!video || !video.videoWidth) return;
    const k = KEY(); if (k === loadedKey) return; loadedKey = k;
    try { const v = JSON.parse(localStorage.getItem(k) || "null"); if (v && v.fovH > 35 && v.fovH < 125) { cal.fovH = v.fovH; cal.lag = v.lag; cal.saved = true; } } catch (e) {}
  }
  addEventListener("orientationchange", () => { if (tr) { cal.roll = 0; } });
  // мир поворачивается вместе с телефоном с той же задержкой, с какой приходит картинка камеры
  function aim(dt){
    if (!orient || !tr) { if (!orient) cam.quaternion.identity(); return; }
    const now = performance.now();
    loadCal(); tr.frame(now);
    if (!tr.qAt(now - cal.lag, qNow)) return;
    cam.quaternion.copy(qNow).multiply(qRoll.setFromAxisAngle(zee, cal.roll));
    if (cal.ok && (saveT += dt) > 5) { saveT = 0; try { localStorage.setItem(KEY(), JSON.stringify({ fovH: cal.fovH, lag: cal.lag })); } catch (e) {} }
  }
  // сетка на полу для проверки, держится ли мир на месте
  const grid = new THREE.GridHelper(12, 24, 0x66ffcc, 0x66ffcc); grid.material.transparent = true; grid.material.opacity = 0.5; grid.visible = false; world.add(grid);
  function setDebug(v){ grid.visible = !!v; }
  function debugInfo(){
    const o = orient || {}, f = new THREE.Vector3(); cam.getWorldDirection(f);
    return { alpha: o.alpha, beta: o.beta, gamma: o.gamma, screen: screenAngle(), pitch: Math.asin(Math.max(-1, Math.min(1, f.y))) / D, yaw: Math.atan2(f.x, -f.z) / D, height, cal, shift: tr && tr.lastShift, steps, lastDir, player: player.clone(), div: tr ? tr.divergence(600) : 0 };
  }
  // высота телефона над полом: игрок наводит центр экрана на пол в двух шагах перед собой
  let height = 1.45;
  function setHeight(h){ height = Math.max(0.3, Math.min(2.0, h)); cam.position.y = height; }
  const player = new THREE.Vector3();   // где игрок стоит в мире игры (x, z), меняется от шагов
  function calibrate(dist = 1.5){
    if (!gyroSeen) { setHeight(1.45); return null; }
    cam.updateMatrixWorld(); cam.getWorldDirection(fwd);
    const down = -Math.asin(Math.max(-1, Math.min(1, fwd.y)));
    if (down < 0.12) { setHeight(1.45); return null; }   // смотрит почти прямо: высоту не понять
    setHeight(dist * Math.tan(down)); return height;
  }
  setHeight(1.45);
  async function requestGyro(){
    try { if (window.DeviceOrientationEvent && DeviceOrientationEvent.requestPermission) await DeviceOrientationEvent.requestPermission(); } catch (e) {}
  }


  // ---------- шаги ----------
  // Браузер не знает, где телефон в комнате. Поэтому считаем шаги по датчику движения (толчок вверх-вниз при каждом шаге),
  // а куда шли — вперёд или назад — понимаем по картинке камеры: при шаге вперёд она разъезжается в стороны, назад — сходится.
  const grav = new THREE.Vector3(0, 0, 0), acc = new THREE.Vector3();
  let vf = 0, armed = true, lastStep = 0, steps = 0, lastDir = "", moveLeft = new THREE.Vector3(), moveT = 0, stepOn = true;
  const STEP_UP = 1.15, STEP_DOWN = 0.35;
  addEventListener("devicemotion", e => {
    const g = e.accelerationIncludingGravity; if (!g || g.x == null) return;
    acc.set(g.x, g.y, g.z);
    if (grav.lengthSq() === 0) grav.copy(acc); else grav.lerp(acc, 0.04);
    const gl = grav.length(); if (gl < 5) return;
    const vert = acc.dot(grav) / gl - gl;              // толчок вдоль силы тяжести, без неё
    vf += (vert - vf) * 0.35;
    const now = performance.now();
    if (armed && vf > STEP_UP && now - lastStep > 280) { armed = false; step(now - lastStep < 380); lastStep = now; }
    else if (!armed && vf < STEP_DOWN) armed = true;
  });
  function step(fast){
    if (!stepOn || !running || wave === 0) return;
    steps++;
    cam.getWorldDirection(fwd); fwd.y = 0; if (fwd.lengthSq() < 1e-4) return; fwd.normalize();
    const div = tr ? tr.divergence(600) : 0;
    const back = div < -1.0; lastDir = back ? "назад" : "вперёд"; cal.div = div;
    moveLeft.addScaledVector(fwd, (back ? -1 : 1) * (fast ? 0.85 : 0.65)); moveT = 0.3;
  }
  function walk(dt){
    if (moveT <= 0) return;
    const k = Math.min(1, dt / moveT); moveT -= dt;
    const d = tmp.copy(moveLeft).multiplyScalar(k); player.add(d); moveLeft.sub(d);
    cam.position.set(player.x, height, player.z);
  }

  // ---------- внешний вид ----------
  // профиль простыни: от макушки (y = 0.42) до подола (y = -0.7), центр головы около y = 0.17
  const PROFILE = [[0, 0.42], [0.1, 0.41], [0.18, 0.37], [0.235, 0.3], [0.26, 0.2], [0.255, 0.08], [0.24, -0.02], [0.25, -0.12],
    [0.28, -0.24], [0.31, -0.36], [0.34, -0.48], [0.37, -0.58], [0.4, -0.66], [0.41, -0.7]].map(([r, y]) => new THREE.Vector2(r, y));
  const bodyGeo = new THREE.LatheGeometry(PROFILE, 40); bodyGeo.computeVertexNormals();
  const glowTex = (() => { const c = document.createElement("canvas"); c.width = c.height = 128; const g = c.getContext("2d");
    const rg = g.createRadialGradient(64, 64, 0, 64, 64, 64); rg.addColorStop(0, "rgba(255,255,255,.55)"); rg.addColorStop(0.35, "rgba(255,255,255,.18)"); rg.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = rg; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })();
  const eyeGeo = new THREE.SphereGeometry(1, 16, 12), armGeo = new THREE.CylinderGeometry(0.035, 0.065, 0.36, 10).translate(0, -0.18, 0);
  const darkMat = new THREE.MeshBasicMaterial({ color: 0x05060a, transparent: true });

  // полупрозрачное тело: по краям светится, в середине просвечивает, подол растворяется
  function ghostMat(K){
    return new THREE.ShaderMaterial({
      uniforms: { core: { value: new THREE.Color(K.body) }, rim: { value: new THREE.Color(K.glow).lerp(new THREE.Color(0xffffff), 0.35) }, opacity: { value: 1 }, flash: { value: 0 }, time: { value: 0 } },
      vertexShader: `varying vec3 vN; varying vec3 vV; varying float vY;
        void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = -mv.xyz; vY = position.y; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform vec3 core; uniform vec3 rim; uniform float opacity; uniform float flash; uniform float time; varying vec3 vN; varying vec3 vV; varying float vY;
        void main(){
          float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 1.7);
          vec3 c = mix(core, rim, f) + flash * vec3(1.0, 0.9, 0.8);
          float hem = smoothstep(-0.72, -0.38, vY);
          float fl = 0.92 + 0.08 * sin(time * 9.0 + vY * 14.0);
          gl_FragColor = vec4(c, opacity * (0.42 + 0.58 * f) * hem * fl);
        }`,
      transparent: true, depthWrite: false, side: THREE.DoubleSide });
  }
  function makeGhost(kind){
    const K = KINDS[kind], g = new THREE.Group(), inner = new THREE.Group(); g.add(inner);
    const geo = bodyGeo.clone(), base = geo.attributes.position.array.slice();
    const mat = ghostMat(K);
    const body = new THREE.Mesh(geo, mat); inner.add(body);
    // глаза: тёмные впадины и светящиеся зрачки, рот
    const eMat = new THREE.MeshBasicMaterial({ color: K.eye, transparent: true }), eyes = [];
    for (const sx of [-1, 1]) {
      const sock = new THREE.Mesh(eyeGeo, darkMat.clone()); sock.scale.set(0.06, 0.085, 0.03); sock.position.set(sx * 0.085, 0.2, 0.235); if (kind === "brute") sock.rotation.z = sx * 0.45; inner.add(sock);
      const pup = new THREE.Mesh(eyeGeo, eMat); pup.scale.set(0.02, 0.024, 0.012); pup.position.set(sx * 0.085, 0.195, 0.262); inner.add(pup); eyes.push(sock, pup);
    }
    const mouth = new THREE.Mesh(eyeGeo, darkMat.clone()); mouth.scale.set(0.045, 0.07, 0.03); mouth.position.set(0, 0.075, 0.245); inner.add(mouth);
    // руки тянутся вперёд
    const arms = [-1, 1].map(sx => { const a = new THREE.Mesh(armGeo, mat); a.position.set(sx * 0.24, 0.0, 0.04); a.rotation.set(-1.25, 0, sx * 0.25); inner.add(a); return a; });
    // ореол
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: K.glow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.8 }));
    halo.scale.set(1.9, 2.1, 1); halo.position.y = -0.1; g.add(halo);
    g.scale.setScalar(K.size);
    return { g, inner, body, geo, base, mat, eyes, mouth, arms, halo, mats: [mat, eMat, halo.material, mouth.material, ...eyes.filter((_, i) => i % 2 === 0).map(e => e.material)] };
  }
  function setOpacity(G, k){
    G.mat.uniforms.opacity.value = k; G.halo.material.opacity = 0.8 * k; G.mouth.material.opacity = k;
    for (const e of G.eyes) e.material.opacity = k;
  }
  // подол колышется
  function wiggle(G, t, amp){
    const a = G.geo.attributes.position.array, b = G.base;
    for (let i = 0; i < a.length; i += 3) {
      const y = b[i + 1]; if (y > -0.05) continue;
      const k = (-0.05 - y) / 0.65, ang = Math.atan2(b[i + 2], b[i]);
      const w = Math.sin(ang * 6 + t * 5 + G.seed) * 0.05 * k * amp + Math.sin(ang * 3 - t * 3) * 0.03 * k * amp;
      a[i] = b[i] * (1 + w * 2); a[i + 2] = b[i + 2] * (1 + w * 2); a[i + 1] = y + Math.sin(ang * 5 + t * 4 + G.seed) * 0.04 * k * amp;
    }
    G.geo.attributes.position.needsUpdate = true;
  }

  // ---------- призраки ----------
  let list = [], wave = 0, toSpawn = 0, spawnT = 0, pause = 0, kills = 0, running = false, t = 0, gates = [], yaw0 = 0;
  const eye = () => tmp2.set(player.x, height, player.z);
  function pickKind(){
    if (wave >= 3 && Math.random() < Math.min(0.25, 0.08 + 0.03 * wave)) return "brute";
    if (wave >= 2 && Math.random() < 0.35) return "blink";
    return "wisp";
  }
  function spawn(force){
    const kind = force || pickKind(), K = KINDS[kind], G = makeGhost(kind);
    // откуда: первая волна — спереди, дальше — со всех сторон; по высоте — от пола до потолка и выше
    const spread = wave <= 1 || !gyroSeen ? 0.9 : Math.PI;
    const yaw = yaw0 + (Math.random() * 2 - 1) * spread, el = (-0.45 + Math.random() * 1.4) * (wave <= 1 ? 0.6 : 1), r = 6.5 + Math.random() * 2.5;
    G.g.position.set(player.x + Math.sin(yaw) * Math.cos(el) * r, height + Math.sin(el) * r, player.z - Math.cos(yaw) * Math.cos(el) * r);
    G.g.position.y = Math.max(-0.6, G.g.position.y);
    root.add(G.g);
    Object.assign(G, { kind, K, hp: K.hp, state: "appear", life: 0, seed: Math.random() * 10, hold: 0, nextHit: 0,
      stopAt: (1.2 + Math.random() * 0.4) * Math.max(1, K.size * 0.85), nextSound: 1 + Math.random() * 4, blinkT: 1.6 + Math.random(), vis: 0, dieT: 0, weave: Math.random() * 6 });
    setOpacity(G, 0);
    list.push(G);
    play("z_groan" + (1 + (Math.random() * 4 | 0)), 0.5, 0, K.rate * 0.8);
  }
  function kill(G){
    G.state = "dead"; G.dieT = 0;
    play(Math.random() < 0.5 ? "z_death1" : "z_death2", 0.9, 0, G.K.rate * 1.3);
    kills++; onKill && onKill(kills);
  }
  function startWave(n){
    wave = n; toSpawn = 5 + 3 * n; spawnT = 0.5; pause = 0;
    onWave && onWave(n);
  }

  function update(dt){
    aim(dt); walk(dt);
    if (!running || wave === 0) return;
    t += dt;
    if (pause > 0) { pause -= dt; if (pause <= 0) startWave(wave + 1); }
    const aliveN = list.filter(z => z.state !== "dead").length;
    if (toSpawn > 0 && pause <= 0) {
      spawnT -= dt;
      if (spawnT <= 0 && aliveN < Math.min(10, 3 + wave)) { spawn(); toSpawn--; spawnT = Math.max(0.7, 2.6 - 0.2 * wave) * (0.7 + Math.random() * 0.6); }
    } else if (toSpawn === 0 && aliveN === 0 && pause <= 0) { pause = 4; onWaveClear && onWaveClear(wave); }

    const E = eye().clone();
    for (const G of list) {
      G.life += dt;
      const p = G.g.position;
      if (G.state === "dead") {   // рассеивается: раздувается, бледнеет и уходит вверх
        G.dieT += dt; const k = Math.min(1, G.dieT / 0.7);
        G.inner.scale.setScalar(1 + k * 0.7); setOpacity(G, 1 - k); p.y += dt * 0.9; G.inner.rotation.y += dt * 4;
        continue;
      }
      wiggle(G, t, G.state === "attack" ? 1.6 : 1); G.mat.uniforms.time.value = t + G.seed;
      G.g.lookAt(E);
      const v = tmp.subVectors(E, p), d = v.length(); v.normalize();
      // покачивание
      G.inner.position.y = Math.sin(t * 2.2 + G.seed) * 0.06;
      G.inner.rotation.z = Math.sin(t * 1.3 + G.seed) * 0.08;
      if (G.state === "appear") {   // проявляется из воздуха
        G.vis = Math.min(1, G.life / 0.8); setOpacity(G, G.vis); G.inner.scale.setScalar(0.6 + 0.4 * G.vis);
        if (G.vis >= 1) G.state = "fly";
        continue;
      }
      // мелькающий: пропадает и появляется ближе, сбоку
      if (G.kind === "blink" && G.state === "fly") {
        G.blinkT -= dt;
        if (G.blinkT <= 0 && d > G.stopAt + 1.2) { G.state = "blinkOut"; G.blinkK = 0; play("z_groan" + (1 + (Math.random() * 4 | 0)), 0.35, 0, 1.8); }
      }
      if (G.state === "blinkOut" || G.state === "blinkIn") {
        G.blinkK += dt / 0.22;
        if (G.state === "blinkOut") {
          setOpacity(G, Math.max(0, 1 - G.blinkK)); G.inner.scale.set(1 - 0.5 * Math.min(1, G.blinkK), 1 + 0.6 * Math.min(1, G.blinkK), 1);
          if (G.blinkK >= 1) {   // перенос: на 1,5–2 м ближе и в сторону
            const off = tmp.subVectors(p, E), r = Math.max(G.stopAt + 0.6, off.length() - 1.5 - Math.random() * 0.6);
            off.normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), (Math.random() < 0.5 ? -1 : 1) * (0.4 + Math.random() * 0.5));
            off.y += (Math.random() - 0.5) * 0.5; off.normalize();
            p.copy(E).addScaledVector(off, r); p.y = Math.max(-0.6, p.y);
            G.state = "blinkIn"; G.blinkK = 0;
          }
        } else {
          setOpacity(G, Math.min(1, G.blinkK)); G.inner.scale.set(0.5 + 0.5 * Math.min(1, G.blinkK), 1.6 - 0.6 * Math.min(1, G.blinkK), 1);
          if (G.blinkK >= 1) { G.state = "fly"; G.inner.scale.setScalar(1); G.blinkT = 1.4 + Math.random() * 1.2; }
        }
        continue;
      }
      if (G.hold > 0) { G.hold -= dt; p.addScaledVector(v, -dt * 1.2); continue; }
      // не налезают друг на друга
      for (const O of list) if (O !== G && O.state !== "dead") {
        const dd = p.distanceTo(O.g.position), lim = 0.45 * (G.K.size + O.K.size);
        if (dd > 0.001 && dd < lim) p.addScaledVector(tmp2.subVectors(p, O.g.position), (lim - dd) * 2.5 * dt / dd);
      }
      if (d > G.stopAt + 0.1) {
        if (G.state !== "fly") { G.state = "fly"; }
        // летят не по прямой, а виляя
        const side = tmp2.crossVectors(v, new THREE.Vector3(0, 1, 0)).normalize();
        p.addScaledVector(v, Math.min(d - G.stopAt, G.K.speed * dt));
        p.addScaledVector(side, Math.sin(t * 1.4 + G.weave) * 0.5 * dt * Math.min(1, (d - G.stopAt) / 2));
        G.arms.forEach((a, i) => a.rotation.x = -1.25 + Math.sin(t * 3 + i) * 0.15);
        G.mouth.scale.y = 0.07;
      } else {
        if (G.state !== "attack") { G.state = "attack"; G.nextHit = 0.5; }
        G.nextHit -= dt;
        const lunge = Math.max(0, Math.sin((1 - G.nextHit / 1.4) * Math.PI));
        G.arms.forEach((a, i) => a.rotation.x = -1.4 - lunge * 0.4 + Math.sin(t * 8 + i) * 0.1);
        G.mouth.scale.y = 0.07 + lunge * 0.05;
        if (G.nextHit <= 0) { G.nextHit = 1.4; play(Math.random() < 0.5 ? "z_attack1" : "z_attack2", 1, 0, G.K.rate); onAttack && onAttack(G.K.bite, G.kind === "brute"); }
      }
      G.nextSound -= dt;
      if (G.nextSound <= 0) { G.nextSound = 3 + Math.random() * 5; play("z_groan" + (1 + (Math.random() * 4 | 0)), Math.min(0.8, 2 / Math.max(1, d)), 0, G.K.rate * (0.75 + Math.random() * 0.2)); }
    }
    list = list.filter(G => { if (G.state === "dead" && G.dieT > 0.8) { root.remove(G.g); G.geo.dispose(); return false; } return true; });
  }

  // выстрел: луч из камеры мира через точку экрана; голова и тело — шары
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), C = new THREE.Vector3();
  function sphereHit(o, dir, c, r){
    const oc = tmp.subVectors(c, o), along = oc.dot(dir); if (along < 0) return null;
    const d2 = oc.lengthSq() - along * along; return d2 <= r * r ? along : null;
  }
  function shoot(sx, sy){
    ndc.set(sx / innerWidth * 2 - 1, -(sy / innerHeight * 2 - 1));
    cam.updateMatrixWorld(); ray.setFromCamera(ndc, cam);
    const o = ray.ray.origin, dir = ray.ray.direction;
    let best = null;
    for (const G of list) {
      if (G.state === "dead" || G.state === "appear" && G.vis < 0.5 || (G.state === "blinkOut" && G.blinkK > 0.5) || (G.state === "blinkIn" && G.blinkK < 0.5)) continue;
      G.g.updateMatrixWorld(true); const s = G.K.size;
      const h = sphereHit(o, dir, G.inner.localToWorld(C.set(0, 0.19, 0.02)), 0.2 * s);
      if (h != null && (!best || h < best.along)) { best = { Z: G, part: "head", along: h }; continue; }
      const b = sphereHit(o, dir, G.inner.localToWorld(C.set(0, -0.28, 0)), 0.36 * s);
      if (b != null && (!best || b < best.along)) best = { Z: G, part: "body", along: b };
    }
    return best;
  }
  function damage(hit, dmg){
    const G = hit.Z; if (G.state === "dead") return false;
    G.hp -= dmg; if (G.kind !== "brute") G.hold = Math.max(G.hold, 0.15);
    G.mat.uniforms.flash.value = 0.6; setTimeout(() => { G.mat.uniforms.flash.value = 0; }, 90);
    if (G.hp <= 0) { kill(G); return true; }
    return false;
  }

  // стрелки у краёв экрана: где призраки, которых не видно
  function drawArrows(ctx){
    if (!running) return;
    const w = innerWidth, h = innerHeight, cx = w / 2, cy = h / 2;
    cam.updateMatrixWorld();
    for (const G of list) {
      if (G.state === "dead") continue;
      const p = tmp.copy(G.g.position).applyMatrix4(cam.matrixWorldInverse);
      const d = G.g.position.distanceTo(eye());
      if (p.z < 0) { const s = C.copy(p).applyMatrix4(cam.projectionMatrix); if (Math.abs(s.x) < 0.92 && Math.abs(s.y) < 0.92) continue; }
      let ang = Math.atan2(-p.y, p.x); if (Math.hypot(p.x, p.y) < 0.05) ang = Math.PI / 2;
      const rx = cx - 34, ry = cy - 34, x = cx + Math.cos(ang) * rx, y = cy + Math.sin(ang) * ry;
      const a = Math.max(0.35, Math.min(1, 3 / d)), col = G.kind === "brute" ? "226,56,43" : G.kind === "blink" ? "70,230,130" : "120,200,255";
      ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
      ctx.fillStyle = `rgba(${col},${a})`; ctx.strokeStyle = `rgba(0,0,0,${a * 0.6})`; ctx.lineWidth = 2;
      const s = 10 + 10 * Math.min(1, 4 / d);
      ctx.beginPath(); ctx.moveTo(s, 0); ctx.lineTo(-s * 0.6, -s * 0.75); ctx.lineTo(-s * 0.25, 0); ctx.lineTo(-s * 0.6, s * 0.75); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
  }

  function clear(){ for (const G of list) { root.remove(G.g); G.geo.dispose(); } list = []; }
  function start(){
    clear(); kills = 0; t = 0; running = true;
    player.set(0, 0, 0); moveLeft.set(0, 0, 0); moveT = 0; steps = 0; cam.position.set(0, height, 0);
    cam.updateMatrixWorld(); cam.getWorldDirection(fwd); yaw0 = Math.atan2(fwd.x, -fwd.z);
    startWave(1);
  }
  function stop(){ running = false; wave = 0; toSpawn = 0; pause = 0; clear(); }

  return { load, requestGyro, calibrate, setDebug, debugInfo, cal, get hfov(){ return cal.fovH || 0; }, setHeight, get height(){ return height; }, update, shoot, damage, drawArrows, start, stop, clear,
    get list(){ return list; }, get gates(){ return gates; }, get wave(){ return wave; }, get kills(){ return kills; }, get gyro(){ return gyroSeen; }, set running(v){ running = v; }, get running(){ return running; }, spawn, step, get player(){ return player; } };
}
