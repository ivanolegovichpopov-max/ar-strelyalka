// 3D-автоматы на three.js: MP5 и АК-74, собраны из примитивов.
// Ось канала ствола модели идёт вдоль +Z, линия прицела (целик -> мушка) лежит на оси корня:
// при прицеливании корень ставится прямо у глаза, и прицел смотрит ровно туда, куда летит пуля.
import * as THREE from "./vendor/three/three.module.js";
import { RoomEnvironment } from "./vendor/three/RoomEnvironment.js";
import { GLTFLoader } from "./vendor/three/GLTFLoader.js";

// готовые модели (лицензии в sounds/CREDITS.txt). R и F — точки целика и мушки, muzzle — дульный срез,
// всё в координатах файла модели; s — масштаб до метров; flip — ствол в файле смотрит в −Z
const MODELS = {
  ak:     { url: "./models/ak47.glb",   s: 0.63, flip: true,  R: [0.0831, -0.53],  F: [0.0811, -1.08], muzzle: [0, 0.005, -1.135],
            mag: /^Magazine$/, handle: /^ChargingHandle$/, port: [0.046, 0.032, -0.445], ht: 0.025, pt: 0.06,
            hide: ["Suppressor", "SuppressorTip", "SpareMagazine", "OpticMount", "OpticRailAdapterGeometry", "OpticReticleAnchor", "OpticRailContact"] },
  mp5:    { url: "./models/mp5.glb",    s: 1,    flip: true,  R: [0.181, -0.138],  F: [0.193, -0.49],  muzzle: [0, 0.125, -0.535],
            mag: /^mag$/, port: [0.03, 0.15, -0.26], ht: 0, pt: 0 },
  pistol: { url: "./models/deagle.glb", s: 0.01, flip: false, R: [26.22, -11.7],   F: [26.238, 9.74],  muzzle: [0, 24.14, 10.84],
            mag: /^(Magazine_low|MagazineBase_low|BaseInside_low)$/, handle: /^(Slide_low|FrontSight_low|Safety_low|BoltMain_low)$/, port: [-1.2, 23.0, -5.5], ht: 0.022, pt: 0.022 },
};

// положение «от бедра» в пространстве камеры (метры) и расстояние до глаза при прицеливании
const CFG = {
  mp5: { x: 0.105, y: -0.078, z: -0.25, roll: -0.17, d: 1.3, eye: 0.13, s: 1 },
  ak:  { x: 0.11, y: -0.08, z: -0.3, roll: -0.16, d: 1.4, eye: 0.2, s: 1 },
  pistol: { x: 0.075, y: -0.055, z: -0.3, roll: -0.25, d: 0.9, eye: 0.3, s: 1 },
};
const FOV = 42, ADS_ZOOM = 1.35;

