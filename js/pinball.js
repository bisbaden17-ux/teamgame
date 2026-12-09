// 팀 핀볼: 긴 코스(6구간), 최후의 생존자 방식
// 물리 계산은 관리자 화면에서만 하고, 학생 화면은 받은 공 위치로 같은 코스를 그립니다.
export const W = 640;
const G = 900, MAXV = 900, H_STEP = 1 / 240;

// ---------- 코스 (항상 같은 모양이라 양쪽 화면이 똑같이 그림) ----------
export const C = (() => {
  const circles = [], segs = [], spinners = [], movers = [], sections = [];
  const peg = (x, y) => circles.push({ x, y, r: 6, e: 0.55, kind: "peg" });
  const bumper = (x, y, r) => circles.push({ x, y, r: r || 26, e: 1, kind: "bumper" });
  const seg = (x1, y1, x2, y2) => segs.push({ x1, y1, x2, y2, t: 5, e: 0.4 });
  let sid = 0;
  const spin = (x, y, len, w, arms) => spinners.push({ x, y, len, w, a0: (sid++ * 1.37) % Math.PI, arms: arms || 1, t: 6 });

  sections.push({ y: 230, name: "못 밭" });
  for (let r = 0; r < 10; r++) { const off = r % 2 ? 64 : 32; for (let x = off; x <= W - 30; x += 64) peg(x, 270 + r * 58); }

  sections.push({ y: 860, name: "지그재그" });
  for (let i = 0; i < 4; i++) {
    const y = 900 + i * 170;
    if (i % 2 === 0) { seg(0, y, 430, y + 90); bumper(545, y + 70, 20); }
    else { seg(W, y, 210, y + 90); bumper(95, y + 70, 20); }
  }

  sections.push({ y: 1560, name: "회전 막대" });
  [110, 320, 530].forEach((x, i) => spin(x, 1640, 80, (i % 2 ? -1 : 1) * 2.3));
  [215, 425].forEach((x, i) => spin(x, 1830, 85, (i % 2 ? 1 : -1) * 2.6));
  [110, 320, 530].forEach((x, i) => spin(x, 2020, 80, (i % 2 ? 1 : -1) * 2.0));

  sections.push({ y: 2120, name: "범퍼 존" });
  for (let r = 0; r < 5; r++) { const y = 2200 + r * 110; (r % 2 ? [220, 420] : [120, 320, 520]).forEach((x) => bumper(x, y, 26)); }

  sections.push({ y: 2740, name: "움직이는 벽" });
  seg(0, 2780, 240, 2920); seg(W, 2780, 400, 2920);
  movers.push({ type: "bar", bx: 320, y: 3010, amp: 180, f: 1.5, ph: 0, half: 60, t: 6 });
  for (let r = 0; r < 3; r++) for (let x = 64; x < W; x += 128)
    movers.push({ type: "dot", bx: x + (r % 2 ? 64 : 0) - 32, y: 3110 + r * 80, amp: 42, f: 2 + r * 0.4, ph: r * 1.3, r: 10 });

  sections.push({ y: 3340, name: "마지막 관문" });
  for (let r = 0; r < 5; r++) { const off = r % 2 ? 64 : 32; for (let x = off; x <= W - 30; x += 64) peg(x, 3380 + r * 56); }
  spin(320, 3790, 130, 1.5, 2);
  bumper(60, 3790, 24); bumper(580, 3790, 24);
  seg(0, 3950, 280, 4110); seg(W, 3950, 360, 4110);
  spin(320, 4035, 48, -3.2);
  seg(280, 4110, 280, 4180); seg(360, 4110, 360, 4180);
  return { circles, segs, spinners, movers, sections, goalY: 4180 };
})();

const spinA = (s, t) => s.a0 + s.w * t;
const moverX = (m, t) => m.bx + m.amp * Math.sin(t * m.f + m.ph);
const moverVX = (m, t) => m.amp * m.f * Math.cos(t * m.f + m.ph);

