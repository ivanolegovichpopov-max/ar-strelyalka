// Самонастройка мира под камеру: сравниваем, как сдвигается картинка камеры, с тем, как повернулся телефон по датчику.
// Отсюда узнаём настоящий угол обзора камеры, задержку видео и ошибку поворота экрана — зомби держатся на месте.
import * as THREE from "./vendor/three/three.module.js";

const LAGS = []; for (let l = 0; l <= 200; l += 10) LAGS.push(l);
const W = 96;

// сдвиг картинки между двумя кадрами (серые массивы w×h): поиск по сетке, грубо и точно, с долей пикселя
export function estimateShift(a, b, w, h){
  const w2 = w >> 1, h2 = h >> 1, a2 = half(a, w, h), b2 = half(b, w, h);
  let best = search(a2, b2, w2, h2, 0, 0, 7, 6);
  if (!best) return null;
  const r = search(a, b, w, h, Math.round(best.dx * 2), Math.round(best.dy * 2), 2, 12);
  if (!r) return null;
  return r;
}
function half(a, w, h){
  const w2 = w >> 1, h2 = h >> 1, o = new Float32Array(w2 * h2);
  for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) {
    const i = 2 * y * w + 2 * x; o[y * w2 + x] = (a[i] + a[i + 1] + a[i + w] + a[i + w + 1]) * 0.25;
  }
  return o;
}
function search(a, b, w, h, cx, cy, R, M){
  // b сдвинута относительно a на (dx, dy): b(x+dx, y+dy) ≈ a(x, y)
  const n = 2 * R + 1, cost = new Float32Array(n * n);
  let min = Infinity, bi = -1, sum = 0;
  for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
    const dx = cx + i, dy = cy + j;
    let s = 0, c = 0;
    const x0 = Math.max(M, M - dx), x1 = Math.min(w - M, w - M - dx), y0 = Math.max(M, M - dy), y1 = Math.min(h - M, h - M - dy);
    if (x1 - x0 < 8 || y1 - y0 < 4) { cost[(j + R) * n + i + R] = Infinity; continue; }
    for (let y = y0; y < y1; y += 1) { const ra = y * w, rb = (y + dy) * w + dx; for (let x = x0; x < x1; x += 1) { s += Math.abs(a[ra + x] - b[rb + x]); } c += x1 - x0; }
    s /= c; cost[(j + R) * n + i + R] = s; sum += s;
    if (s < min) { min = s; bi = (j + R) * n + i + R; }
  }
  if (bi < 0) return null;
  const bx = bi % n, by = (bi / n) | 0;
  if (bx === 0 || by === 0 || bx === n - 1 || by === n - 1) return null;   // упёрлись в край поиска: слишком быстрое движение
  const c = k => cost[k];
  const fx = sub(c(bi - 1), min, c(bi + 1)), fy = sub(c(bi - n), min, c(bi + n));
  const mean = sum / (n * n);
  return { dx: cx + bx - R + fx, dy: cy + by - R + fy, conf: mean > 0 ? 1 - min / mean : 0, min };
}
function sub(l, m, r){ const d = l - 2 * m + r; return d > 1e-6 ? Math.max(-0.5, Math.min(0.5, 0.5 * (l - r) / d)) : 0; }