export function createWeapons(canvas){
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "high-performance" });
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.9;

  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.01, 60);
  scene.add(camera);
  scene.add(new THREE.HemisphereLight(0xe8eef5, 0x1a1c20, 0.8));
  const key = new THREE.DirectionalLight(0xfff3e0, 2.0); key.position.set(-1, 2, 1.2); scene.add(key);
  const rim = new THREE.DirectionalLight(0xbcd2ff, 1.4); rim.position.set(2, 0.8, -2); scene.add(rim);
  const fill = new THREE.DirectionalLight(0xffe0b8, 0.5); fill.position.set(0.5, -1, 1); scene.add(fill);

  // ---------- материалы ----------
  const roughC = roughCanvas();
  const T = (c, rep, color = true) => { const t = new THREE.CanvasTexture(c); if (color) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); t.anisotropy = 4; return t; };
  const paintC = paintCanvas(), parkC = parkCanvas(), polyC = polyCanvas();
  const grainC = grainCanvas();
  const M = {
    paint:  new THREE.MeshPhysicalMaterial({ map: T(paintC, 14), roughnessMap: T(roughC, 14, false), bumpMap: T(grainC, 20, false), bumpScale: 0.6, metalness: 0.55, roughness: 0.9, clearcoat: 0.15, clearcoatRoughness: 0.5 }),
    poly:   new THREE.MeshPhysicalMaterial({ map: T(polyC, 18), roughnessMap: T(roughC, 18, false), bumpMap: T(grainC, 40, false), bumpScale: 1.2, metalness: 0, roughness: 1, color: 0xffffff }),
    park:   new THREE.MeshPhysicalMaterial({ map: T(parkC, 14), roughnessMap: T(roughC, 14, false), bumpMap: T(grainC, 24, false), bumpScale: 0.8, metalness: 0.85, roughness: 0.85, clearcoat: 0.1 }),
    stipple:new THREE.MeshPhysicalMaterial({ map: T(polyC, 30), bumpMap: T(grainC, 70, false), bumpScale: 2.5, metalness: 0, roughness: 1 }),
    white:  new THREE.MeshStandardMaterial({ color: 0xf4f4ee, roughness: 0.5 }),
    steel:  new THREE.MeshStandardMaterial({ color: 0x2c2f34, metalness: 1, roughness: 0.35 }),
    steelL: new THREE.MeshStandardMaterial({ color: 0x5a5f66, metalness: 1, roughness: 0.3 }),
    dark:   new THREE.MeshStandardMaterial({ color: 0x141518, metalness: 0.7, roughness: 0.55 }),
    black:  new THREE.MeshStandardMaterial({ color: 0x020202, metalness: 0, roughness: 0.95 }),
    wood:   (() => { const wt = woodTexture(); return new THREE.MeshPhysicalMaterial({ map: wt, bumpMap: wt, bumpScale: 0.5, roughness: 0.55, metalness: 0, clearcoat: 0.55, clearcoatRoughness: 0.3 }); })(),
    plum:   new THREE.MeshPhysicalMaterial({ map: T(bakeliteCanvas(), 10), roughness: 0.5, metalness: 0, clearcoat: 0.4, clearcoatRoughness: 0.3 }),
    brass:  new THREE.MeshStandardMaterial({ color: 0xc8963a, metalness: 1, roughness: 0.28 }),
    tritium:new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x9cff7a, emissiveIntensity: 0.6, roughness: 0.4 }),
  };

  const mesh = (geo, mat, x=0, y=0, z=0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); return m; };
  const box = (w, h, d, mat, x, y, z) => mesh(new THREE.BoxGeometry(w, h, d), mat, x, y, z);
  const alongZ = g => { g.rotateX(Math.PI/2); return g; };
  const alongX = g => { g.rotateZ(Math.PI/2); return g; };
  const cylZ = (r1, r2, len, mat, x, y, z, seg = 32) => mesh(alongZ(new THREE.CylinderGeometry(r1, r2, len, seg)), mat, x, y, z);
  // профиль (z,y) выдавливается по толщине x, по центру x=0
  function extrude(pts, depth, bevel, mat, holes = []){
    const sh = new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1])));
    holes.forEach(h => sh.holes.push(new THREE.Path(h.map(p => new THREE.Vector2(p[0], p[1])))));
    const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 14 });
    g.rotateY(-Math.PI/2); g.translate(depth/2, 0, 0);
    return new THREE.Mesh(g, mat);
  }
  // кольцо (вид вдоль Z) толщиной d
  function ringZ(rOut, rIn, d, mat, x, y, z){
    const sh = new THREE.Shape(); sh.absarc(0, 0, rOut, 0, Math.PI*2);
    const h = new THREE.Path(); h.absarc(0, 0, rIn, 0, Math.PI*2, true); sh.holes.push(h);
    const g = new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: false, curveSegments: 32 }); g.translate(0, 0, -d/2);
    return mesh(g, mat, x, y, z);
  }
  // изогнутый магазин: профиль по дуге
  function curvedMag(top, len, w0, w1, bend, thick, mat, ribs){
    const g = new THREE.Group(), N = 14, pts = [], back = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N, ang = bend * t, w = w0 + (w1 - w0) * t;
      const cz = top[0] + Math.sin(ang) * len * t * 0.55 + bend * len * t * t * 0.35, cy = top[1] - len * t;
      pts.push([cz + w/2, cy]); back.push([cz - w/2, cy]);
    }
    const prof = pts.concat(back.reverse());
    g.add(extrude(prof, thick, 0.0015, mat));
    if (ribs) for (let i = 2; i < N - 1; i += 2) {
      const t = i / N, ang = bend * t, cz = top[0] + Math.sin(ang) * len * t * 0.55 + bend * len * t * t * 0.35, cy = top[1] - len * t;
      const r = box(thick + 0.0035, 0.0028, w0 * 0.7, mat, 0, cy, cz); r.rotation.x = -ang * 0.8; g.add(r);
    }
    return g;
  }

  // ---------- MP5 ----------
  function buildMP5(){
    const SH = 0.047;     // высота линии прицела над осью канала ствола
    const m = new THREE.Group(), parts = {};
    // ствольная коробка: труба и короб под ней
    m.add(cylZ(0.021, 0.021, 0.27, M.paint, 0, 0.006, 0.025));
    m.add(extrude([[-0.11,-0.004],[0.16,-0.004],[0.16,-0.024],[0.13,-0.03],[-0.11,-0.03]], 0.034, 0.0012, M.paint));
    // штампованные рёбра и выемка на боку
    [-1, 1].forEach(s => {
      m.add(box(0.001, 0.007, 0.2, M.dark, s*0.0212, -0.012, 0.03));
      m.add(box(0.001, 0.004, 0.05, M.black, s*0.0214, 0.004, 0.11));
    });
    // крепления «лапы» для оптики сверху
    [-0.055, 0.04].forEach(z => { m.add(box(0.016, 0.006, 0.014, M.dark, 0, 0.029, z)); m.add(box(0.006, 0.004, 0.014, M.dark, 0, 0.034, z)); });
    // окно выброса гильз справа
    m.add(box(0.002, 0.009, 0.035, M.black, 0.021, 0.008, 0.075));
    // передняя трубка затворной рамки и рукоятка взведения слева
    m.add(cylZ(0.0115, 0.0115, 0.17, M.paint, 0, 0.018, 0.245));
    const ch = new THREE.Group(); ch.position.set(-0.012, 0.022, 0.28); m.add(ch);
    const rod = box(0.022, 0.004, 0.006, M.dark, -0.011, 0.004, 0); rod.rotation.z = 0.5; ch.add(rod);
    ch.add(mesh(new THREE.SphereGeometry(0.0045, 16, 12), M.poly, -0.021, 0.01, 0));
    parts.handle = ch;
    // цевьё: полимер, стройное, с канавками
    m.add(extrude([[0.17,0.012],[0.315,0.012],[0.322,0.004],[0.322,-0.02],[0.31,-0.034],[0.18,-0.036],[0.168,-0.026]], 0.042, 0.004, M.poly));
    for (let i = 0; i < 7; i++) [-1, 1].forEach(s => m.add(box(0.001, 0.003, 0.12, M.black, s*0.0252, 0.006 - i*0.0055, 0.245)));
    // ствол, три зацепа, дульный срез
    m.add(cylZ(0.0075, 0.0075, 0.07, M.steel, 0, 0, 0.35));
    for (let i = 0; i < 3; i++) { const a = i/3*Math.PI*2; m.add(box(0.004, 0.004, 0.012, M.steel, Math.cos(a)*0.009, Math.sin(a)*0.009, 0.375)); }
    m.add(cylZ(0.004, 0.004, 0.004, M.black, 0, 0, 0.386));
    // мушка: колпак-кольцо и столбик
    m.add(box(0.008, 0.012, 0.012, M.paint, 0, 0.034, 0.315));
    m.add(ringZ(0.0115, 0.0092, 0.01, M.paint, 0, SH, 0.316));
    m.add(box(0.0022, 0.012, 0.004, M.dark, 0, SH - 0.006, 0.316));
    // целик-барабан с диоптром
    m.add(box(0.016, 0.01, 0.018, M.paint, 0, 0.031, -0.07));
    m.add(ringZ(0.0125, 0.0068, 0.008, M.dark, 0, SH, -0.07));
    [-1, 1].forEach(s => { const c = mesh(alongX(new THREE.CylinderGeometry(0.0055, 0.0055, 0.005, 20)), M.dark, s*0.0145, SH - 0.004, -0.07); m.add(c); });
    // нижняя часть: спусковой механизм, рукоять, скоба
    m.add(extrude([[-0.085,-0.028],[0.03,-0.028],[0.03,-0.046],[-0.02,-0.05],[-0.085,-0.047]], 0.03, 0.002, M.poly));
    m.add(extrude([[-0.012,-0.044],[-0.046,-0.046],[-0.082,-0.135],[-0.07,-0.142],[-0.043,-0.138],[-0.03,-0.1],[-0.016,-0.07]], 0.032, 0.004, M.poly));
    for (let i = 0; i < 6; i++) [-1, 1].forEach(s => { const r = box(0.001, 0.003, 0.03, M.black, s*0.0202, -0.07 - i*0.011, -0.045 - i*0.004); r.rotation.x = -0.35; m.add(r); });
    const guard = mesh(new THREE.TorusGeometry(0.019, 0.003, 10, 30, Math.PI), M.poly, 0, -0.047, 0.007); guard.rotation.set(0, Math.PI/2, Math.PI); m.add(guard);
    const trig = box(0.004, 0.016, 0.004, M.dark, 0, -0.055, 0.004); trig.rotation.x = 0.25; m.add(trig);
    const sel = box(0.003, 0.004, 0.016, M.dark, -0.017, -0.035, -0.06); sel.rotation.x = 0.4; m.add(sel);
    // приёмник и изогнутый магазин
    m.add(box(0.03, 0.03, 0.05, M.paint, 0, -0.04, 0.072));
    const mag = new THREE.Group(); m.add(mag);
    mag.add(curvedMag([0.072, -0.052], 0.16, 0.034, 0.038, 0.25, 0.022, M.paint, true));
    parts.mag = mag;
    // складной приклад: две тяги
    [-1, 1].forEach(s => m.add(box(0.003, 0.006, 0.06, M.dark, s*0.016, -0.004, -0.14)));
    // детали: шпильки, кольцо цевья, торец трубки, защёлка магазина, антабки, сварные швы
    [[-0.075,-0.038],[0.02,-0.038]].forEach(([z,y]) => m.add(mesh(alongX(new THREE.CylinderGeometry(0.003, 0.003, 0.033, 14)), M.steelL, 0, y, z)));
    m.add(cylZ(0.0125, 0.0125, 0.004, M.dark, 0, 0.018, 0.329));
    m.add(ringZ(0.0225, 0.0195, 0.006, M.dark, 0, 0.006, 0.162));
    const pad = box(0.028, 0.004, 0.01, M.dark, 0, -0.049, 0.047); pad.rotation.x = 0.3; m.add(pad);
    m.add(mesh(alongX(new THREE.CylinderGeometry(0.0035, 0.0035, 0.036, 12)), M.dark, 0, -0.03, 0.1));
    const loop = mesh(new THREE.TorusGeometry(0.008, 0.0015, 8, 20), M.steelL, -0.022, 0.004, -0.095); loop.rotation.y = Math.PI/2; m.add(loop);
    [-1, 1].forEach(s => { m.add(box(0.0008, 0.0015, 0.26, M.steelL, s*0.0205, 0.0185, 0.025)); m.add(box(0.0006, 0.022, 0.0015, M.black, s*0.0175, -0.016, -0.03)); });
    for (let i = 0; i < 9; i++) m.add(box(0.0182, 0.0006, 0.0018, M.black, 0, 0.0305, 0.19 + i*0.012));   // насечка на трубке
    // точки
    const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0, 0.39); m.add(muzzle);
    const port = new THREE.Object3D(); port.position.set(0.024, 0.008, 0.075); m.add(port);
    return { group: m, SH, rearZ: -0.07, muzzle, port, ...parts, rate: 75, h0: 0.28, ht: 0, pt: 0.05 };
  }

  // ---------- АК-74 ----------
  function buildAK(){
    const SH = 0.046;
    const m = new THREE.Group(), parts = {};
    // ствольная коробка
    m.add(extrude([[-0.15,0.012],[0.13,0.012],[0.13,-0.03],[0.095,-0.038],[-0.15,-0.036]], 0.032, 0.0012, M.park));
    // крышка ствольной коробки с рёбрами
    const lid = mesh(alongZ(new THREE.CylinderGeometry(0.016, 0.016, 0.27, 28, 1, false, -Math.PI/2, Math.PI)), M.park, 0, 0.012, -0.005); m.add(lid);
    for (let i = 0; i < 3; i++) m.add(box(0.012, 0.004, 0.006, M.park, 0, 0.026, -0.08 + i*0.02));
    m.add(box(0.006, 0.004, 0.012, M.park, 0, 0.012, -0.142));   // кнопка-фиксатор крышки
    // заклёпки
    [[-0.12,-0.02],[0.11,-0.025],[0.08,-0.03],[-0.03,-0.03]].forEach(([z,y]) => [-1,1].forEach(s => m.add(mesh(new THREE.SphereGeometry(0.0022, 10, 8), M.steelL, s*0.0165, y, z))));
    // окно и рукоятка затвора справа
    m.add(box(0.002, 0.012, 0.06, M.black, 0.0165, 0.004, 0.03));
    const bolt = new THREE.Group(); bolt.position.set(0.019, 0.004, 0.07); m.add(bolt);
    bolt.add(box(0.012, 0.006, 0.012, M.steelL, 0.004, 0, 0));
    bolt.add(cylZ(0.0035, 0.0035, 0.01, M.steelL, 0.011, 0, 0.004));
    parts.handle = bolt;
    // флажок предохранителя справа
    const safety = extrude([[-0.09,-0.004],[0.08,-0.002],[0.08,-0.012],[-0.06,-0.016],[-0.09,-0.014]], 0.002, 0.0005, M.steelL);
    safety.position.x = 0.0175; m.add(safety);
    // колодка целика с прицельной планкой и прорезью
    m.add(box(0.026, 0.03, 0.07, M.park, 0, 0.004, 0.165));
    m.add(box(0.012, 0.004, 0.06, M.park, 0, 0.021, 0.168));
    m.add(box(0.004, 0.003, 0.004, M.steelL, 0.0065, 0.024, 0.18));   // хомутик
    [-1, 1].forEach(s => m.add(box(0.0125, 0.004, 0.003, M.dark, s*0.0085, SH - 0.0015, 0.137)));   // целик с прорезью
    m.add(box(0.03, 0.004, 0.003, M.dark, 0, SH - 0.0055, 0.137));
    m.add(box(0.005, 0.016, 0.003, M.dark, 0, SH - 0.015, 0.137));
    // газовая трубка и деревянные накладки
    m.add(extrude([[0.2,0.012],[0.36,0.012],[0.365,0.02],[0.358,0.034],[0.212,0.034],[0.2,0.026]], 0.028, 0.003, M.wood));
    m.add(extrude([[0.2,0.01],[0.365,0.01],[0.37,0.0],[0.365,-0.028],[0.35,-0.036],[0.215,-0.036],[0.2,-0.028]], 0.044, 0.005, M.wood));
    m.add(box(0.046, 0.05, 0.006, M.park, 0, -0.004, 0.2));   // упор цевья
    m.add(box(0.046, 0.05, 0.006, M.park, 0, -0.004, 0.368));
    // газовый блок, ствол, шомпол
    m.add(box(0.026, 0.044, 0.03, M.park, 0, 0.011, 0.39));
    m.add(cylZ(0.0085, 0.0085, 0.18, M.steel, 0, 0, 0.46));
    m.add(cylZ(0.003, 0.003, 0.16, M.steelL, 0, -0.014, 0.44));
    // основание мушки с «ушами» и столбиком
    m.add(box(0.02, 0.024, 0.026, M.park, 0, 0.004, 0.505));
    [-1, 1].forEach(s => m.add(box(0.0028, 0.038, 0.012, M.park, s*0.0085, 0.031, 0.505)));
    m.add(box(0.0024, 0.03, 0.0035, M.dark, 0, SH - 0.015, 0.505));
    // дульный тормоз
    m.add(cylZ(0.011, 0.011, 0.058, M.park, 0, 0, 0.55));
    [-1, 1].forEach(s => m.add(box(0.003, 0.012, 0.01, M.black, s*0.0105, 0, 0.545)));
    m.add(box(0.012, 0.003, 0.02, M.black, 0, 0.0105, 0.565));
    m.add(cylZ(0.0055, 0.0055, 0.003, M.black, 0, 0, 0.58));
    // рукоять и спусковая скоба
    m.add(extrude([[-0.075,-0.034],[-0.105,-0.034],[-0.14,-0.13],[-0.127,-0.14],[-0.1,-0.136],[-0.07,-0.06]], 0.03, 0.004, M.plum));
    const guard = mesh(new THREE.TorusGeometry(0.02, 0.0025, 8, 30, Math.PI), M.park, 0, -0.038, -0.04); guard.rotation.set(0, Math.PI/2, Math.PI); m.add(guard);
    const trig = box(0.004, 0.016, 0.004, M.dark, 0, -0.045, -0.045); trig.rotation.x = 0.25; m.add(trig);
    // рожок
    const mag = new THREE.Group(); m.add(mag);
    mag.add(box(0.03, 0.012, 0.06, M.plum, 0, -0.04, 0.065));
    mag.add(curvedMag([0.065, -0.042], 0.2, 0.06, 0.064, 0.7, 0.026, M.plum, true));
    parts.mag = mag;
    // приклад (за камерой виден только край)
    m.add(extrude([[-0.15,0.01],[-0.2,0.006],[-0.2,-0.045],[-0.15,-0.034]], 0.034, 0.004, M.plum));
    // детали: выштамповка над магазином, отверстия газовой трубки, антабка, риски прицела, переводчик
    [-1, 1].forEach(s => { const d = mesh(new THREE.SphereGeometry(0.006, 16, 10, 0, Math.PI*2, 0, Math.PI/2), M.park, s*0.0158, -0.022, 0.06); d.rotation.z = -s*Math.PI/2; d.scale.set(1, 0.35, 1.8); m.add(d); });
    for (let i = 0; i < 3; i++) [-1, 1].forEach(s => m.add(mesh(alongX(new THREE.CylinderGeometry(0.0018, 0.0018, 0.002, 10)), M.black, s*0.0145, 0.024, 0.215 + i*0.008)));
    m.add(box(0.03, 0.006, 0.012, M.park, 0, 0.021, 0.208));   // хомут газовой трубки
    const sw = mesh(new THREE.TorusGeometry(0.006, 0.0014, 8, 18), M.steelL, -0.011, 0.012, 0.505); sw.rotation.y = Math.PI/2; m.add(sw);
    for (let i = 0; i < 9; i++) m.add(box(0.0012, 0.0004, 0.0012, M.white, 0.0062, 0.0232, 0.143 + i*0.0055));
    for (let i = 0; i < 3; i++) m.add(box(0.0006, 0.006, 0.0015, M.black, 0.0179, -0.012, -0.075 + i*0.012));
    // нижнее цевьё: выемки под пальцы
    [-1, 1].forEach(s => m.add(box(0.0015, 0.004, 0.11, M.black, s*0.0245, -0.018, 0.285)));
    // дульный тормоз АК-74: косой срез и окна
    m.add(box(0.004, 0.006, 0.012, M.black, 0, -0.0095, 0.535));
    const cut = box(0.026, 0.01, 0.016, M.park, 0, 0.007, 0.578); cut.rotation.x = 0.6; m.add(cut);
    const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0, 0.585); m.add(muzzle);
    const port = new THREE.Object3D(); port.position.set(0.02, 0.006, 0.03); m.add(port);
    return { group: m, SH, rearZ: 0.137, muzzle, port, ...parts, rate: 100, h0: 0.07, ht: 0.03, pt: 0.08 };
  }

  // ---------- пистолет (полимерная рамка, стальной затвор) ----------
  function buildPistol(){
    const SH = 0.036;
    const m = new THREE.Group();
    const slide = new THREE.Group(); m.add(slide);
    slide.add(extrude([[-0.088,0.003],[0.092,0.003],[0.095,0.008],[0.095,0.026],[0.09,0.03],[-0.084,0.03],[-0.088,0.026]], 0.024, 0.0018, M.paint));
    for (let i = 0; i < 7; i++) [-1, 1].forEach(s => slide.add(box(0.0008, 0.02, 0.0016, M.black, s*0.0128, 0.016, -0.08 + i*0.004)));   // насечка затвора
    slide.add(box(0.002, 0.011, 0.034, M.black, 0.0125, 0.022, 0.02));          // окно выброса
    slide.add(box(0.014, 0.006, 0.03, M.steelL, 0.003, 0.026, 0.02));           // казённик ствола в окне
    slide.add(cylZ(0.0045, 0.0045, 0.004, M.black, 0, 0.012, 0.0965));          // канал ствола
    // прицелы с белыми точками
    [-1, 1].forEach(s => { slide.add(box(0.005, 0.007, 0.005, M.dark, s*0.0048, SH - 0.003, -0.078)); slide.add(box(0.0016, 0.0016, 0.0006, M.white, s*0.0048, SH - 0.0045, -0.0805)); });
    slide.add(box(0.003, 0.008, 0.004, M.dark, 0, SH - 0.004, 0.086));
    const dot = mesh(new THREE.CircleGeometry(0.0009, 12), M.white, 0, SH - 0.0035, 0.0838); dot.rotation.y = Math.PI; slide.add(dot);
    // рамка, планка, скоба, рукоять
    m.add(extrude([[-0.084,0.004],[0.09,0.004],[0.09,-0.012],[0.04,-0.018],[-0.084,-0.016]], 0.022, 0.0015, M.poly));
    [-1, 1].forEach(s => m.add(box(0.0015, 0.003, 0.03, M.black, s*0.0115, -0.008, 0.07)));
    m.add(extrude([[0.035,-0.016],[0.045,-0.016],[0.05,-0.04],[0.002,-0.046],[-0.004,-0.04],[-0.004,-0.03],[0.0,-0.03],[0.004,-0.039],[0.042,-0.036],[0.038,-0.018]], 0.012, 0.001, M.poly));
    const trig = box(0.005, 0.016, 0.004, M.dark, 0, -0.027, 0.016); trig.rotation.x = 0.3; m.add(trig);
    m.add(extrude([[-0.005,-0.014],[-0.07,-0.012],[-0.1,-0.112],[-0.092,-0.12],[-0.056,-0.118],[-0.04,-0.1],[-0.022,-0.05],[-0.004,-0.04]], 0.028, 0.004, M.stipple));
    m.add(box(0.008, 0.003, 0.007, M.dark, 0.012, -0.022, -0.005));             // кнопка магазина
    const mag = new THREE.Group(); m.add(mag);
    const plate = box(0.03, 0.007, 0.036, M.poly, 0, -0.122, -0.076); plate.rotation.x = -0.32; mag.add(plate);
    const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.012, 0.098); m.add(muzzle);
    const port = new THREE.Object3D(); port.position.set(0.015, 0.022, 0.02); m.add(port);
    return { group: m, SH, rearZ: -0.078, muzzle, port, mag, handle: slide, rate: 0, h0: 0, ht: 0.026, pt: 0.025 };
  }

  const guns = { mp5: buildMP5(), ak: buildAK(), pistol: buildPistol() };

  // иерархия: корень (стоит у прицела/бедра и смотрит в точку прицела) -> отдача -> модель
  const root = new THREE.Group(); camera.add(root);
  const kickG = new THREE.Group(); root.add(kickG);
  const holder = new THREE.Group(); kickG.add(holder);
  for (const k in guns) { const g = guns[k]; g.group.position.set(0, -g.SH, -g.rearZ); g.group.visible = false; holder.add(g.group); }
  let cur = "mp5", next = null;
  const setInitial = k => { guns[cur].group.visible = false; cur = k; next = null; guns[cur].group.visible = true; attachFlash && attachFlash(); }; guns[cur].group.visible = true;

  // вспышка
  const flashTex = flashTexture(), starTex = starTexture();
  const fA = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  const fB = new THREE.Sprite(new THREE.SpriteMaterial({ map: starTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, color: 0xffc070 }));
  const shotLight = new THREE.PointLight(0xffa040, 0, 0.8, 2);
  function attachFlash(){ const mz = guns[cur].muzzle; mz.add(fA); mz.add(fB); mz.add(shotLight); fB.position.z = 0.04; shotLight.position.z = 0.02; }
  attachFlash(); fA.visible = fB.visible = false;

  // гильзы
  const caseGeo = alongZ(new THREE.CylinderGeometry(0.0045, 0.0045, 0.02, 10));
  const casings = Array.from({ length: 14 }, () => { const c = new THREE.Mesh(caseGeo, M.brass); c.visible = false; camera.add(c); return { m: c, v: new THREE.Vector3(), r: new THREE.Vector3(), t: 0 }; });
  let caseI = 0;

  // ---------- состояние ----------
  let ads = 0, kickZ = 0, kickZV = 0, kickR = 0, kickRV = 0, kickYaw = 0, flashT = 0, reloadT = -1, reloadDur = 2.4, switchT = -1, handleT = 1, t0 = 0;
  const target = new THREE.Vector3(), ray = new THREE.Vector3(), tmp = new THREE.Vector3(), q = new THREE.Quaternion();
  let W = 1, H = 1;
  function resize(){
    W = innerWidth; H = innerHeight;
    renderer.setPixelRatio(Math.min(1.5, devicePixelRatio || 1));
    renderer.setSize(W, H, false);
    camera.aspect = W / H; camera.updateProjectionMatrix();
  }
  resize(); addEventListener("resize", resize);
  const ease = t => t < 0 ? 0 : t > 1 ? 1 : t*t*(3 - 2*t);
  const lerp = (a, b, t) => a + (b - a) * t;

  // направление луча через точку экрана (в пространстве камеры)
  function rayDir(sx, sy, out){
    out.set(sx / W * 2 - 1, -(sy / H * 2 - 1), 0.5).unproject(camera);
    camera.worldToLocal(out); return out.normalize();
  }

  function update(dt, st){
    t0 += dt;
    // прицеливание: приближение камеры и плавный переход
    ads = st.ads;
    camera.fov = ((self.__gunCfg || {}).fov || FOV) / lerp(1, ADS_ZOOM, ads); camera.updateProjectionMatrix();
    const g = guns[cur], c = Object.assign({}, CFG[cur], (self.__gunCfg || {})[cur] || {});
    rayDir(W/2 + st.aimX, H/2 + st.aimY, ray);
    // от бедра: справа снизу, ствол смотрит в точку прицела на 6 м
    const hip = tmp.set(c.x, c.y, c.z);
    const breathe = Math.sin(t0 * 1.6) * 0.0015;
    const adsPos = ray.clone().multiplyScalar(c.eye);
    root.position.set(lerp(hip.x, adsPos.x, ads), lerp(hip.y + breathe, adsPos.y, ads), lerp(hip.z, adsPos.z, ads));
    target.copy(ray).multiplyScalar(lerp(c.d || 6, 6, ads));
    root.lookAt(target);  // корень смотрит +Z в точку прицела (из локального пространства камеры)
    root.rotateZ(lerp(c.roll, 0, ads));
    root.scale.setScalar(c.s);

    // отдача: пружины
    kickZV += (-kickZ * 260 - kickZV * 24) * dt; kickZ += kickZV * dt;
    kickRV += (-kickR * 200 - kickRV * 20) * dt; kickR += kickRV * dt;
    kickYaw *= Math.pow(0.002, dt);
    kickG.position.z = -kickZ * 0.04;
    kickG.rotation.x = -kickR * lerp(0.12, 0.05, ads);
    kickG.rotation.y = kickYaw;

    // рукоятка затвора ходит при выстреле
    handleT = Math.min(1, handleT + dt / 0.06);
    if (g.handle) g.handle.position.z = g.h0 - Math.sin(handleT * Math.PI) * g.ht;

    // перезарядка: наклон, магазин вниз, новый вверх, затвор
    let roll = 0, tilt = 0, drop = 0, magY = 0, magVis = true, pull = 0;
    if (reloadT >= 0) {
      reloadT += dt; const t = reloadT / reloadDur;
      const k = Math.min(ease(t / 0.15), 1 - ease((t - 0.85) / 0.15));
      roll = 0.55 * k; tilt = 0.3 * k; drop = 0.03 * k;
      if (t > 0.15 && t < 0.42) { const u = (t - 0.15) / 0.27; magY = -0.3 * u * u; magVis = u < 0.85; }
      else if (t >= 0.42 && t < 0.62) { const u = ease((t - 0.42) / 0.2); magY = -0.18 * (1 - u); }
      else if (t >= 0.62 && t < 0.68) magY = 0.004 * Math.sin((t - 0.62) / 0.06 * Math.PI);
      if (t > 0.7 && t < 0.86) pull = Math.sin((t - 0.7) / 0.16 * Math.PI);
      if (t >= 1) reloadT = -1;
    }
    if (g.mag) { g.mag.position.y = magY; g.mag.visible = magVis; }
    if (g.handle && pull) g.handle.position.z = g.h0 - pull * g.pt;

    // смена оружия: опускаем, меняем модель, поднимаем
    let sw = 0;
    if (switchT >= 0) {
      switchT += dt;
      if (switchT < 0.22) sw = ease(switchT / 0.22);
      else {
        if (next) { guns[cur].group.visible = false; cur = next; next = null; guns[cur].group.visible = true; attachFlash(); }
        sw = 1 - ease((switchT - 0.22) / 0.25);
        if (switchT > 0.47) switchT = -1;
      }
    }
    holder.rotation.set(-tilt - sw * 0.9, 0, roll);
    holder.position.set(0, -drop - sw * 0.12, 0);

    // вспышка
    if (flashT > 0) {
      flashT -= dt; const k = Math.max(0, flashT / 0.045);
      fA.visible = fB.visible = k > 0; fA.material.opacity = fB.material.opacity = k;
      shotLight.intensity = 5 * k;
    } else { fA.visible = fB.visible = false; shotLight.intensity = 0; }

    // гильзы
    for (const cs of casings) if (cs.m.visible) {
      cs.t += dt; cs.v.y -= 6 * dt; cs.m.position.addScaledVector(cs.v, dt);
      cs.m.rotation.x += cs.r.x * dt; cs.m.rotation.y += cs.r.y * dt;
      if (cs.t > 0.6) cs.m.visible = false;
    }
    renderer.render(scene, camera);
  }

  function fire(strength = 1){
    kickZV += 7 * strength; kickRV += (cur === "ak" ? 7 : cur === "pistol" ? 10 : 5) * strength;
    kickYaw += (Math.random() - 0.5) * 0.02 * strength;
    flashT = 0.045; handleT = 0;
    const s = 0.06 + Math.random() * 0.05; fA.scale.set(s, s, 1); fA.material.rotation = Math.random() * Math.PI;
    const s2 = 0.05 + Math.random() * 0.05; fB.scale.set(s2, s2, 1); fB.material.rotation = Math.random() * Math.PI;
    // гильза вылетает вправо-вверх
    const cs = casings[caseI++ % casings.length];
    guns[cur].port.getWorldPosition(tmp); camera.worldToLocal(tmp); cs.m.position.copy(tmp);
    root.getWorldQuaternion(q);
    const side = guns[cur].loaded ? -1 : 1;
    cs.v.set(side * (0.9 + Math.random()*0.5), 0.7 + Math.random()*0.5, -0.1 - Math.random()*0.2).applyQuaternion(q);
    cs.r.set(20 + Math.random()*20, 10 + Math.random()*20, 0); cs.t = 0; cs.m.visible = true;
  }
  function reload(ms){ reloadDur = ms / 1000; reloadT = 0; }
  function switchTo(kind){ if (kind === cur && !next) return; next = kind; switchT = 0; reloadT = -1; }
  function muzzleScreen(){
    guns[cur].muzzle.getWorldPosition(tmp); tmp.project(camera);
    return { x: (tmp.x + 1) / 2 * W, y: (1 - tmp.y) / 2 * H };
  }
  // ---------- готовые модели: грузятся в фоне и заменяют собранные из примитивов ----------
  const loader = new GLTFLoader();
  function fromGltf(scene, d){
    const G = new THREE.Group(), pivot = new THREE.Group(); G.add(pivot); pivot.add(scene);
    const k = d.flip ? -1 : 1, P = (x, y, z) => new THREE.Vector3(k * x * d.s, y * d.s, k * z * d.s);
    scene.scale.setScalar(d.s); if (d.flip) scene.rotation.y = Math.PI;
    const R = P(0, d.R[0], d.R[1]), F = P(0, d.F[0], d.F[1]);
    scene.position.set(0, -R.y, -R.z);
    pivot.rotation.x = Math.atan2(F.y - R.y, F.z - R.z);   // линия прицела строго вдоль +Z
    (d.hide || []).forEach(n => { const o = scene.getObjectByName(n); if (o) o.visible = false; });
    scene.traverse(o => { if (o.isMesh) { o.frustumCulled = false; if (o.material) { o.material.envMapIntensity = 1; } } });
    G.updateMatrixWorld(true);
    const point = (x, y, z) => { const o = new THREE.Object3D(); o.position.set(x, y, z); scene.add(o); G.updateMatrixWorld(true); G.attach(o); o.scale.setScalar(1); o.quaternion.identity(); return o; };
    const group = re => {
      if (!re) return null;
      const g = new THREE.Group(); G.add(g); G.updateMatrixWorld(true);
      const hits = []; scene.traverse(o => { if (re.test(o.name)) hits.push(o); });
      hits.filter(o => { for (let p = o.parent; p; p = p.parent) if (hits.includes(p)) return false; return true; }).forEach(o => g.attach(o));
      return g;
    };
    return { group: G, SH: 0, rearZ: 0, muzzle: point(...d.muzzle), port: point(...d.port), mag: group(d.mag), handle: group(d.handle), h0: 0, ht: d.ht, pt: d.pt, loaded: true };
  }
  function loadModels(keys){
    return Promise.all(keys.map(key => new Promise(ok => {
      const d = MODELS[key]; if (!d || (guns[key] && guns[key].loaded)) return ok();
      loader.load(d.url + "?v=1", gl => {
        try {
          const g = fromGltf(gl.scene, d), old = guns[key];
          g.group.visible = false; holder.add(g.group);
          guns[key] = g;
          if (old) { holder.remove(old.group); }
          if (cur === key && !next) { g.group.visible = true; attachFlash(); }
        } catch (e) { console.error(e); }
        ok();
      }, undefined, () => ok());
    })));
  }

  return { update, fire, reload, switchTo, setInitial, muzzleScreen, loadModels, get current(){ return next || cur; }, zoom: () => lerp(1, ADS_ZOOM, ads) };
}

