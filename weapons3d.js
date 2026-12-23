// 3D-оружие на three.js: готовые модели (лицензии в sounds/CREDITS.txt).
// Модель ставится так, что её линия прицела лежит на оси корня (+Z): при прицеливании корень встаёт у глаза,
// и точка коллиматора или прорезь целика оказываются ровно в центре экрана, куда летит пуля.
import * as THREE from "./vendor/three/three.module.js";
import { RoomEnvironment } from "./vendor/three/RoomEnvironment.js";
import { GLTFLoader } from "./vendor/three/GLTFLoader.js";
import { MeshoptDecoder } from "./vendor/three/meshopt_decoder.module.js";
import { createHands } from "./hands.js?v=1";

// Координаты — в системе файла модели. fwd — куда смотрит ствол в файле; s — масштаб до метров.
// dot — место коллиматора (низ крепления) или свой прицел модели (sight — точка на линии прицела);
// R/F — целик и мушка для открытого прицела; muzzle — дульный срез; port — окно выброса гильз.
const DOT = { url: "./models/reddot.glb", line: 0.0364, glass: -0.0392 };   // коллиматор: высота линии над низом крепления и место точки
const MODELS = {
  ak74:    { url: "./models/ak74.glb",   fwd: "-z", s: 1, dot: [0, 0.0522, -0.0135], muzzle: [0, 0, -0.5925], port: [0.03, 0.03, -0.09] },
  m4:      { url: "./models/m4a1.glb",   fwd: "-z", s: 1, dot: [0, 0.0355, -0.0368], muzzle: [0, 0, -0.3704], port: [0.03, 0.01, -0.04] },
  ump:     { url: "./models/ump45.glb",  fwd: "+x", s: 0.62, dot: [0.07, 0.237, 0], riser: true, muzzle: [0.566, 0.14, 0], port: [0.2, 0.17, 0.05],
             hands: { grip: [-0.055, -0.02, 0], support: [0.38, -0.01, 0], mag: [0.24, -0.12, 0], lf: [0, -0.25, 1], ll: [0, -1, -0.2] },
             mag: /^MagazineGeometry$/, handle: /^ChargingHandleGeometry$/ },
  p90:     { url: "./models/p90.glb",    fwd: "-z", s: 1, sight: [0, 0.11982, -0.2033], ownDot: true, muzzle: [0, 0, -0.25], port: [0, -0.04, 0.12] },
  sniper:  { url: "./models/l115a3.glb", fwd: "-z", s: 1, sight: [-0.0017, 0.0488, 0.15], muzzle: [0, 0, -0.509], port: [0.03, 0.01, 0.1] },
  shotgun: { url: "./models/spas12.glb", fwd: "-z", s: 1, dot: [0, 0.0142, -0.0338], muzzle: [0, 0, -0.625], port: [0.03, -0.01, -0.02] },
  lmg:     { url: "./models/m249.glb",   fwd: "-z", s: 1, dot: [0, 0.0579, 0.0385], muzzle: [0, 0, -0.64], port: [0.04, 0.02, -0.05] },
  pistol:  { url: "./models/deagle.glb", fwd: "+z", s: 0.01, hands: { grip: [0, 16.5, -10.8], support: [2.4, 15.2, -9.2], mag: [0, 11.5, -10.2], lf: [-0.3, -0.3, 1], ll: [0, -1, -0.3], back: 0.25 }, R: [0, 26.22, -11.7], F: [0, 26.238, 9.74], muzzle: [0, 24.14, 10.84], port: [-1.2, 23.0, -5.5],
             mag: /^(Magazine_low|MagazineBase_low|BaseInside_low)$/, handle: /^(Slide_low|FrontSight_low|Safety_low|BoltMain_low)$/, ht: 0.022, pt: 0.022 },
};