// ---------- 물리 ----------
export function createSim(entries) {
  const n = entries.length;
  const r = n <= 30 ? 12 : 10;
  const gap = 2 * r + 8, cols = Math.floor((W - 60) / gap);
  const slots = entries.map((_, i) => i).sort(() => Math.random() - 0.5);
  const balls = entries.map((e, i) => {
    const s = slots[i], row = Math.floor(s / cols), col = s % cols;
    const inRow = Math.min(cols, n - row * cols);
    return { ...e, r, x: W / 2 + (col - (inRow - 1) / 2) * gap + (Math.random() - 0.5) * 4, y: 170 - row * gap,
      vx: (Math.random() - 0.5) * 120, vy: 0, alive: true, outAt: null, chkX: 0, chkY: 0 };
  });
  return { balls, t: 0, out: [], acc: 0, stuckT: 0 };
}

function hitCircle(b, ox, oy, or, e, ovx, kick) {
  const dx = b.x - ox, dy = b.y - oy, rr = b.r + or, d2 = dx * dx + dy * dy;
  if (d2 >= rr * rr) return false;
  const d = Math.sqrt(d2);
  const nx = d < 1e-6 ? 0 : dx / d, ny = d < 1e-6 ? -1 : dy / d;
  b.x = ox + nx * rr; b.y = oy + ny * rr;
  const vn = (b.vx - ovx) * nx + b.vy * ny;
  if (vn < 0) { b.vx -= (1 + e) * vn * nx; b.vy -= (1 + e) * vn * ny; b.vx += (Math.random() - 0.5) * 24; }
  if (kick) {
    const out = b.vx * nx + b.vy * ny;
    if (out < kick) { b.vx += (kick - out) * nx; b.vy += (kick - out) * ny; }
    const a = (Math.random() - 0.5) * 0.5, c = Math.cos(a), s = Math.sin(a);
    const vx = b.vx * c - b.vy * s, vy = b.vx * s + b.vy * c; b.vx = vx; b.vy = vy;
  }
  return true;
}

function hitSeg(b, x1, y1, x2, y2, t, e, cx, cy, w, svx) {
  const ex = x2 - x1, ey = y2 - y1;
  let u = ((b.x - x1) * ex + (b.y - y1) * ey) / (ex * ex + ey * ey);
  u = u < 0 ? 0 : u > 1 ? 1 : u;
  const px = x1 + ex * u, py = y1 + ey * u, dx = b.x - px, dy = b.y - py, rr = b.r + t, d2 = dx * dx + dy * dy;
  if (d2 >= rr * rr) return;
  const d = Math.sqrt(d2);
  const nx = d < 1e-6 ? 0 : dx / d, ny = d < 1e-6 ? -1 : dy / d;
  b.x = px + nx * rr; b.y = py + ny * rr;
  let sx = svx || 0, sy = 0;
  if (w) { sx = -w * (py - cy); sy = w * (px - cx); }
  const vn = (b.vx - sx) * nx + (b.vy - sy) * ny;
  if (vn < 0) { b.vx -= (1 + e) * vn * nx; b.vy -= (1 + e) * vn * ny; }
}

