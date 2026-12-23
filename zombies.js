// Зомби-режим: игрок стоит на месте и поворачивается с телефоном, зомби идут к нему со всех сторон.
// Мир — отдельная сцена three.js (weapons.world), камера мира поворачивается по гироскопу телефона.
import * as THREE from "./vendor/three/three.module.js";
import { GLTFLoader } from "./vendor/three/GLTFLoader.js";
import { MeshoptDecoder } from "./vendor/three/meshopt_decoder.module.js";
import { clone as cloneSkinned } from "./vendor/three/SkeletonUtils.js";

const WALK_SPEED = 0.258;   // скорость шага в анимации ходьбы, м/с

export function createZombies({ weapons, play, onAttack, onKill, onWave, onWaveClear }){
  const world = weapons.world, cam = weapons.worldCam;
  const root = new THREE.Group(); world.add(root);
  let base = null, clips = null, loading = null;
  const shadowTex = (() => { const c = document.createElement("canvas"); c.width = c.height = 64; const g = c.getContext("2d");
    const rg = g.createRadialGradient(32, 32, 0, 32, 32, 32); rg.addColorStop(0, "rgba(0,0,0,.55)"); rg.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = rg; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
  const shadowMat = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false });
  const shadowGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

  function load(){
    if (!loading) loading = new Promise(ok => {
      const L = new GLTFLoader(); L.setMeshoptDecoder(MeshoptDecoder);
      L.load("./models/zombie.glb?v=1", gl => {
        base = gl.scene;
        base.traverse(o => { if (o.isMesh) { o.frustumCulled = false; } });
        const get = re => gl.animations.find(a => re.test(a.name));
        const walk = get(/walk/i).clone();
        // ходьба на месте: убираем смещение бёдер вперёд, двигаем зомби сами
        for (const tr of walk.tracks) if (/hips.*\.position$/i.test(tr.name)) {
          const v = tr.values, x0 = v[0], z0 = v[2];
          for (let i = 0; i < v.length; i += 3) { v[i] = x0; v[i + 2] = z0; }
        }
        clips = { walk, attack: get(/skill/i), idle: get(/idle/i), roar: get(/spotted/i) };
        ok(true);
      }, undefined, () => ok(false));
    });
    return loading;
  }

  // ---------- гироскоп ----------
  let orient = null, gyroSeen = false;
  addEventListener("deviceorientation", e => { if (e.alpha != null) { orient = e; gyroSeen = true; } });
  const euler = new THREE.Euler(), qT = new THREE.Quaternion(), q1 = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5)), q0 = new THREE.Quaternion(), zee = new THREE.Vector3(0, 0, 1);
  const D = Math.PI / 180;
  function aim(dt){
    if (!orient) { cam.quaternion.identity(); return; }
    const so = ((screen.orientation && screen.orientation.angle) ?? window.orientation ?? 0) * D;
    euler.set(orient.beta * D, orient.alpha * D, -orient.gamma * D, "YXZ");
    qT.setFromEuler(euler).multiply(q1).multiply(q0.setFromAxisAngle(zee, -so));
    cam.quaternion.slerp(qT, Math.min(1, dt * 30));
  }
  async function requestGyro(){
    try { if (window.DeviceOrientationEvent && DeviceOrientationEvent.requestPermission) await DeviceOrientationEvent.requestPermission(); } catch (e) {}
  }

  // ---------- зомби ----------
  let list = [], wave = 0, toSpawn = 0, spawnT = 0, pause = 0, kills = 0, running = false, t = 0;
  // ворота: четыре постоянных места в пространстве вокруг игрока, откуда выходят зомби (спереди, справа, сзади, слева от начального взгляда)
  let gates = [];
  // на земле у ворот — тёмное пятно разрытой земли, чтобы было видно, откуда они лезут
  const holeTex = (() => { const c = document.createElement("canvas"); c.width = c.height = 128; const g = c.getContext("2d");
    const rg = g.createRadialGradient(64, 64, 4, 64, 64, 64); rg.addColorStop(0, "rgba(20,10,5,.85)"); rg.addColorStop(0.5, "rgba(45,28,15,.55)"); rg.addColorStop(1, "rgba(45,28,15,0)");
    g.fillStyle = rg; g.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(${60 + Math.random() * 40 | 0},${40 + Math.random() * 20 | 0},20,${0.3 + Math.random() * 0.4})`; const a = Math.random() * 6.28, r = 20 + Math.random() * 30; g.beginPath(); g.arc(64 + Math.cos(a) * r, 64 + Math.sin(a) * r, 2 + Math.random() * 5, 0, 6.28); g.fill(); }
    return new THREE.CanvasTexture(c); })();
  const holes = [0, 1, 2, 3].map(() => { const m = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 4.5).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: holeTex, transparent: true, depthWrite: false })); m.visible = false; root.add(m); return m; });
  function setGates(){
    cam.getWorldDirection(fwd); const y0 = Math.atan2(fwd.x, fwd.z);
    gates = [0, -Math.PI / 2, Math.PI, Math.PI / 2].map(o => y0 + o);
    showHoles();
  }
  function showHoles(){
    const n = !gyroSeen || wave <= 1 ? 1 : Math.min(4, wave);
    holes.forEach((h, i) => { h.visible = i < n && gates.length > 0; if (gates[i] != null) h.position.set(Math.sin(gates[i]) * 11, 0.02, Math.cos(gates[i]) * 11); });
  }
  const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3(), fwd = new THREE.Vector3();

  function spawn(){
    const z = cloneSkinned(base);
    const g = new THREE.Group(); g.add(z); root.add(g);
    const sh = new THREE.Mesh(shadowGeo, shadowMat); sh.scale.set(0.9, 1, 0.9); sh.position.y = 0.01; g.add(sh);
    // откуда: из ворот. Первая волна — только из передних, дальше — из всех (без гироскопа — только спереди)
    if (!gates.length) setGates();
    const n = !gyroSeen || wave === 1 ? 1 : Math.min(4, wave);
    const gi = Math.random() * n | 0, side = (Math.random() * 2 - 1) * 1.6, r = 10 + Math.random() * 2;
    const a = gates[gi];
    g.position.set(Math.sin(a) * r + Math.cos(a) * side, -1.8, Math.cos(a) * r - Math.sin(a) * side);
    const mixer = new THREE.AnimationMixer(z);
    const act = k => mixer.clipAction(clips[k]);
    const speed = Math.min(2.1, 0.55 + 0.13 * wave) * (0.85 + Math.random() * 0.3);
    const w = act("walk"); w.timeScale = speed / WALK_SPEED * 0.9; w.time = Math.random() * clips.walk.duration; w.play();
    let head = null, neck = null, hips = null;
    z.traverse(o => { if (o.isBone) { if (!head && /head/i.test(o.name) && !/top|end/i.test(o.name)) head = o; if (!neck && /neck/i.test(o.name)) neck = o; if (!hips && /hips/i.test(o.name)) hips = o; } });
    list.push({ g, z, mixer, act, speed, hp: 100, state: "rise", rise: 0, gate: gi, hold: 0, nextGroan: 1 + Math.random() * 4, nextHit: 0, head, neck, hips, dieT: 0 });
  }
  function kill(Z){
    Z.state = "dead"; Z.dieT = 0; Z.mixer.timeScale = 0.25;
    play(Math.random() < 0.5 ? "z_death1" : "z_death2", 0.9);
    kills++; onKill && onKill(kills);
  }
  function startWave(n){
    wave = n; toSpawn = 5 + 3 * n; spawnT = 0.5; pause = 0;
    if (gates.length) showHoles();
    onWave && onWave(n);
  }

  function update(dt){
    aim(dt);
    if (!running || !base || wave === 0) return;
    t += dt;
    if (pause > 0) { pause -= dt; if (pause <= 0) startWave(wave + 1); }
    const aliveN = list.filter(z => z.state !== "dead").length;
    if (toSpawn > 0 && pause <= 0) {
      spawnT -= dt;
      if (spawnT <= 0 && aliveN < Math.min(12, 3 + wave)) { spawn(); toSpawn--; spawnT = Math.max(0.7, 2.6 - 0.2 * wave) * (0.7 + Math.random() * 0.6); }
    } else if (toSpawn === 0 && aliveN === 0 && pause <= 0) { pause = 4; onWaveClear && onWaveClear(wave); }

    for (const Z of list) {
      Z.mixer.update(dt);
      const p = Z.g.position, d = Math.hypot(p.x, p.z);
      if (Z.state === "dead") {
        Z.dieT += dt;
        const k = Math.min(1, Z.dieT / 0.55);
        Z.z.rotation.x = -k * k * Math.PI / 2 * 0.95;          // падает на спину
        Z.z.position.y = k * 0.12;
        if (Z.dieT > 2.2) Z.g.position.y = -(Z.dieT - 2.2) * 0.6;   // уходит под землю
        continue;
      }
      Z.g.lookAt(0, Z.g.position.y, 0);
      if (Z.state === "rise") {   // вылезает из-под земли
        Z.rise += dt; Z.g.position.y = Math.min(0, -1.8 + Z.rise * 1.5);
        if (Z.g.position.y >= 0) Z.state = "walk";
        continue;
      }
      if (Z.hold > 0) { Z.hold -= dt; p.addScaledVector(tmp.set(p.x, 0, p.z).normalize(), dt * 1.0); continue; }
      if (d > 1.2) {
        if (Z.state !== "walk") { Z.state = "walk"; Z.act("attack").fadeOut(0.2); Z.act("walk").reset().fadeIn(0.2).play(); }
        p.addScaledVector(tmp.set(-p.x, 0, -p.z).normalize(), Math.min(d - 1.1, Z.speed * dt));
      } else {
        if (Z.state !== "attack") { Z.state = "attack"; Z.act("walk").fadeOut(0.2); const a = Z.act("attack"); a.reset(); a.timeScale = 1.3; a.fadeIn(0.2).play(); Z.nextHit = 0.6; }
        Z.nextHit -= dt;
        if (Z.nextHit <= 0) { Z.nextHit = 1.35; play(Math.random() < 0.5 ? "z_attack1" : "z_attack2", 1); onAttack && onAttack(26); }
      }
      Z.nextGroan -= dt;
      if (Z.nextGroan <= 0) { Z.nextGroan = 3 + Math.random() * 5; play("z_groan" + (1 + (Math.random() * 4 | 0)), Math.min(1, 2.2 / Math.max(1, d))); }
    }
    list = list.filter(Z => { if (Z.state === "dead" && Z.dieT > 3.2) { root.remove(Z.g); return false; } return true; });
  }

  // выстрел: луч из камеры мира через точку экрана; голова — шар у кости головы, тело — отрезок от таза до шеи
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), A = new THREE.Vector3(), B = new THREE.Vector3(), H = new THREE.Vector3();
  function segDist(o, dir, a, b){   // кратчайшее расстояние между лучом и отрезком, и расстояние вдоль луча
    const u = dir, v = tmp.subVectors(b, a), w = tmp2.subVectors(o, a);
    const aa = u.dot(u), bb = u.dot(v), cc = v.dot(v), dd = u.dot(w), ee = v.dot(w), D2 = aa * cc - bb * bb;
    let sc, tc;
    if (D2 < 1e-8) { sc = 0; tc = bb > cc ? dd / bb : ee / cc; } else { sc = (bb * ee - cc * dd) / D2; tc = (aa * ee - bb * dd) / D2; }
    tc = Math.max(0, Math.min(1, tc)); sc = Math.max(0, (bb * tc - dd) / aa);
    const pr = o.clone().addScaledVector(u, sc), pb = a.clone().addScaledVector(v, tc);
    return { d: pr.distanceTo(pb), along: sc };
  }
  function shoot(sx, sy){
    ndc.set(sx / innerWidth * 2 - 1, -(sy / innerHeight * 2 - 1));
    cam.updateMatrixWorld(); ray.setFromCamera(ndc, cam);
    const o = ray.ray.origin, dir = ray.ray.direction;
    let best = null;
    for (const Z of list) {
      if (Z.state === "dead") continue;
      Z.g.updateMatrixWorld(true);
      if (Z.head) Z.head.getWorldPosition(H); else H.copy(Z.g.position).setY(1.55);
      H.y += 0.06;
      const hs = segDist(o, dir, H, H.clone().add(new THREE.Vector3(0, 0.001, 0)));
      if (hs.d < 0.15 && (!best || hs.along < best.along)) { best = { Z, part: "head", along: hs.along }; continue; }
      if (Z.hips) Z.hips.getWorldPosition(A); else A.copy(Z.g.position).setY(0.95);
      if (Z.neck) Z.neck.getWorldPosition(B); else B.copy(Z.g.position).setY(1.45);
      A.y -= 0.15;
      const bs = segDist(o, dir, A, B);
      if (bs.d < 0.24 && (!best || bs.along < best.along)) { best = { Z, part: "body", along: bs.along }; continue; }
      // ноги
      const F = Z.g.position.clone().setY(0.1);
      const ls = segDist(o, dir, F, A);
      if (ls.d < 0.16 && (!best || ls.along < best.along)) best = { Z, part: "body", along: ls.along };
    }
    return best;
  }
  function damage(hit, dmg){
    const Z = hit.Z; if (Z.state === "dead") return false;
    Z.hp -= dmg; Z.hold = Math.max(Z.hold, 0.18);
    if (Z.hp <= 0) { kill(Z); return true; }
    return false;
  }

  // стрелки у краёв экрана: где зомби, которых не видно
  function drawArrows(ctx){
    if (!running) return;
    const w = innerWidth, h = innerHeight, cx = w / 2, cy = h / 2;
    cam.updateMatrixWorld();
    for (const Z of list) {
      if (Z.state === "dead") continue;
      const p = tmp.copy(Z.g.position).setY(1.2).applyMatrix4(cam.matrixWorldInverse);
      const d = Math.hypot(Z.g.position.x, Z.g.position.z);
      if (p.z < 0) { const s = tmp2.copy(p).applyMatrix4(cam.projectionMatrix); if (Math.abs(s.x) < 0.92 && Math.abs(s.y) < 0.92) continue; }
      let ang = Math.atan2(-p.y, p.x); if (Math.hypot(p.x, p.y) < 0.05) ang = Math.PI / 2;
      const rx = cx - 34, ry = cy - 34, x = cx + Math.cos(ang) * rx, y = cy + Math.sin(ang) * ry;
      const a = Math.max(0.35, Math.min(1, 3 / d));
      ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
      ctx.fillStyle = `rgba(226,56,43,${a})`; ctx.strokeStyle = `rgba(0,0,0,${a * 0.6})`; ctx.lineWidth = 2;
      const s = 10 + 10 * Math.min(1, 4 / d);
      ctx.beginPath(); ctx.moveTo(s, 0); ctx.lineTo(-s * 0.6, -s * 0.75); ctx.lineTo(-s * 0.25, 0); ctx.lineTo(-s * 0.6, s * 0.75); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
  }

  function clear(){ for (const Z of list) root.remove(Z.g); list = []; holes.forEach(h => h.visible = false); }
  function start(){ clear(); kills = 0; t = 0; running = true; gates = []; startWave(1); }
  function stop(){ running = false; wave = 0; toSpawn = 0; pause = 0; clear(); }

  return { load, requestGyro, update, shoot, damage, drawArrows, start, stop, clear,
    get list(){ return list; }, get gates(){ return gates; }, get wave(){ return wave; }, get kills(){ return kills; }, get gyro(){ return gyroSeen; }, set running(v){ running = v; }, get running(){ return running; } };
}