// положение «от бедра» в пространстве камеры (метры), расстояние от глаза до прицела, увеличение в прицеле
const CFG = {
  // от бедра оружие стоит справа снизу и смотрит прямо вперёд, параллельно взгляду: ствол уходит в центр экрана, куда летят пули
  ak74:    { x: 0.14,  y: -0.07,  z: -0.33, roll: -0.05, d: 25, eye: 0.2,  zoom: 1.35 },
  m4:      { x: 0.14,  y: -0.068, z: -0.32, roll: -0.05, d: 25, eye: 0.2,  zoom: 1.35 },
  ump:     { x: 0.135, y: -0.068, z: -0.3,  roll: -0.05, d: 25, eye: 0.2,  zoom: 1.35 },
  p90:     { x: 0.13,  y: -0.07,  z: -0.29, roll: -0.05, d: 25, eye: 0.16, zoom: 1.35 },
  sniper:  { x: 0.14,  y: -0.068, z: -0.34, roll: -0.05, d: 25, eye: 0.06, zoom: 3.5, scope: true },
  shotgun: { x: 0.14,  y: -0.068, z: -0.33, roll: -0.05, d: 25, eye: 0.2,  zoom: 1.25 },
  lmg:     { x: 0.145, y: -0.074, z: -0.34, roll: -0.04, d: 25, eye: 0.2,  zoom: 1.25 },
  pistol:  { x: 0.085, y: -0.05,  z: -0.23, roll: -0.08, d: 25, eye: 0.2,  zoom: 1.2 },
};
const FOV = 42, VM_FOV = 62;   // VM_FOV — угол обзора для оружия и рук: шире, чтобы руки помещались на экране
export { CFG as GUN_CFG };