function tick(sim, h, onOut) {
  sim.t += h;
  const t = sim.t;
  const live = sim.balls.filter((b) => b.alive);
  for (const b of live) {
    b.vy += G * h;
    const sp = Math.hypot(b.vx, b.vy);
    if (sp > MAXV) { b.vx *= MAXV / sp; b.vy *= MAXV / sp; }
    b.x += b.vx * h; b.y += b.vy * h;
    for (const c of C.circles) { const dy = b.y - c.y; if (dy > 45 || dy < -45) continue; hitCircle(b, c.x, c.y, c.r, c.e, 0, c.kind === "bumper" ? 420 : 0); }
    for (const s of C.segs) { if (b.y < Math.min(s.y1, s.y2) - 30 || b.y > Math.max(s.y1, s.y2) + 30) continue; hitSeg(b, s.x1, s.y1, s.x2, s.y2, s.t, s.e); }
    for (const s of C.spinners) {
      const dy = b.y - s.y; if (dy > s.len + 30 || dy < -s.len - 30) continue;
      for (let k = 0; k < s.arms; k++) {
        const a = spinA(s, t) + k * Math.PI / 2, cx = Math.cos(a) * s.len, cy = Math.sin(a) * s.len;
        hitSeg(b, s.x - cx, s.y - cy, s.x + cx, s.y + cy, s.t, 0.5, s.x, s.y, s.w);
      }
    }
    for (const m of C.movers) {
      const dy = b.y - m.y; if (dy > 40 || dy < -40) continue;
      const mx = moverX(m, t), mvx = moverVX(m, t);
      if (m.type === "bar") hitSeg(b, mx - m.half, m.y, mx + m.half, m.y, m.t, 0.5, 0, 0, 0, mvx);
      else hitCircle(b, mx, m.y, m.r, 0.6, mvx, 0);
    }
    if (b.x < b.r) { b.x = b.r; if (b.vx < 0) b.vx = -b.vx * 0.6; }
    else if (b.x > W - b.r) { b.x = W - b.r; if (b.vx > 0) b.vx = -b.vx * 0.6; }
  }
  for (let i = 0; i < live.length; i++) {
    const a = live[i];
    for (let j = i + 1; j < live.length; j++) {
      const b = live[j], dy = b.y - a.y, rr = a.r + b.r;
      if (dy > rr || dy < -rr) continue;
      const dx = b.x - a.x, d2 = dx * dx + dy * dy;
      if (d2 >= rr * rr || d2 < 1e-9) continue;
      const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, pen = (rr - d) / 2;
      a.x -= nx * pen; a.y -= ny * pen; b.x += nx * pen; b.y += ny * pen;
      const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (vn < 0) { const imp = -1.8 * vn / 2; a.vx -= imp * nx; a.vy -= imp * ny; b.vx += imp * nx; b.vy += imp * ny; }
    }
  }
  for (const b of live) {
    if (b.y > C.goalY && sim.balls.filter((x) => x.alive).length > 1) {
      b.alive = false; b.outAt = sim.t; sim.out.push(b);
      onOut && onOut(b);
    }
  }
}

// 끼인 공 구출
function unstick(sim, dt) {
  sim.stuckT += dt; if (sim.stuckT < 1.5) return; sim.stuckT = 0;
  for (const b of sim.balls) {
    if (!b.alive) continue;
    if (Math.hypot(b.x - b.chkX, b.y - b.chkY) < 8) { b.vx += (Math.random() - 0.5) * 500; b.vy -= 200 + Math.random() * 200; }
    b.chkX = b.x; b.chkY = b.y;
  }
}

// dt: 실제 흐른 시간, slow: 슬로모션 배율
export function step(sim, dt, onOut, slow = 1) {
  sim.acc += Math.min(dt, 0.05) * slow;
  let guard = 0;
  while (sim.acc >= H_STEP && guard++ < 40) { tick(sim, H_STEP, onOut); sim.acc -= H_STEP; }
  unstick(sim, dt * slow);
}

// 튕기기: 내 공을 위로 힘껏 띄움
export function bump(sim, id) {
  const b = sim.balls.find((x) => x.id === id && x.alive);
  if (!b) return false;
  b.vy = -820; b.vx = (Math.random() - 0.5) * 360;
  return true;
}

// 꼴찌(가장 위에 있는) 공
export const lastBall = (balls) => balls.filter((b) => b && b.alive).reduce((m, b) => (!m || b.y < m.y ? b : m), null);

// 전송용: "x,y;x,y;..." (탈락한 공은 빈칸)
export const encode = (sim) => sim.balls.map((b) => (b.alive ? `${Math.round(b.x)},${Math.round(b.y)}` : "")).join(";");
export const decode = (str) => String(str || "").split(";").map((s) => { if (!s) return null; const [x, y] = s.split(",").map(Number); return { x, y }; });

// ---------- 카메라 ----------
export const makeCam = () => ({ x: W / 2, y: 120, zoom: 1 });
export function follow(cam, target, dt, zoom = 1) {
  const k = Math.min(1, dt * 4);
  if (target) { cam.y += (target.y - cam.y) * k; cam.x += (target.x - cam.x) * k; }
  cam.zoom += (zoom - cam.zoom) * Math.min(1, dt * 3);
}

