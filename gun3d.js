// 3D-револьвер на three.js: модель собрана из примитивов, металл с отражениями окружения
import * as THREE from "./vendor/three/three.module.js";
import { RoomEnvironment } from "./vendor/three/RoomEnvironment.js";

const CFG = { x: 0.065, xl: 0.16, y: -0.085, z: -0.27, d: 0.7, roll: -0.2, s: 1 };

export function createGun(canvas){
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "high-performance" });
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 1.15;

  const camera = new THREE.PerspectiveCamera(48, 1, 0.01, 50);
  scene.add(new THREE.HemisphereLight(0xfff1dc, 0x2a1c10, 0.7));
  const key = new THREE.DirectionalLight(0xfff0d6, 2.0); key.position.set(-1, 2, 1.5); scene.add(key);
  const rim = new THREE.DirectionalLight(0xa9c8ff, 1.5); rim.position.set(2, 0.6, -2); scene.add(rim);
  const fill = new THREE.DirectionalLight(0xffd9a8, 0.6); fill.position.set(0.5, -1, 1); scene.add(fill);

  // ---------- материалы ----------
  // воронёная сталь с потёртостями, калёная рамка с цветами побежалости, латунь, лакированный орех
  const bluedC = bluedCanvas(), roughC = roughCanvas(), caseC = caseCanvas();
  const T = (c, rep, color = true) => { const t = new THREE.CanvasTexture(c); if (color) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); t.anisotropy = 4; return t; };
  const metal = (c, rep, extra = {}) => new THREE.MeshPhysicalMaterial({ map: T(c, rep), roughnessMap: T(roughC, rep, false), metalness: 1, roughness: 1, clearcoat: 0.35, clearcoatRoughness: 0.25, ...extra });
  const bluedP = metal(bluedC, 1);            // для цилиндров и коробок (развёртка 0..1)
  const bluedX = metal(bluedC, 18);           // для выдавленных профилей (развёртка в метрах)
  const caseX = metal(caseC, 14, { clearcoat: 0.5 });
  const brassX = new THREE.MeshPhysicalMaterial({ color: 0xc2913a, metalness: 1, roughness: 1, roughnessMap: T(roughC, 16, false), clearcoat: 0.2 });
  const brassP = new THREE.MeshPhysicalMaterial({ color: 0xc2913a, metalness: 1, roughness: 1, roughnessMap: T(roughC, 1, false), clearcoat: 0.2 });
  const steel = bluedP;
  const steelLight = new THREE.MeshStandardMaterial({ color: 0x3a3f48, metalness: 1, roughness: 0.28 });
  const steelDark = new THREE.MeshStandardMaterial({ color: 0x26292d, metalness: 0.9, roughness: 0.45 });
  const black = new THREE.MeshStandardMaterial({ color: 0x030303, metalness: 0, roughness: 0.9 });
  const brass = new THREE.MeshStandardMaterial({ color: 0xc89a3c, metalness: 1, roughness: 0.3 });
  const red = new THREE.MeshStandardMaterial({ color: 0xd01822, emissive: 0x500000, roughness: 0.4 });
  const wood = new THREE.MeshPhysicalMaterial({ map: woodTexture(), roughness: 0.55, metalness: 0, clearcoat: 0.7, clearcoatRoughness: 0.3 });

  const mesh = (geo, mat, x=0, y=0, z=0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); return m; };
  // профиль (z,y) выдавливается по толщине x
  function extrude(pts, depth, bevel, mat, holes = []){
    const sh = new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1])));
    holes.forEach(h => sh.holes.push(new THREE.Path(h.map(p => new THREE.Vector2(p[0], p[1])))));
    const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 16 });
    g.rotateY(-Math.PI/2); g.translate(depth/2, 0, 0);
    return new THREE.Mesh(g, mat);
  }
  const alongZ = g => { g.rotateX(Math.PI/2); return g; };

  // ---------- модель (ствол вдоль +Z) ----------
  const model = new THREE.Group();

  // рамка с окном под барабан
  model.add(extrude(
    [[0.000,-0.020],[-0.004,0.010],[0.006,0.028],[0.076,0.028],[0.082,0.020],[0.082,-0.014],[0.074,-0.026],[0.030,-0.027],[0.022,-0.034],[0.008,-0.034]],
    0.03, 0.0015, caseX,
    [[[0.027,-0.022],[0.073,-0.022],[0.073,0.021],[0.027,0.021]]]
  ));
  // целик-канавка
  model.add(mesh(new THREE.BoxGeometry(0.004, 0.003, 0.03), black, 0, 0.0295, 0.06));

  // ствол
  const BORE_Y = 0.012;
  model.add(mesh(alongZ(new THREE.CylinderGeometry(0.0088, 0.0092, 0.13, 40)), steel, 0, BORE_Y, 0.147));
  model.add(mesh(new THREE.BoxGeometry(0.008, 0.006, 0.13), steelLight, 0, BORE_Y + 0.0095, 0.147));        // прицельная планка
  for (let i = 0; i < 6; i++) model.add(mesh(new THREE.BoxGeometry(0.0082, 0.0035, 0.01), steelDark, 0, BORE_Y + 0.011, 0.095 + i*0.019)); // вентиляция
  model.add(mesh(new THREE.BoxGeometry(0.0035, 0.009, 0.012), steel, 0, BORE_Y + 0.016, 0.205));        // мушка
  model.add(mesh(new THREE.BoxGeometry(0.0036, 0.003, 0.004), red, 0, BORE_Y + 0.019, 0.207));
  // полноразмерный прилив под стволом
  model.add(extrude([[0.080,0.006],[0.208,0.006],[0.210,0.000],[0.210,-0.012],[0.204,-0.016],[0.090,-0.016],[0.080,-0.010]], 0.0165, 0.0012, bluedX));
  model.add(mesh(alongZ(new THREE.CylinderGeometry(0.0028, 0.0028, 0.004, 16)), steelDark, 0, -0.008, 0.2105)); // торец экстрактора
  for (let i = 0; i < 18; i++) model.add(mesh(new THREE.BoxGeometry(0.0084, 0.0006, 0.0012), steelDark, 0, BORE_Y + 0.0126, 0.205 - i*0.0035)); // насечка на мушке
  model.add(extrude([[0.196,0.0185],[0.212,0.0185],[0.212,0.0285],[0.206,0.0285]], 0.0034, 0.0006, bluedX)); // мушка-рампа
  // целик с регулировкой
  model.add(mesh(new THREE.BoxGeometry(0.012, 0.005, 0.01), steelDark, 0, 0.031, 0.008));
  model.add(mesh(new THREE.BoxGeometry(0.0035, 0.0052, 0.0104), black, 0, 0.0318, 0.008));
  const adj = mesh(new THREE.CylinderGeometry(0.0015, 0.0015, 0.004, 10), steelLight, 0.007, 0.031, 0.008); adj.rotation.z = Math.PI/2; model.add(adj);
  // насечка на верхней планке рамки
  for (let i = 0; i < 14; i++) model.add(mesh(new THREE.BoxGeometry(0.0062, 0.0005, 0.0012), steelDark, 0, 0.0284, 0.018 + i*0.0038));
  // швы боковой крышки рамки
  [[0.0152],[-0.0152]].forEach(([x]) => {
    model.add(mesh(new THREE.BoxGeometry(0.0006, 0.0006, 0.05), black, x, -0.024, 0.05));
    model.add(mesh(new THREE.BoxGeometry(0.0006, 0.028, 0.0006), black, x, -0.01, 0.022));
  });
  // защёлка барабана
  const latch = extrude([[0.016,0.006],[0.026,0.006],[0.027,0.001],[0.017,0.001]], 0.004, 0.0006, steelLight); latch.position.x = 0.017; model.add(latch);
  for (let i = 0; i < 4; i++) model.add(mesh(new THREE.BoxGeometry(0.0008, 0.0046, 0.0006), steelDark, 0.0192, 0.0035, 0.018 + i*0.0022));
  // щит за барабаном
  model.add(mesh(alongZ(new THREE.CylinderGeometry(0.019, 0.019, 0.003, 40)), steelDark, 0, BORE_Y - 0.0135, 0.0265));
  model.add(mesh(alongZ(new THREE.CylinderGeometry(0.0045, 0.0045, 0.004, 24)), black, 0, BORE_Y, 0.2115)); // канал ствола
  model.add(mesh(new THREE.TorusGeometry(0.0068, 0.0016, 10, 32), steelLight, 0, BORE_Y, 0.212));

  // барабан на откидной рамке
  const CYL_Y = BORE_Y - 0.0135, CYL_Z = 0.05;
  const crane = new THREE.Group(); crane.position.set(-0.012, -0.024, CYL_Z); model.add(crane);
  const cylinder = new THREE.Group(); cylinder.position.set(0.012, CYL_Y + 0.024, 0); crane.add(cylinder);
  cylinder.add(mesh(alongZ(new THREE.CylinderGeometry(0.0205, 0.0205, 0.040, 48)), bluedP));
  cylinder.add(mesh(alongZ(new THREE.CylinderGeometry(0.0188, 0.0205, 0.002, 48)), steelLight, 0, 0, 0.021));   // фаски
  cylinder.add(mesh(alongZ(new THREE.CylinderGeometry(0.0205, 0.0188, 0.002, 48)), steelLight, 0, 0, -0.021));
  for (let i = 0; i < 6; i++) { const a = i/6*Math.PI*2; const st = mesh(new THREE.BoxGeometry(0.003, 0.0012, 0.006), steelDark, Math.cos(a)*0.0202, Math.sin(a)*0.0202, -0.012); st.rotation.z = a + Math.PI/2; cylinder.add(st); } // выемки стопора
  for (let i = 0; i < 6; i++) {
    const a = i/6*Math.PI*2 + Math.PI/6;
    const fl = mesh(new THREE.CapsuleGeometry(0.0032, 0.022, 4, 12), steelDark, Math.cos(a)*0.0195, Math.sin(a)*0.0195, 0);
    fl.rotation.x = Math.PI/2; cylinder.add(fl);
    const b = i/6*Math.PI*2 + Math.PI/2;
    const ch = mesh(alongZ(new THREE.CylinderGeometry(0.0046, 0.0046, 0.002, 20)), black, Math.cos(b)*0.0135, Math.sin(b)*0.0135, 0.0215);
    cylinder.add(ch);
    const head = mesh(alongZ(new THREE.CylinderGeometry(0.0052, 0.0052, 0.002, 20)), brass, Math.cos(b)*0.0135, Math.sin(b)*0.0135, -0.0225);
    cylinder.add(head);
  }
  cylinder.add(mesh(alongZ(new THREE.CylinderGeometry(0.004, 0.004, 0.05, 16)), steelDark));               // ось

  // курок
  const hammer = new THREE.Group(); hammer.position.set(0, 0.012, 0.002); model.add(hammer);
  hammer.add(extrude([[0.004,-0.004],[0.002,0.012],[-0.006,0.022],[-0.016,0.026],[-0.019,0.022],[-0.010,0.016],[-0.004,0.002]], 0.008, 0.001, caseX));
  for (let i = 0; i < 5; i++) { const ln = mesh(new THREE.BoxGeometry(0.0094, 0.0006, 0.0009), steelDark, 0, 0.0205 + i*0.0011, -0.008 - i*0.0022); ln.rotation.x = -0.5; hammer.add(ln); }
  const HAMMER_COCKED = 0, HAMMER_DOWN = 0.55;

  // спусковая скоба и крючок
  const guard = mesh(new THREE.TorusGeometry(0.0145, 0.0024, 12, 40, Math.PI), brassP, 0, -0.027, 0.027);   // латунная скоба
  guard.rotation.set(0, Math.PI/2, Math.PI); model.add(guard);
  const trig = extrude([[0.004,0],[0.002,-0.008],[-0.002,-0.014],[-0.004,-0.012],[-0.001,-0.006],[0,0]], 0.004, 0.0008, caseX);
  trig.position.set(0, -0.027, 0.03); model.add(trig);
  for (let i = 0; i < 4; i++) model.add(mesh(new THREE.BoxGeometry(0.0046, 0.0005, 0.0008), steelDark, 0, -0.03 - i*0.0022, 0.0335 - i*0.0012));

  // рукоять
  const gripPts = [[0.010,-0.026],[0.006,-0.060],[0.001,-0.094],[-0.010,-0.112],[-0.040,-0.110],[-0.043,-0.096],[-0.031,-0.052],[-0.018,-0.014],[-0.008,0.006],[0.000,-0.016]];
  model.add(extrude(gripPts, 0.038, 0.004, wood));
  // металлический каркас рукояти по краю
  model.add(extrude([[0.0115,-0.024],[0.0075,-0.060],[0.0025,-0.095],[-0.009,-0.1145],[-0.041,-0.1125],[-0.0445,-0.096],[-0.0325,-0.052],[-0.0195,-0.014],[-0.0095,0.0075],[-0.006,0.004],[-0.016,-0.014],[-0.029,-0.052],[-0.041,-0.097],[-0.039,-0.108],[-0.011,-0.110],[0.0,-0.093],[0.005,-0.06],[0.0085,-0.026]], 0.022, 0.001, brassX));   // латунный каркас рукояти
  const gs = mesh(new THREE.CylinderGeometry(0.0028, 0.0028, 0.0478, 16), steelLight, 0, -0.085, -0.024); gs.rotation.z = Math.PI/2; model.add(gs); // винт рукояти
  const med = mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.047, 24), brass, 0, -0.06, -0.016); med.rotation.z = Math.PI/2; model.add(med);
  // винты
  [[0.036,-0.02],[0.012,0.004],[0.06,-0.02]].forEach(([z,y]) => { const s = mesh(new THREE.CylinderGeometry(0.0025,0.0025,0.0335,16), steelLight, 0, y, z); s.rotation.z = Math.PI/2; model.add(s); });

  // точка дула
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, BORE_Y, 0.215); model.add(muzzle);

  // вспышка и свет выстрела
  const flashTex = flashTexture();
  const flashA = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  flashA.scale.set(0.12, 0.12, 1); muzzle.add(flashA); flashA.visible = false;
  const flashB = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, color: 0xffb060 }));
  flashB.position.z = 0.05; flashB.scale.set(0.09, 0.09, 1); muzzle.add(flashB); flashB.visible = false;
  const shotLight = new THREE.PointLight(0xffa040, 0, 0.6, 2); shotLight.position.set(0, BORE_Y + 0.01, 0.22); model.add(shotLight);

  // иерархия: корень (наводится на прицел) -> отдача (вращение вокруг рукояти) -> модель
  const root = new THREE.Group(); scene.add(root);
  const recoil = new THREE.Group(); recoil.position.set(0, -0.04, -0.02); root.add(recoil);
  model.position.set(0, 0.04 - BORE_Y, 0.02); recoil.add(model);   // ось ствола совпадает с осью корня
  model.scale.setScalar(1.0);

  // ---------- состояние анимаций ----------
  let kick = 0, kickV = 0, flashT = 0, hammerT = 1, spin = 0, spinTarget = 0, reloadT = -1, reloadDur = 2.1;
  const target = new THREE.Vector3(), ndc = new THREE.Vector3(), tmp = new THREE.Vector3();
  let W = 1, H = 1;

  function resize(){
    W = innerWidth; H = innerHeight;
    renderer.setPixelRatio(Math.min(1.5, devicePixelRatio || 1));
    renderer.setSize(W, H, false);
    camera.aspect = W / H; camera.updateProjectionMatrix();
  }
  resize(); addEventListener("resize", resize);


  const ease = t => t < 0 ? 0 : t > 1 ? 1 : t*t*(3 - 2*t);

  function update(dt, aimX, aimY, swayX, swayY){
    // точка, куда смотрит ствол: луч через прицел на расстоянии 6 м
    ndc.set((W/2 + aimX) / W * 2 - 1, -((H/2 + aimY) / H * 2 - 1), 0.5).unproject(camera);
    const c = Object.assign({}, CFG, self.__gunCfg || {});
    // ствол смотрит на точку луча прицела: на экране его линия проходит ровно через прицел
    target.copy(ndc).sub(camera.position).normalize().multiplyScalar(c.d).add(camera.position);
    const portrait = H >= W;
    root.position.set((portrait ? c.x : c.xl) + swayX*0.00004, c.y + swayY*0.00004, c.z);
    root.lookAt(target);
    root.rotateZ(c.roll);   // крен вокруг оси ствола не уводит его с прицела
    root.scale.setScalar(c.s);

    // отдача: пружина
    kickV += (-kick * 220 - kickV * 22) * dt; kick += kickV * dt;
    recoil.rotation.x = -kick * 0.9;
    recoil.position.z = -0.02 - kick * 0.05;

    // курок
    hammerT = Math.min(1, hammerT + dt / 0.28);
    hammer.rotation.x = hammerT < 0.25 ? HAMMER_DOWN : HAMMER_DOWN + (HAMMER_COCKED - HAMMER_DOWN) * ease((hammerT - 0.25) / 0.6);
    // барабан
    spin += (spinTarget - spin) * Math.min(1, dt * 14);
    cylinder.rotation.z = spin;

    // перезарядка: наклон, откинутый барабан, возврат
    let roll = 0, tilt = 0, drop = 0, swing = 0;
    if (reloadT >= 0) {
      reloadT += dt; const t = reloadT / reloadDur;
      const inn = ease(t / 0.18), out = 1 - ease((t - 0.82) / 0.18);
      const k = Math.min(inn, out);
      roll = 0.9 * k; tilt = 0.55 * k; drop = 0.035 * k;
      swing = Math.min(ease((t - 0.12) / 0.12), 1 - ease((t - 0.74) / 0.08)) * 1.45;
      if (t >= 1) reloadT = -1;
    }
    model.rotation.set(-tilt, 0, roll);
    model.position.y = 0.04 - BORE_Y - drop;
    crane.rotation.z = swing;

    // вспышка
    if (flashT > 0) {
      flashT -= dt; const k = Math.max(0, flashT / 0.07);
      flashA.visible = flashB.visible = k > 0;
      flashA.material.opacity = flashB.material.opacity = k;
      shotLight.intensity = 6 * k;
    } else { flashA.visible = flashB.visible = false; shotLight.intensity = 0; }

    renderer.render(scene, camera);
  }

  function fire(){
    kickV += 9; flashT = 0.07; hammerT = 0;
    const s = 0.09 + Math.random()*0.06; flashA.scale.set(s, s, 1); flashA.material.rotation = Math.random()*Math.PI;
    const s2 = 0.06 + Math.random()*0.05; flashB.scale.set(s2, s2, 1); flashB.material.rotation = Math.random()*Math.PI;
    setTimeout(() => { spinTarget -= Math.PI / 3; }, 260);
  }
  function reload(ms){ reloadDur = ms / 1000; reloadT = 0; }
  function muzzleScreen(){
    muzzle.getWorldPosition(tmp); tmp.project(camera);
    return { x: (tmp.x + 1) / 2 * W, y: (1 - tmp.y) / 2 * H };
  }
  return { update, fire, reload, muzzleScreen };
}