// ---------- текстуры ----------
function noiseCanvas(base, specks, size = 512){
  const c = document.createElement("canvas"); c.width = c.height = size; const g = c.getContext("2d");
  g.fillStyle = base; g.fillRect(0, 0, size, size);
  for (let i = 0; i < specks.n; i++) { g.fillStyle = specks.col(Math.random()); g.fillRect(Math.random()*size, Math.random()*size, 2, 2); }
  return { c, g };
}
// чёрная порошковая краска MP5 с потёртостями до металла
function paintCanvas(){
  const { c, g } = noiseCanvas("#1b1c1f", { n: 9000, col: v => `rgba(${v<.5?0:70},${v<.5?0:72},${v<.5?0:76},${Math.random()*0.12})` });
  for (let i = 0; i < 30; i++) { const x = Math.random()*512, y = Math.random()*512, r = 4 + Math.random()*18;
    const rg = g.createRadialGradient(x, y, 0, x, y, r); rg.addColorStop(0, "rgba(120,122,126,.28)"); rg.addColorStop(1, "rgba(120,122,126,0)");
    g.fillStyle = rg; g.beginPath(); g.arc(x, y, r, 0, Math.PI*2); g.fill(); }
  g.lineCap = "round";
  for (let i = 0; i < 90; i++) { const x = Math.random()*512, y = Math.random()*512, a = Math.random()*Math.PI, l = 5 + Math.random()*35;
    g.strokeStyle = `rgba(150,150,150,${0.05 + Math.random()*0.15})`; g.lineWidth = 0.6;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a)*l, y + Math.sin(a)*l); g.stroke(); }
  return c;
}
// фосфатированная сталь АК: серо-чёрная, зернистая, с потёртостями
function parkCanvas(){
  const { c, g } = noiseCanvas("#2a2c2f", { n: 16000, col: v => `rgba(${v<.5?8:95},${v<.5?9:98},${v<.5?10:100},${Math.random()*0.14})` });
  for (let i = 0; i < 45; i++) { const x = Math.random()*512, y = Math.random()*512, r = 5 + Math.random()*26;
    const rg = g.createRadialGradient(x, y, 0, x, y, r); rg.addColorStop(0, "rgba(140,140,136,.3)"); rg.addColorStop(1, "rgba(140,140,136,0)");
    g.fillStyle = rg; g.beginPath(); g.arc(x, y, r, 0, Math.PI*2); g.fill(); }
  for (let i = 0; i < 140; i++) { const x = Math.random()*512, y = Math.random()*512, a = Math.random()*Math.PI, l = 6 + Math.random()*50;
    g.strokeStyle = `rgba(185,185,180,${0.06 + Math.random()*0.18})`; g.lineWidth = 0.7;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a)*l, y + Math.sin(a)*l); g.stroke(); }
  return c;
}
// полимер: тёмный, мелкозернистый
function polyCanvas(){
  return noiseCanvas("#18191b", { n: 20000, col: v => `rgba(${v<.5?0:60},${v<.5?0:60},${v<.5?0:62},${Math.random()*0.18})` }).c;
}
// бакелит АК-74: сливовый, с прожилками
function bakeliteCanvas(){
  const { c, g } = noiseCanvas("#5e2614", { n: 9000, col: v => `rgba(${v<.5?40:150},${v<.5?10:60},${v<.5?4:30},${Math.random()*0.12})` });
  for (let i = 0; i < 40; i++) { g.strokeStyle = `rgba(${90+Math.random()*60|0},${30+Math.random()*20|0},10,${0.08+Math.random()*0.15})`; g.lineWidth = 2 + Math.random()*5;
    g.beginPath(); let y = Math.random()*512; g.moveTo(0, y); for (let x = 0; x <= 512; x += 32) { y += (Math.random()-.5)*30; g.lineTo(x, y); } g.stroke(); }
  return c;
}
function woodTexture(){
  const c = document.createElement("canvas"); c.width = c.height = 512;
  const g = c.getContext("2d");
  const grd = g.createLinearGradient(0, 0, 512, 512);
  grd.addColorStop(0, "#5c2a12"); grd.addColorStop(0.5, "#45200c"); grd.addColorStop(1, "#52250f");
  g.fillStyle = grd; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 110; i++) {
    g.strokeStyle = `rgba(${25+Math.random()*30|0},${8+Math.random()*10|0},0,${0.15+Math.random()*0.25})`;
    g.lineWidth = 1 + Math.random()*3; g.beginPath();
    let y = Math.random()*512; g.moveTo(0, y);
    for (let x = 0; x <= 512; x += 16) { y += (Math.random()-0.5)*5; g.lineTo(x, y + Math.sin(x/70 + i)*3); }
    g.stroke();
  }
  for (let i = 0; i < 25; i++) { const x = Math.random()*512, y = Math.random()*512, r = 6 + Math.random()*20;
    const rg = g.createRadialGradient(x, y, 0, x, y, r); rg.addColorStop(0, "rgba(30,12,4,.35)"); rg.addColorStop(1, "rgba(30,12,4,0)");
    g.fillStyle = rg; g.beginPath(); g.arc(x, y, r, 0, Math.PI*2); g.fill(); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(8, 8);
  return t;
}
// мелкое зерно для рельефа поверхности
function grainCanvas(){
  const c = document.createElement("canvas"); c.width = c.height = 256; const g = c.getContext("2d");
  const im = g.createImageData(256, 256);
  for (let i = 0; i < im.data.length; i += 4) { const v = 110 + Math.random() * 40 | 0; im.data[i] = im.data[i+1] = im.data[i+2] = v; im.data[i+3] = 255; }
  g.putImageData(im, 0, 0);
  return c;
}
function roughCanvas(){
  const c = document.createElement("canvas"); c.width = c.height = 256; const g = c.getContext("2d");
  g.fillStyle = "rgb(120,120,120)"; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4000; i++) { const v = 90 + Math.random()*90|0; g.fillStyle = `rgba(${v},${v},${v},.35)`; g.fillRect(Math.random()*256, Math.random()*256, 2, 2); }
  for (let i = 0; i < 25; i++) { const x = Math.random()*256, y = Math.random()*256, r = 5 + Math.random()*20;
    const rg = g.createRadialGradient(x, y, 0, x, y, r); rg.addColorStop(0, "rgba(70,70,70,.6)"); rg.addColorStop(1, "rgba(70,70,70,0)");
    g.fillStyle = rg; g.beginPath(); g.arc(x, y, r, 0, Math.PI*2); g.fill(); }
  return c;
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