export function createTracker(video){
  const cv = document.createElement("canvas"), g = cv.getContext("2d", { willReadFrequently: true });
  let h = 54, prev = null, prevT = 0, lastVT = -1;
  const hist = [];                         // повороты телефона по датчику: { t, q }
  const S = LAGS.map(() => ({ xx: 0, xy: 0, yy: 0, mxpx: 0, mxpy: 0, mypx: 0, mypy: 0, mm: 0, n: 0 }));
  let samples = 0, lastShift = null;
  const divHist = [];                      // расхождение половинок кадра: >0 — картинка разъезжается (идём вперёд), <0 — сходится (назад)
  function crop(a, x0, cw){ const o = new Float32Array(cw * h); for (let y = 0; y < h; y++) for (let x = 0; x < cw; x++) o[y * cw + x] = a[y * W + x0 + x]; return o; }
  const st = { fovH: 0, lag: 70, roll: 0, coh: 0, ok: false, M: [1, 0, 0, 1], samples: 0 };
  const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), rv = new THREE.Vector3();

  function pushGyro(t, q){ hist.push({ t, q: q.clone() }); while (hist.length > 2 && hist[0].t < t - 1500) hist.shift(); }
  function qAt(t, out){
    if (!hist.length) return null;
    if (t <= hist[0].t) return out.copy(hist[0].q);
    for (let i = hist.length - 1; i > 0; i--) {
      if (hist[i - 1].t <= t) {
        const A = hist[i - 1], B = hist[i];
        if (t >= B.t) return out.copy(B.q);
        return out.slerpQuaternions(A.q, B.q, (t - A.t) / Math.max(1, B.t - A.t));
      }
    }
    return out.copy(hist[0].q);
  }
  // поворот между двумя моментами в осях камеры: x — наклон вверх, y — поворот влево
  function rot(t0, t1){
    if (!qAt(t0, qa) || !qAt(t1, qb)) return null;
    qa.invert().multiply(qb);
    if (qa.w < 0) { qa.x = -qa.x; qa.y = -qa.y; qa.z = -qa.z; qa.w = -qa.w; }
    const s = Math.sqrt(Math.max(0, 1 - qa.w * qa.w)), ang = 2 * Math.acos(Math.min(1, qa.w));
    if (s < 1e-6) return rv.set(0, 0, 0);
    return rv.set(qa.x / s * ang, qa.y / s * ang, qa.z / s * ang);
  }

  function grab(){
    const vw = video.videoWidth, vh = video.videoHeight;
    if (!vw || !vh) return null;
    h = Math.max(24, Math.round(W * vh / vw) & ~1);
    if (cv.width !== W || cv.height !== h) { cv.width = W; cv.height = h; prev = null; }
    g.drawImage(video, 0, 0, W, h);
    const d = g.getImageData(0, 0, W, h).data, o = new Float32Array(W * h);
    let m = 0;
    for (let i = 0, j = 0; i < o.length; i++, j += 4) { o[i] = d[j] * 0.3 + d[j + 1] * 0.59 + d[j + 2] * 0.11; m += o[i]; }
    m /= o.length; let v = 0;
    for (let i = 0; i < o.length; i++) { o[i] -= m; v += o[i] * o[i]; }
    o.tex = Math.sqrt(v / o.length);
    return o;
  }

  // вызывать каждый кадр игры; now — время показа (performance.now)
  function frame(now){
    if (video.readyState < 2 || video.currentTime === lastVT) return;
    lastVT = video.currentTime;
    let cur;
    try { cur = grab(); } catch (e) { return; }
    if (!cur) return;
    if (prev && hist.length > 4 && now - prevT < 120 && cur.tex > 6 && prev.tex > 6) {
      const r = estimateShift(prev, cur, W, h);
      lastShift = r;
      if (r && r.conf > 0.25) {
        add(r, prevT, now);
        const cw = W / 2, cx = Math.round(r.dx), cy = Math.round(r.dy);
        const L = search(crop(prev, 0, cw), crop(cur, 0, cw), cw, h, cx, cy, 3, 6), R = search(crop(prev, cw, cw), crop(cur, cw, cw), cw, h, cx, cy, 3, 6);
        if (L && R && L.conf > 0.2 && R.conf > 0.2) { divHist.push({ t: now, v: R.dx - L.dx }); while (divHist.length && divHist[0].t < now - 1500) divHist.shift(); }
      }
    }
    prev = cur; prevT = now;
  }
  function add(r, t0, t1){
    // сначала проверяем, есть ли вообще движение (по задержке по умолчанию)
    const r0 = rot(t0 - st.lag, t1 - st.lag);
    if (!r0) return;
    const pm = Math.hypot(r0.x, r0.y), mm = Math.hypot(r.dx, r.dy);
    if (pm < 0.003 && mm < 0.4) return;                  // телефон стоит: ничего не узнаём
    if (pm > 0.12 || mm > 20) return;                    // слишком резко: кадр смазан
    const decay = 0.997;
    LAGS.forEach((L, i) => {
      const v = rot(t0 - L, t1 - L); if (!v) return;
      const px = v.y, py = v.x, s = S[i];            // ожидаемый сдвиг: поворот влево — картинка вправо, наклон вверх — картинка вниз
      s.xx = s.xx * decay + px * px; s.yy = s.yy * decay + py * py; s.xy = s.xy * decay + px * py;
      s.mxpx = s.mxpx * decay + r.dx * px; s.mxpy = s.mxpy * decay + r.dx * py;
      s.mypx = s.mypx * decay + r.dy * px; s.mypy = s.mypy * decay + r.dy * py;
      s.mm = s.mm * decay + r.dx * r.dx + r.dy * r.dy; s.n = s.n * decay + 1;
    });
    samples++;
    solve();
  }
  function solve(){
    let bi = -1, bc = -1;
    S.forEach((s, i) => {
      const pp = s.xx + s.yy; if (pp < 1e-9 || s.mm < 1e-9) return;
      const cr = s.mxpx + s.mypy, ci = s.mypx - s.mxpy;  // Σ m·conj(p)
      const coh = (cr * cr + ci * ci) / (pp * s.mm);
      if (coh > bc) { bc = coh; bi = i; }
    });
    if (bi < 0) return;
    const s = S[bi], pp = s.xx + s.yy;
    const cr = (s.mxpx + s.mypy) / pp, ci = (s.mypx - s.mxpy) / pp;
    const f = Math.hypot(cr, ci) * 0.96, roll = Math.atan2(ci, cr);
    // полная матрица 2×2 (для проверки зеркальных ошибок)
    const det = s.xx * s.yy - s.xy * s.xy;
    if (det > 1e-12) {
      const ixx = s.yy / det, iyy = s.xx / det, ixy = -s.xy / det;
      st.M = [s.mxpx * ixx + s.mxpy * ixy, s.mxpx * ixy + s.mxpy * iyy, s.mypx * ixx + s.mypy * ixy, s.mypx * ixy + s.mypy * iyy];
    }
    st.coh = bc; st.samples = samples;
    const energy = pp;                                       // сколько поворота накоплено
    const ok = bc > 0.55 && energy > 0.02 && samples > 40;
    if (ok) {
      const fov = 2 * Math.atan((W / 2) / f) * 180 / Math.PI;
      if (fov > 35 && fov < 125) {
        st.fovH = st.fovH ? st.fovH + (fov - st.fovH) * 0.1 : fov;
        st.lag += (LAGS[bi] - st.lag) * 0.1;
        // поворот экрана ошибается на четверть оборота — поправляем только явные случаи
        const q4 = Math.round(roll / (Math.PI / 2));
        if (Math.abs(roll - q4 * Math.PI / 2) < 0.45 && bc > 0.65) st.roll = q4 * Math.PI / 2;
        st.ok = true;
      }
    }
    st.rawFov = 2 * Math.atan((W / 2) / Math.max(1e-3, f)) * 180 / Math.PI; st.rawLag = LAGS[bi]; st.rawRoll = roll * 180 / Math.PI;
  }
  function reset(){ S.forEach(s => { for (const k in s) s[k] = 0; }); samples = 0; st.ok = false; st.fovH = 0; st.roll = 0; st.lag = 70; prev = null; }
  // сумма расхождения за последние ms миллисекунд
  function divergence(ms){ const t0 = performance.now() - ms; let v = 0; for (const d of divHist) if (d.t >= t0) v += d.v; return v; }
  return { pushGyro, qAt, frame, reset, divergence, state: st, get lastShift(){ return lastShift; } };
}