// ---------- текстуры ----------
function woodTexture(){
  const c = document.createElement("canvas"); c.width = c.height = 512;
  const g = c.getContext("2d");
  const grd = g.createLinearGradient(0, 0, 512, 512);
  grd.addColorStop(0, "#6b3416"); grd.addColorStop(0.5, "#4a220c"); grd.addColorStop(1, "#5c2b10");
  g.fillStyle = grd; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 90; i++) {
    g.strokeStyle = `rgba(${20+Math.random()*30|0},${8+Math.random()*10|0},0,${0.15+Math.random()*0.25})`;
    g.lineWidth = 1 + Math.random()*3; g.beginPath();
    let y = Math.random()*512; g.moveTo(0, y);
    for (let x = 0; x <= 512; x += 16) { y += (Math.random()-0.5)*6; g.lineTo(x, y + Math.sin(x/60 + i)*4); }
    g.stroke();
  }
  // насечка
  g.strokeStyle = "rgba(0,0,0,0.35)"; g.lineWidth = 2;
  for (let i = -512; i < 1024; i += 14) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 512, 512); g.stroke();
    g.beginPath(); g.moveTo(i, 512); g.lineTo(i + 512, 0); g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(9, 9);
  return t;
}
function flashTexture(){
  const c = document.createElement("canvas"); c.width = c.height = 256;
  const g = c.getContext("2d"), m = 128;
  const rg = g.createRadialGradient(m, m, 0, m, m, m);
  rg.addColorStop(0, "rgba(255,255,240,1)"); rg.addColorStop(0.18, "rgba(255,230,140,0.95)");
  rg.addColorStop(0.45, "rgba(255,140,40,0.55)"); rg.addColorStop(1, "rgba(255,80,0,0)");
  g.fillStyle = rg; g.beginPath(); g.arc(m, m, m, 0, Math.PI*2); g.fill();
  g.globalCompositeOperation = "lighter";
  for (let i = 0; i < 9; i++) {
    const a = i / 9 * Math.PI * 2 + Math.random()*0.3, len = 70 + Math.random()*55, w = 0.12 + Math.random()*0.1;
    g.fillStyle = "rgba(255,240,190,0.9)"; g.beginPath(); g.moveTo(m, m);
    g.lineTo(m + Math.cos(a - w)*len*0.35, m + Math.sin(a - w)*len*0.35);
    g.lineTo(m + Math.cos(a)*len, m + Math.sin(a)*len);
    g.lineTo(m + Math.cos(a + w)*len*0.35, m + Math.sin(a + w)*len*0.35);
    g.closePath(); g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// воронение: сине-чёрная сталь, мелкая рябь, светлые царапины и потёртости
function bluedCanvas(){
  const c = document.createElement("canvas"); c.width = c.height = 512; const g = c.getContext("2d");
  g.fillStyle = "#2a303b"; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 9000; i++) { const v = Math.random(); g.fillStyle = `rgba(${v<.5?10:90},${v<.5?14:100},${v<.5?22:120},${Math.random()*0.08})`; g.fillRect(Math.random()*512, Math.random()*512, 2, 2); }
  for (let i = 0; i < 40; i++) {   // потёртости до светлого металла
    const x = Math.random()*512, y = Math.random()*512, r = 6 + Math.random()*30;
    const rg = g.createRadialGradient(x, y, 0, x, y, r); rg.addColorStop(0, "rgba(140,140,138,.35)"); rg.addColorStop(1, "rgba(140,140,138,0)");
    g.fillStyle = rg; g.beginPath(); g.arc(x, y, r, 0, Math.PI*2); g.fill();
  }
  g.lineCap = "round";
  for (let i = 0; i < 160; i++) {   // царапины
    const x = Math.random()*512, y = Math.random()*512, a = Math.random()*Math.PI, l = 8 + Math.random()*60;
    g.strokeStyle = `rgba(185,185,180,${0.08 + Math.random()*0.22})`; g.lineWidth = 0.6 + Math.random()*0.8;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a)*l, y + Math.sin(a)*l); g.stroke();
  }
  return c;
}
// калка: пятна побежалости — синие, фиолетовые, соломенные, янтарные — поверх серой стали
function caseCanvas(){
  const c = document.createElement("canvas"); c.width = c.height = 512; const g = c.getContext("2d");
  g.fillStyle = "#6c6e70"; g.fillRect(0, 0, 512, 512);
  const cols = ["rgba(40,70,160,", "rgba(110,60,140,", "rgba(200,160,70,", "rgba(170,100,40,", "rgba(40,40,60,", "rgba(150,170,190,"];
  for (let i = 0; i < 260; i++) {
    const x = Math.random()*512, y = Math.random()*512, r = 10 + Math.random()*55;
    const col = cols[Math.random()*cols.length|0];
    const rg = g.createRadialGradient(x, y, 0, x, y, r); rg.addColorStop(0, col + (0.25 + Math.random()*0.35) + ")"); rg.addColorStop(1, col + "0)");
    g.fillStyle = rg; g.beginPath(); g.ellipse(x, y, r, r*(0.4 + Math.random()*0.6), Math.random()*Math.PI, 0, Math.PI*2); g.fill();
  }
  for (let i = 0; i < 80; i++) {
    const x = Math.random()*512, y = Math.random()*512, a = Math.random()*Math.PI, l = 6 + Math.random()*40;
    g.strokeStyle = `rgba(220,220,215,${0.06 + Math.random()*0.15})`; g.lineWidth = 0.7;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a)*l, y + Math.sin(a)*l); g.stroke();
  }
  return c;
}
// шероховатость: в основном гладко, в потёртых местах матовее
function roughCanvas(){
  const c = document.createElement("canvas"); c.width = c.height = 256; const g = c.getContext("2d");
  g.fillStyle = "rgb(70,70,70)"; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4000; i++) { const v = 50 + Math.random()*80|0; g.fillStyle = `rgba(${v},${v},${v},.35)`; g.fillRect(Math.random()*256, Math.random()*256, 2, 2); }
  for (let i = 0; i < 25; i++) { const x = Math.random()*256, y = Math.random()*256, r = 5 + Math.random()*20;
    const rg = g.createRadialGradient(x, y, 0, x, y, r); rg.addColorStop(0, "rgba(160,160,160,.6)"); rg.addColorStop(1, "rgba(160,160,160,0)");
    g.fillStyle = rg; g.beginPath(); g.arc(x, y, r, 0, Math.PI*2); g.fill(); }
  return c;
}