// ---------- 그리기 ----------
// balls: [{x,y,r,name,color,alive,me}], opts.focus: 강조할 공, opts.dpr: 화면 배율
export function draw(ctx, cw, ch, balls, t, cam, opts = {}) {
  const dpr = opts.dpr || 1, vw = cw / dpr, vh = ch / dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const bg = ctx.createLinearGradient(0, 0, 0, vh);
  bg.addColorStop(0, "#141a4a"); bg.addColorStop(1, "#0a0d28");
  ctx.fillStyle = bg; ctx.fillRect(0, 0, vw, vh);
  const sc = Math.min(vw / W, vh / (opts.viewH || 720)) * cam.zoom;
  const viewH = vh / sc;
  const camY = Math.min(cam.y, C.goalY + 150 - viewH * 0.55);
  const top = camY - viewH * 0.45;
  const ox = W * sc <= vw ? (vw - W * sc) / 2 : Math.max(vw - W * sc, Math.min(0, vw / 2 - cam.x * sc));
  const vy0 = top - 60, vy1 = top + viewH + 60;
  ctx.save();
  ctx.translate(ox, -top * sc); ctx.scale(sc, sc);
  ctx.fillStyle = "#1b2260"; ctx.fillRect(0, vy0, W, vy1 - vy0);
  ctx.font = '800 15px "Malgun Gothic",sans-serif'; ctx.textAlign = "center";
  C.sections.forEach((s, i) => {
    if (s.y < vy0 - 40 || s.y > vy1) return;
    ctx.fillStyle = "rgba(255,255,255,.06)"; ctx.fillRect(0, s.y - 14, W, 24);
    ctx.fillStyle = "rgba(255,255,255,.4)"; ctx.fillText(`${i + 1}구간 · ${s.name}`, W / 2, s.y + 3);
  });
  ctx.fillStyle = "#4fe3ff"; ctx.fillRect(-6, vy0, 6, vy1 - vy0); ctx.fillRect(W, vy0, 6, vy1 - vy0);
  const goalY = C.goalY;
  if (goalY < vy1 + 200) {
    ctx.fillStyle = "#0a0d28"; ctx.fillRect(0, 4116, 275, 400); ctx.fillRect(365, 4116, 275, 400);
    for (let i = 0; i < 8; i++) for (let j = 0; j < 2; j++) { ctx.fillStyle = (i + j) % 2 ? "#fff" : "#222"; ctx.fillRect(285 + i * 8.75, goalY - 8 + j * 8, 8.75, 8); }
    ctx.fillStyle = "#ff5c8a"; ctx.font = "900 30px sans-serif"; ctx.fillText("☠ 탈락", 140, goalY + 10);
  }
  ctx.lineCap = "round"; ctx.strokeStyle = "#4fe3ff";
  for (const s of C.segs) {
    if (Math.max(s.y1, s.y2) < vy0 || Math.min(s.y1, s.y2) > vy1) continue;
    ctx.lineWidth = s.t * 2; ctx.beginPath(); ctx.moveTo(s.x1, s.y1); ctx.lineTo(s.x2, s.y2); ctx.stroke();
  }
  for (const c of C.circles) {
    if (c.y < vy0 || c.y > vy1) continue;
    ctx.beginPath();
    if (c.kind === "peg") { ctx.fillStyle = "#dfe4ff"; ctx.arc(c.x, c.y, c.r, 0, 6.2832); ctx.fill(); }
    else {
      ctx.fillStyle = "#ff5c8a"; ctx.arc(c.x, c.y, c.r, 0, 6.2832); ctx.fill();
      ctx.lineWidth = 4; ctx.strokeStyle = "#ffd23f"; ctx.stroke();
      ctx.beginPath(); ctx.fillStyle = "rgba(255,255,255,.35)"; ctx.arc(c.x, c.y, c.r * 0.45, 0, 6.2832); ctx.fill();
    }
  }
  for (const s of C.spinners) {
    if (s.y + s.len < vy0 || s.y - s.len > vy1) continue;
    ctx.strokeStyle = "#ffd23f"; ctx.lineWidth = s.t * 2;
    for (let k = 0; k < s.arms; k++) {
      const a = spinA(s, t) + k * Math.PI / 2, cx = Math.cos(a) * s.len, cy = Math.sin(a) * s.len;
      ctx.beginPath(); ctx.moveTo(s.x - cx, s.y - cy); ctx.lineTo(s.x + cx, s.y + cy); ctx.stroke();
    }
    ctx.beginPath(); ctx.fillStyle = "#ff9f1c"; ctx.arc(s.x, s.y, 9, 0, 6.2832); ctx.fill();
  }
  for (const m of C.movers) {
    if (m.y < vy0 || m.y > vy1) continue;
    const mx = moverX(m, t);
    if (m.type === "bar") { ctx.strokeStyle = "#7dff9a"; ctx.lineWidth = m.t * 2; ctx.beginPath(); ctx.moveTo(mx - m.half, m.y); ctx.lineTo(mx + m.half, m.y); ctx.stroke(); }
    else { ctx.beginPath(); ctx.fillStyle = "#7dff9a"; ctx.arc(mx, m.y, m.r, 0, 6.2832); ctx.fill(); }
  }
  const vis = balls.filter((b) => b && b.alive && b.y >= vy0 && b.y <= vy1);
  for (const b of vis) {
    ctx.beginPath(); ctx.fillStyle = b.color; ctx.arc(b.x, b.y, b.r, 0, 6.2832); ctx.fill();
    ctx.lineWidth = 1.5; ctx.strokeStyle = "rgba(0,0,0,.45)"; ctx.stroke();
    ctx.beginPath(); ctx.fillStyle = "rgba(255,255,255,.55)"; ctx.arc(b.x - b.r * 0.3, b.y - b.r * 0.35, b.r * 0.3, 0, 6.2832); ctx.fill();
  }
  ctx.textAlign = "center"; ctx.lineJoin = "round";
  ctx.font = '700 13px "Malgun Gothic",sans-serif'; ctx.lineWidth = 3.5;
  for (const b of vis) {
    if (b === opts.focus || b.me) continue;
    ctx.strokeStyle = "rgba(8,10,35,.85)"; ctx.strokeText(b.name, b.x, b.y - b.r - 5);
    ctx.fillStyle = "#fff"; ctx.fillText(b.name, b.x, b.y - b.r - 5);
  }
  for (const b of vis) {
    if (b !== opts.focus && !b.me) continue;
    const pulse = 4 + Math.sin(performance.now() / 120) * 2;
    ctx.beginPath(); ctx.strokeStyle = b.me ? "#fff" : "#ffd23f"; ctx.lineWidth = 3; ctx.arc(b.x, b.y, b.r + pulse, 0, 6.2832); ctx.stroke();
    ctx.font = '900 21px "Malgun Gothic",sans-serif'; ctx.lineWidth = 5;
    ctx.strokeStyle = "rgba(8,10,35,.95)"; ctx.strokeText(b.name, b.x, b.y - b.r - 14);
    ctx.fillStyle = "#ffd23f"; ctx.fillText(b.name, b.x, b.y - b.r - 14);
  }
  ctx.restore();
  // 미니맵 (오른쪽 세로 띠): 공들이 코스 어디쯤 있는지
  const mh = vh - 40, my = 20, mx = vw - 14, total = C.goalY + 60;
  ctx.fillStyle = "rgba(255,255,255,.12)"; ctx.fillRect(mx, my, 6, mh);
  ctx.fillStyle = "#ff5c8a"; ctx.fillRect(mx - 3, my + mh * (C.goalY / total), 12, 3);
  for (const b of balls) {
    if (!b || !b.alive) continue;
    const s = b.me || b === opts.focus ? 8 : 5;
    ctx.fillStyle = b.me ? "#fff" : b.color;
    ctx.fillRect(mx + 3 - s / 2, my + mh * Math.max(0, Math.min(1, b.y / total)) - s / 2, s, s);
  }
}