export function createWeapons(canvas){
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "high-performance" });
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.autoClear = false;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.9;

  const camera = new THREE.PerspectiveCamera(VM_FOV, 1, 0.01, 60);
  scene.add(camera);
  scene.add(new THREE.HemisphereLight(0xe8eef5, 0x1a1c20, 0.8));
  const key = new THREE.DirectionalLight(0xfff3e0, 2.0); key.position.set(-1, 2, 1.2); scene.add(key);
  const rim = new THREE.DirectionalLight(0xbcd2ff, 1.4); rim.position.set(2, 0.8, -2); scene.add(rim);
  const fill = new THREE.DirectionalLight(0xffe0b8, 0.5); fill.position.set(0.5, -1, 1); scene.add(fill);

  // мир зомби-режима: своя сцена и камера, которая поворачивается вместе с телефоном
  const world = new THREE.Scene(); world.environment = envTex; world.environmentIntensity = 0.7;
  world.add(new THREE.HemisphereLight(0xdfe6f0, 0x2a2420, 1.1));
  const sun = new THREE.DirectionalLight(0xfff0dd, 1.6); sun.position.set(2, 6, 3); world.add(sun);
  const worldCam = new THREE.PerspectiveCamera(FOV, 1, 0.05, 200); worldCam.position.set(0, 1.6, 0); world.add(worldCam);
  let worldOn = false, worldFov = FOV;

  const brass = new THREE.MeshStandardMaterial({ color: 0xc8963a, metalness: 1, roughness: 0.28 });
  const alongZ = g => { g.rotateX(Math.PI/2); return g; };

  // иерархия: корень (стоит у прицела/бедра и смотрит в точку прицела) -> отдача -> модель
  const root = new THREE.Group(); camera.add(root);
  const kickG = new THREE.Group(); root.add(kickG);
  const holder = new THREE.Group(); kickG.add(holder);
  const guns = {};
  const hands = createHands(kickG);
  let cur = "ak74", next = null;
  const setInitial = k => { if (guns[cur]) guns[cur].group.visible = false; cur = k; next = null; if (guns[cur]) guns[cur].group.visible = true; attachFlash(); };

  // вспышка
  const flashTex = flashTexture(), starTex = starTexture();
  const fA = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  const fB = new THREE.Sprite(new THREE.SpriteMaterial({ map: starTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, color: 0xffc070 }));
  const shotLight = new THREE.PointLight(0xffa040, 0, 0.8, 2);
  function attachFlash(){ const g = guns[cur]; if (!g) return; const mz = g.muzzle; mz.add(fA); mz.add(fB); mz.add(shotLight); fB.position.z = 0.04; shotLight.position.z = 0.02; }
  fA.visible = fB.visible = false;

  // гильзы
  const caseGeo = alongZ(new THREE.CylinderGeometry(0.0045, 0.0045, 0.02, 10));
  const casings = Array.from({ length: 14 }, () => { const c = new THREE.Mesh(caseGeo, brass); c.visible = false; camera.add(c); return { m: c, v: new THREE.Vector3(), r: new THREE.Vector3(), t: 0 }; });
  let caseI = 0;

  // ---------- состояние ----------
  let ads = 0, kickZ = 0, kickZV = 0, kickR = 0, kickRV = 0, kickYaw = 0, flashT = 0, reloadT = -1, reloadDur = 2.4, switchT = -1, handleT = 1, t0 = 0, zoomNow = 1;
  const target = new THREE.Vector3(), ray = new THREE.Vector3(), tmp = new THREE.Vector3(), q = new THREE.Quaternion();
  let W = 1, H = 1;
  function resize(){
    W = innerWidth; H = innerHeight;
    renderer.setPixelRatio(Math.min(1.5, devicePixelRatio || 1));
    renderer.setSize(W, H, false);
    camera.aspect = worldCam.aspect = W / H; camera.updateProjectionMatrix(); worldCam.updateProjectionMatrix();
  }
  resize(); addEventListener("resize", resize);
  const ease = t => t < 0 ? 0 : t > 1 ? 1 : t*t*(3 - 2*t);
  const lerp = (a, b, t) => a + (b - a) * t;
  const cfgOf = k => Object.assign({}, CFG[k], (self.__gunCfg || {})[k] || {});

  // направление луча через точку экрана (в пространстве камеры)
  function rayDir(sx, sy, out){
    out.set(sx / W * 2 - 1, -(sy / H * 2 - 1), 0.5).unproject(camera);
    camera.worldToLocal(out); return out.normalize();
  }

  let scopeOn = false;
  function update(dt, st){
    t0 += dt;
    ads = st.ads;
    const c = cfgOf(cur), g = guns[cur];
    zoomNow = lerp(1, c.zoom || 1.35, ads);
    camera.fov = ((self.__gunCfg || {}).fov || VM_FOV) / zoomNow; camera.updateProjectionMatrix();
    worldCam.fov = worldFov / zoomNow; worldCam.updateProjectionMatrix();
    rayDir(W/2 + st.aimX, H/2 + st.aimY, ray);
    const hip = tmp.set(c.x, c.y, c.z);
    const breathe = Math.sin(t0 * 1.6) * 0.0015;
    const adsPos = ray.clone().multiplyScalar(c.eye);
    root.position.set(lerp(hip.x, adsPos.x, ads), lerp(hip.y + breathe, adsPos.y, ads), lerp(hip.z, adsPos.z, ads));
    target.copy(ray).multiplyScalar(lerp(c.d || 6, 6, ads));
    root.lookAt(target);
    root.rotateZ(lerp(c.roll, 0, ads));

    // отдача: пружины
    kickZV += (-kickZ * 260 - kickZV * 24) * dt; kickZ += kickZV * dt;
    kickRV += (-kickR * 200 - kickRV * 20) * dt; kickR += kickRV * dt;
    kickYaw *= Math.pow(0.002, dt);
    kickG.position.z = -kickZ * 0.04;
    kickG.rotation.x = -kickR * lerp(0.12, 0.04, ads);
    kickG.rotation.y = kickYaw;

    handleT = Math.min(1, handleT + dt / 0.06);
    if (g && g.handle) g.handle.position.z = g.h0 - Math.sin(handleT * Math.PI) * g.ht;

    // перезарядка: наклон, магазин вниз, новый вверх, затвор
    let roll = 0, tilt = 0, drop = 0, magY = 0, magVis = true, pull = 0;
    if (reloadT >= 0) {
      reloadT += dt; const t = reloadT / reloadDur;
      const k = Math.min(ease(t / 0.15), 1 - ease((t - 0.85) / 0.15));
      roll = 0.6 * k; tilt = 0.38 * k; drop = -0.05 * k;   // оружие поднимается и заваливается набок: видно магазин и руку
      if (t > 0.15 && t < 0.42) { const u = (t - 0.15) / 0.27; magY = -0.3 * u * u; magVis = u < 0.85; }
      else if (t >= 0.42 && t < 0.62) { const u = ease((t - 0.42) / 0.2); magY = -0.18 * (1 - u); }
      else if (t >= 0.62 && t < 0.68) magY = 0.004 * Math.sin((t - 0.62) / 0.06 * Math.PI);
      if (t > 0.7 && t < 0.86) pull = Math.sin((t - 0.7) / 0.16 * Math.PI);
      if (t >= 1) reloadT = -1;
    }
    if (g && g.mag) { g.mag.position.y = magY; g.mag.visible = magVis; }
    if (g && g.handle && pull) g.handle.position.z = g.h0 - pull * g.pt;

    // смена оружия: опускаем, меняем модель, поднимаем
    let sw = 0;
    if (switchT >= 0) {
      switchT += dt;
      if (switchT < 0.22) sw = ease(switchT / 0.22);
      else {
        if (next) { if (guns[cur]) guns[cur].group.visible = false; cur = next; next = null; if (guns[cur]) guns[cur].group.visible = true; attachFlash(); }
        sw = 1 - ease((switchT - 0.22) / 0.25);
        if (switchT > 0.47) switchT = -1;
      }
    }
    holder.rotation.set(-tilt - sw * 0.9, 0, roll);
    holder.position.set(0, -drop - sw * 0.12, 0);
    // оптический прицел снайперской винтовки: в прицеле модель прячется, на экране — круг прицела
    scopeOn = !!c.scope && ads > 0.86 && !next;
    holder.visible = !scopeOn;
    try { hands.update(g, { visible: !scopeOn && !!g, reload: reloadT >= 0 ? reloadT / reloadDur : -1, magY, pull }); } catch (e) { console.error(e); }

    if (flashT > 0) {
      flashT -= dt; const k = Math.max(0, flashT / 0.045);
      fA.visible = fB.visible = k > 0 && !scopeOn; fA.material.opacity = fB.material.opacity = k;
      shotLight.intensity = 5 * k;
    } else { fA.visible = fB.visible = false; shotLight.intensity = 0; }

    for (const cs of casings) if (cs.m.visible) {
      cs.t += dt; cs.v.y -= 6 * dt; cs.m.position.addScaledVector(cs.v, dt);
      cs.m.rotation.x += cs.r.x * dt; cs.m.rotation.y += cs.r.y * dt;
      if (cs.t > 0.6) cs.m.visible = false;
    }
    renderer.clear();
    if (worldOn) { renderer.render(world, worldCam); renderer.clearDepth(); }
    renderer.render(scene, self.__dbgCam || camera);
  }

  function fire(strength = 1, kick = 6){
    kickZV += 7 * strength; kickRV += kick * strength;
    kickYaw += (Math.random() - 0.5) * 0.02 * strength;
    flashT = 0.045; handleT = 0;
    const s = 0.06 + Math.random() * 0.05; fA.scale.set(s, s, 1); fA.material.rotation = Math.random() * Math.PI;
    const s2 = 0.05 + Math.random() * 0.05; fB.scale.set(s2, s2, 1); fB.material.rotation = Math.random() * Math.PI;
    const g = guns[cur]; if (!g || scopeOn) return;
    const cs = casings[caseI++ % casings.length];
    g.port.getWorldPosition(tmp); camera.worldToLocal(tmp); cs.m.position.copy(tmp);
    root.getWorldQuaternion(q);
    cs.v.set(0.9 + Math.random()*0.5, 0.7 + Math.random()*0.5, -0.1 - Math.random()*0.2).applyQuaternion(q);
    cs.r.set(20 + Math.random()*20, 10 + Math.random()*20, 0); cs.t = 0; cs.m.visible = true;
  }
  function reload(ms){ reloadDur = ms / 1000; reloadT = 0; }
  function switchTo(kind){ if (kind === cur && !next) return; next = kind; switchT = 0; reloadT = -1; }
  function muzzleScreen(){
    const g = guns[cur];
    if (!g || scopeOn) return { x: W * 0.62, y: H * 0.9 };
    g.muzzle.getWorldPosition(tmp); tmp.project(camera);
    return { x: (tmp.x + 1) / 2 * W, y: (1 - tmp.y) / 2 * H };
  }

  // ---------- модели ----------
  const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
  const fwdQ = { "-z": Math.PI, "+z": 0, "+x": -Math.PI / 2, "-x": Math.PI / 2 };
  let dotModel = null;
  const dotTex = dotTexture();
  function makeDot(size){
    const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: dotTex, color: 0xff2a1a, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, transparent: true }));
    m.scale.set(size, size, 1); m.renderOrder = 10; return m;
  }
  function loadDot(){
    if (!dotModel) dotModel = new Promise(ok => loader.load(DOT.url + "?v=1", gl => {
      // стекло почти прозрачное: сквозь коллиматор видно камеру
      gl.scene.traverse(o => { if (o.isMesh && /glass/i.test(o.material.name)) { o.material = o.material.clone(); o.material.transparent = true; o.material.opacity = 0.1; o.material.depthWrite = false; } });
      ok(gl.scene);
    }, undefined, () => ok(null)));
    return dotModel;
  }
  let handsP = null;
  function loadHands(){
    if (!handsP) handsP = new Promise(ok => loader.load("./models/hands.glb?v=1", gl => { try { hands.setup(gl.scene); } catch (e) { console.error(e); } ok(); }, undefined, () => ok()));
    return handsP;
  }
  function fromGltf(scene, d, optic){
    const G = new THREE.Group(), pivot = new THREE.Group(); G.add(pivot); pivot.add(scene);
    const rotY = fwdQ[d.fwd] || 0;
    scene.scale.setScalar(d.s); scene.rotation.y = rotY;
    // точка на линии прицела (координаты файла) и направление линии
    let R, F;
    const src = new THREE.Vector3();
    if (d.dot && optic) {
      const o = optic.clone(true); o.position.set(...d.dot); o.scale.setScalar(1 / d.s); o.rotation.y = -rotY + Math.PI;   // у коллиматора «вперёд» — это −Z файла
      scene.add(o);
      if (d.riser) { const r = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.02, 0.06), new THREE.MeshStandardMaterial({ color: 0x1b1c1e, metalness: 0.6, roughness: 0.5 })); r.position.set(0, -0.01, 0); o.add(r); }
      scene.updateMatrixWorld(true);
      R = o.localToWorld(new THREE.Vector3(0, DOT.line, DOT.glass)); G.worldToLocal(R);
      F = R.clone().add(new THREE.Vector3(0, 0, 1));
    } else if (d.sight) {
      scene.updateMatrixWorld(true);
      R = scene.localToWorld(src.set(...d.sight).clone()); G.worldToLocal(R); F = R.clone().add(new THREE.Vector3(0, 0, 1));
    } else {
      scene.updateMatrixWorld(true);
      R = scene.localToWorld(new THREE.Vector3(...d.R)); F = scene.localToWorld(new THREE.Vector3(...d.F));
    }
    scene.position.set(-R.x, -R.y, -R.z);
    pivot.rotation.x = Math.atan2(F.y - R.y, F.z - R.z);
    (d.hide || []).forEach(n => { const o = scene.getObjectByName(n); if (o) o.visible = false; });
    scene.traverse(o => { if (o.isMesh) { o.frustumCulled = false; if (o.material) o.material.envMapIntensity = 1; } });
    if (d.dot && optic || d.ownDot) { const dot = makeDot(0.0011); G.add(dot); }   // светящаяся точка ровно на линии прицела
    G.updateMatrixWorld(true);
    const point = (x, y, z) => { const o = new THREE.Object3D(); o.position.set(x, y, z); scene.add(o); G.updateMatrixWorld(true); G.attach(o); o.scale.setScalar(1); o.quaternion.identity(); return o; };
    const group = re => {
      const g = new THREE.Group(); G.add(g); G.updateMatrixWorld(true);
      const hits = []; scene.traverse(o => { if (re.test(o.name)) hits.push(o); });
      hits.filter(o => { for (let p = o.parent; p; p = p.parent) if (hits.includes(p)) return false; return true; }).forEach(o => g.attach(o));
      return hits.length ? g : null;
    };
    const gun = { group: G, muzzle: point(...d.muzzle), port: point(...d.port), mag: group(d.mag || /^magazine$/), handle: group(d.handle || /^charge$/),
             h0: 0, ht: d.ht ?? 0.02, pt: d.pt ?? 0.05 };
    // точки хвата: из файла модели (сокеты) или из таблицы
    const sk = d.sockets || {}, hs = Object.assign({}, d.hands || {});
    if (!hs.grip && sk.socket_grip) { hs.grip = sk.socket_grip; hs.support = sk.socket_support; hs.mag = sk.socket_mag_grip; }
    const vec = a => a && !(a instanceof THREE.Vector3) ? new THREE.Vector3(...a) : a;
    ["rf", "rl", "lf", "ll"].forEach(k => { if (hs[k]) hs[k] = vec(hs[k]); });
    if (hs.grip) hands.prepare(gun, { hands: hs }, point);
    return gun;
  }
  function loadModels(keys){
    return Promise.all(keys.map(key => new Promise(ok => {
      const d = MODELS[key]; if (!d || guns[key]) return ok();
      Promise.all([d.dot ? loadDot() : null, new Promise((res, bad) => loader.load(d.url + "?v=2", res, undefined, bad)), loadHands()]).then(([optic, gl]) => {
        try {
          const ex = (gl.parser.json.asset.extras || {}).protocolSeven;
          const g = fromGltf(gl.scene, ex && ex.sockets ? Object.assign({ sockets: ex.sockets }, d) : d, optic);
          g.group.visible = cur === key && !next; holder.add(g.group);
          guns[key] = g;
          if (cur === key) attachFlash();
        } catch (e) { console.error(e); }
        ok();
      }, () => ok());
    })));
  }

  return { update, fire, reload, switchTo, setInitial, muzzleScreen, loadModels,
    get current(){ return next || cur; }, zoom: () => zoomNow, scoped: () => scopeOn, loaded: k => !!guns[k],
    scene, camera, world, worldCam, setWorld: v => { worldOn = v; }, setWorldFov: v => { worldFov = v; }, THREE };
}

