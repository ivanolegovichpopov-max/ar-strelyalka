// Руки в перчатках (models/hands.glb, "Hand With Gloves" by JUST, CC BY 4.0).
// Правая рука держит рукоять, левая — цевьё. Руки ставятся обратной кинематикой (плечо — локоть — кисть),
// пальцы сгибаются вокруг рукояти. При перезарядке левая рука берёт магазин, уносит его вниз, вставляет новый и дёргает затвор.
import * as THREE from "./vendor/three/three.module.js";

const V = (x, y, z) => new THREE.Vector3(x, y, z);

export function createHands(parent){
  const rig = new THREE.Group(); rig.rotation.y = Math.PI; rig.visible = false; parent.add(rig);
  let ready = false, arms = null;
  const sides = {};

  function setup(scene){
    rig.add(scene);
    scene.traverse(o => { if (o.isMesh) { o.frustumCulled = false; if (o.material) o.material.envMapIntensity = 0.8; } });
    const bone = n => scene.getObjectByName(n);
    rig.updateMatrixWorld(true);
    for (const s of ["R", "L"]) {
      const S = {
        upper: bone("upperarm_" + s), lower: bone("lowerarm_" + s), hand: bone("hand_" + s), pole: bone("elbow_IK_" + s),
        fingers: ["index", "middle", "ring", "pink"].map(f => ["", "_003", "_002", "_001"].map(k => bone(f + k + "_" + s)).filter(Boolean)),
        thumb: ["", "_002", "_001"].map(k => bone("thumb" + k + "_" + s)).filter(Boolean),
      };
      S.id = s; S.bindU = S.upper.quaternion.clone(); S.bindL = S.lower.quaternion.clone(); S.bindH = S.hand.quaternion.clone();
      const w = o => o.getWorldPosition(new THREE.Vector3());
      S.a = w(S.upper).distanceTo(w(S.lower)); S.b = w(S.lower).distanceTo(w(S.hand));
      // базис кисти в её собственных координатах: f — от запястья к костяшкам, l — от указательного к мизинцу
      const inv = new THREE.Matrix4().copy(S.hand.matrixWorld).invert();
      const loc = o => w(o).applyMatrix4(inv);
      const kIdx = loc(S.fingers[0][0]), kMid = loc(S.fingers[1][0]), kPink = loc(S.fingers[3][0]);
      const f = kMid.clone().normalize(), l = kPink.clone().sub(kIdx).normalize(), n = f.clone().cross(l).normalize(); l.copy(n.clone().cross(f));
      S.basis = new THREE.Matrix4().makeBasis(f, l, n);
      S.palm = kMid.length() * 0.55;   // от запястья до середины ладони (в единицах кости)
      // с какой стороны от базиса ладонь: большой палец лежит со стороны ладони (у левой и правой руки по-разному)
      S.pSign = loc(S.thumb[0] || S.fingers[0][0]).dot(n) >= 0 ? 1 : -1;
      sides[s] = S;
    }
    arms = scene; ready = true;
  }

  // ---------- обратная кинематика ----------
  const tA = V(0, 0, 0), tB = V(0, 0, 0), tC = V(0, 0, 0), tD = V(0, 0, 0), qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), qp = new THREE.Quaternion();
  function aimBone(b, child, from, to){   // повернуть кость так, чтобы направление from->child стало from->to (всё в мировых)
    child.getWorldPosition(tA); tB.subVectors(tA, from).normalize(); tC.subVectors(to, from).normalize();
    qa.setFromUnitVectors(tB, tC);
    b.getWorldQuaternion(qb); qb.premultiply(qa);
    b.parent.getWorldQuaternion(qp); b.quaternion.copy(qp.invert().multiply(qb));
    b.updateMatrixWorld(true);
  }
  function setWorldQuat(b, q){ b.parent.getWorldQuaternion(qp); b.quaternion.copy(qp.invert().multiply(q)); b.updateMatrixWorld(true); }
  const mT = new THREE.Matrix4(), tM = new THREE.Matrix4(), qH = new THREE.Quaternion();
  // поставить кисть: wrist — точка ладони, f/l — желаемые направления (мировые)
  function solve(S, palmPt, f, l){
    S.upper.quaternion.copy(S.bindU); S.lower.quaternion.copy(S.bindL); S.hand.quaternion.copy(S.bindH);
    S.upper.updateMatrixWorld(true);
    // ориентация кисти
    const n = f.clone().cross(l).normalize(); const l2 = n.clone().cross(f).normalize();
    mT.makeBasis(f, l2, n).multiply(tM.copy(S.basis).transpose());
    qH.setFromRotationMatrix(mT);
    // запястье — отступ от ладони назад вдоль f
    const sc = S.hand.getWorldScale(V(0, 0, 0)).x;
    const T = palmPt.clone().addScaledVector(f, -S.palm * sc).addScaledVector(n, -0.022 * S.pSign);
    const pU = S.upper.getWorldPosition(V(0, 0, 0)), pole = S.pole.getWorldPosition(V(0, 0, 0));
    const a = S.a, b = S.b;
    let d = T.distanceTo(pU); const dir = T.clone().sub(pU).normalize();
    d = Math.max(Math.abs(a - b) + 1e-3, Math.min(a + b - 1e-3, d));
    const cosA = (a * a + d * d - b * b) / (2 * a * d), sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
    const perp = pole.clone().sub(pU); perp.addScaledVector(dir, -perp.dot(dir)).normalize();
    const E = pU.clone().addScaledVector(dir, a * cosA).addScaledVector(perp, a * sinA);
    const Treach = pU.clone().addScaledVector(dir, d);
    aimBone(S.upper, S.lower, pU, E);
    aimBone(S.lower, S.hand, S.lower.getWorldPosition(V(0, 0, 0)), Treach);
    setWorldQuat(S.hand, qH);
    // пальцы: сгибаются вокруг рукояти по оси от указательного к мизинцу
    const ps = ((self.__hcfg || {})[S.id + 'sign']) ?? 1;
    curl(S, f, n.clone().multiplyScalar(ps), l2);
  }
  const curlAng = [0.45, 1.05, 0.95];
  function curl(S, f, palm, l){
    const ax = f.clone().cross(palm).normalize();   // поворот вокруг этой оси сгибает палец к ладони
    for (const ch of S.fingers) {
      let dirv = f.clone(), ang = 0;
      for (let i = 0; i < ch.length - 1; i++) {
        ang += curlAng[i] ?? 0.9;
        dirv = f.clone().applyAxisAngle(ax, ang);
        const p = ch[i].getWorldPosition(V(0, 0, 0));
        aimBone(ch[i], ch[i + 1], p, p.clone().add(dirv));
      }
    }
    if (S.thumb.length > 1) {   // большой палец обхватывает с другой стороны
      const tdir = f.clone().multiplyScalar(0.6).addScaledVector(l, -0.6).addScaledVector(palm, 0.45).normalize();
      for (let i = 0; i < S.thumb.length - 1; i++) { const p = S.thumb[i].getWorldPosition(V(0, 0, 0)); aimBone(S.thumb[i], S.thumb[i + 1], p, p.clone().add(tdir.clone().applyAxisAngle(ax, 0.3 * i))); }
    }
  }

  // ---------- оружие ----------
  // в группе оружия: +Z — вперёд, +Y — вверх, +X — влево. Точки хвата — объекты внутри группы.
  const W = new THREE.Matrix4(), wq = new THREE.Quaternion();
  function toWorldDir(g, v){ g.group.getWorldQuaternion(wq); return v.clone().applyQuaternion(wq).normalize(); }
  function update(g, st){
    if (!ready || !g || !g.hands) { rig.visible = false; return; }
    rig.visible = st.visible;
    if (!st.visible) return;
    const H = g.hands;
    // плечи держатся сзади-снизу от оружия: смещаем всю пару рук вместе с ним
    rig.position.copy(H.rigPos);
    rig.updateMatrixWorld(true);
    const P = o => o.getWorldPosition(V(0, 0, 0));
    // правая рука — на рукояти
    solve(sides.R, P(H.grip), toWorldDir(g, H.rf), toWorldDir(g, H.rl));
    // левая — на цевье, при перезарядке — к магазину, вниз вместе с ним, обратно и к затвору
    let lp = P(H.support), lf = toWorldDir(g, H.lf), ll = toWorldDir(g, H.ll);
    const t = st.reload;
    if (t >= 0) {
      const magPt = P(H.mag).add(toWorldDir(g, V(0, 1, 0)).multiplyScalar(st.magY));
      const mf = toWorldDir(g, V(-0.2, -0.3, 1)), ml = toWorldDir(g, V(0, -1, -0.3));   // ладонь обхватывает магазин сбоку
      const chPt = H.charge ? P(H.charge) : P(H.support);
      const ease = x => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
      const mix = (a, b, k) => a.clone().lerp(b, k);
      if (t < 0.15) { const k = ease(t / 0.15); lp = mix(lp, magPt, k); lf = mix(lf, mf, k).normalize(); ll = mix(ll, ml, k).normalize(); }
      else if (t < 0.66) { lp = magPt; lf = mf; ll = ml; }
      else if (t < 0.74) { const k = ease((t - 0.66) / 0.08); lp = mix(magPt, chPt, k); lf = mf; ll = ml; }
      else if (t < 0.86) { lp = chPt.add(toWorldDir(g, V(0, 0, -1)).multiplyScalar(0.05 * st.pull)); lf = mf; ll = ml; }
      else { const k = ease((t - 0.86) / 0.14); lp = mix(chPt, P(H.support), k); lf = mix(mf, lf, k).normalize(); ll = mix(ml, ll, k).normalize(); }
    }
    solve(sides.L, lp, lf, ll);
  }

  // точки хвата для модели оружия: группа G, точка в G-координатах -> объект
  function prepare(g, d, point, box){
    const s = d.hands || {};
    const grip = s.grip ? point(...s.grip) : null, support = s.support ? point(...s.support) : null, mag = s.mag ? point(...s.mag) : null;
    if (!grip) return;
    g.hands = {
      grip, support: support || grip, mag: mag || grip, charge: g.handle || null,
      rf: s.rf || V(0, -0.25, 1), rl: s.rl || V(0, -1, -0.35),
      lf: s.lf || V(-0.85, -0.5, 0.15), ll: s.ll || V(0, 0, -1),
      rigPos: V(0, 0, 0),
    };
    // плечи: середину рук в стойке ставим у середины между рукоятью и цевьём, чуть ниже и ближе к себе
    g.group.updateMatrixWorld(true);
    const mid = grip.position.clone().add(g.hands.support.position).multiplyScalar(0.5);
    g.hands.rigPos.set(mid.x, mid.y + (s.lift ?? 0.078), mid.z - (s.back ?? 0.305));
  }

  return { setup, update, prepare, get ready(){ return ready; } };
}