function dotTexture(){
  const c = document.createElement("canvas"); c.width = c.height = 64;
  const g = c.getContext("2d");
  const rg = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  rg.addColorStop(0, "rgba(255,255,255,1)"); rg.addColorStop(0.18, "rgba(255,255,255,1)"); rg.addColorStop(0.32, "rgba(255,255,255,.35)"); rg.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = rg; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
function flashTexture(){
  const c = document.createElement("canvas"); c.width = c.height = 256;
  const g = c.getContext("2d"), m = 128;
  const rg = g.createRadialGradient(m, m, 0, m, m, m);
  rg.addColorStop(0, "rgba(255,255,240,1)"); rg.addColorStop(0.15, "rgba(255,235,150,0.95)");
  rg.addColorStop(0.4, "rgba(255,150,50,0.5)"); rg.addColorStop(1, "rgba(255,80,0,0)");
  g.fillStyle = rg; g.beginPath(); g.arc(m, m, m, 0, Math.PI*2); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function starTexture(){
  const c = document.createElement("canvas"); c.width = c.height = 256;
  const g = c.getContext("2d"), m = 128;
  g.globalCompositeOperation = "lighter";
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * Math.PI * 2 + Math.random()*0.3, len = 80 + Math.random()*45, w = 0.14 + Math.random()*0.08;
    g.fillStyle = "rgba(255,230,170,0.9)"; g.beginPath(); g.moveTo(m, m);
    g.lineTo(m + Math.cos(a - w)*len*0.3, m + Math.sin(a - w)*len*0.3);
    g.lineTo(m + Math.cos(a)*len, m + Math.sin(a)*len);
    g.lineTo(m + Math.cos(a + w)*len*0.3, m + Math.sin(a + w)*len*0.3);
    g.closePath(); g.fill();
  }
  const rg = g.createRadialGradient(m, m, 0, m, m, 40); rg.addColorStop(0, "rgba(255,255,230,1)"); rg.addColorStop(1, "rgba(255,200,100,0)");
  g.fillStyle = rg; g.beginPath(); g.arc(m, m, 40, 0, Math.PI*2); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
