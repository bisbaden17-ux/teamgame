// 핀볼 판 모양, 물리 계산(관리자 화면에서만), 그리기(양쪽 화면)
export const W = 360, H = 640, BALL_R = 8;
const HOLE_L = 168, HOLE_R = 192, FUNNEL_Y = 480, FLOOR_Y = 570;

// 회전 막대: 중심, 길이, 회전 속도(라디안/초)
export const SPINNERS = [
  { x: 95, y: 300, len: 64, w: 1.6 },
  { x: 265, y: 300, len: 64, w: -1.6 },
  { x: 180, y: 200, len: 54, w: 2.2 },
  { x: 180, y: 520, len: 56, w: -1.3 },
];

export const PEGS = (() => {
  const pegs = [];
  let row = 0;
  for (let y = 110; y <= 440; y += 34, row++) {
    const off = row % 2 ? 18 : 0;
    for (let x = 22 + off; x <= W - 18; x += 36) {
      if (SPINNERS.some((s) => Math.hypot(s.x - x, s.y - y) < s.len / 2 + 14)) continue;
      pegs.push({ x, y, r: 4 });
    }
  }
  return pegs;
})();

// 고정 벽 (선분)
export const WALLS = [
  [0, 0, W, 0],
  [0, 0, 0, FUNNEL_Y],
  [W, 0, W, FUNNEL_Y],
  [0, FUNNEL_Y, HOLE_L, FLOOR_Y],
  [W, FUNNEL_Y, HOLE_R, FLOOR_Y],
  [HOLE_L, FLOOR_Y, HOLE_L, FLOOR_Y + 30],
  [HOLE_R, FLOOR_Y, HOLE_R, FLOOR_Y + 30],
];

// 구멍 문: 2.6초마다 0.6초 동안 열림 (처음 4초는 닫힘)
export const gateOpen = (t) => t > 4 && (t % 2.6) > 2.0;
const GATE = [HOLE_L, FLOOR_Y, HOLE_R, FLOOR_Y];

export function spinnerSeg(s, t) {
  const a = s.w * t, dx = Math.cos(a) * s.len / 2, dy = Math.sin(a) * s.len / 2;
  return [s.x - dx, s.y - dy, s.x + dx, s.y + dy];
}

// ---------- 물리 ----------
export function createSim(entries) {
  // entries: [{id, name, team}]
  const balls = entries.map((e, i) => ({
    ...e,
    x: 20 + Math.random() * (W - 40),
    y: 20 + Math.random() * 50,
    vx: (Math.random() - 0.5) * 60, vy: 0,
    alive: true, outAt: null, still: 0,
  }));
  return { balls, t: 0, out: [] };
}

const G = 420, E = 0.5, DT = 1 / 240;

function hitSeg(b, x1, y1, x2, y2, svx = 0, svy = 0) {
  const dx = x2 - x1, dy = y2 - y1;
  const l2 = dx * dx + dy * dy || 1;
  let u = ((b.x - x1) * dx + (b.y - y1) * dy) / l2;
  u = Math.max(0, Math.min(1, u));
  const px = x1 + u * dx, py = y1 + u * dy;
  hitPoint(b, px, py, 0, svx, svy);
}

function hitPoint(b, px, py, pr, svx = 0, svy = 0) {
  let nx = b.x - px, ny = b.y - py;
  const d = Math.hypot(nx, ny), min = BALL_R + pr;
  if (d >= min || d === 0) return;
  nx /= d; ny /= d;
  b.x = px + nx * min; b.y = py + ny * min;
  const rvx = b.vx - svx, rvy = b.vy - svy;
  const vn = rvx * nx + rvy * ny;
  if (vn < 0) {
    b.vx -= (1 + E) * vn * nx;
    b.vy -= (1 + E) * vn * ny;
    b.vx *= 0.995; b.vy *= 0.995;
  }
}

export function step(sim, frameDt, onOut) {
  let n = Math.min(40, Math.round(frameDt / DT));
  while (n-- > 0) {
    sim.t += DT;
    const live = sim.balls.filter((b) => b.alive);
    for (const b of live) {
      b.vy += G * DT;
      b.x += b.vx * DT; b.y += b.vy * DT;
      const sp = Math.hypot(b.vx, b.vy);
      if (sp > 900) { b.vx *= 900 / sp; b.vy *= 900 / sp; }
    }
    for (const b of live) {
      for (const p of PEGS) hitPoint(b, p.x, p.y, p.r);
      for (const w of WALLS) hitSeg(b, ...w);
      if (!gateOpen(sim.t)) hitSeg(b, ...GATE);
      for (const s of SPINNERS) {
        const [x1, y1, x2, y2] = spinnerSeg(s, sim.t);
        // 막대 위 접점 속도를 대략 반영
        const cx = b.x - s.x, cy = b.y - s.y;
        hitSeg(b, x1, y1, x2, y2, -s.w * cy, s.w * cx);
      }
      if (b.x < BALL_R) b.x = BALL_R;
      if (b.x > W - BALL_R) b.x = W - BALL_R;
    }
    // 공끼리 부딪히기
    for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) {
      const a = live[i], c = live[j];
      let nx = c.x - a.x, ny = c.y - a.y;
      const d = Math.hypot(nx, ny);
      if (d >= BALL_R * 2 || d === 0) continue;
      nx /= d; ny /= d;
      const o = (BALL_R * 2 - d) / 2;
      a.x -= nx * o; a.y -= ny * o; c.x += nx * o; c.y += ny * o;
      const vn = (c.vx - a.vx) * nx + (c.vy - a.vy) * ny;
      if (vn < 0) {
        const imp = -(1 + E) * vn / 2;
        a.vx -= imp * nx; a.vy -= imp * ny; c.vx += imp * nx; c.vy += imp * ny;
      }
    }
    for (const b of live) {
      // 끼어서 멈춘 공은 살짝 흔들어 주기
      if (Math.hypot(b.vx, b.vy) < 25) b.still += DT; else b.still = 0;
      if (b.still > 1.2) { b.vx += (Math.random() - 0.5) * 300; b.vy -= 120 + Math.random() * 120; b.still = 0; }
      if (b.y > FLOOR_Y + 40) {
        b.alive = false; b.outAt = sim.t; sim.out.push(b);
        onOut && onOut(b);
      }
    }
  }
}

export function bump(sim, id) {
  const b = sim.balls.find((x) => x.id === id && x.alive);
  if (!b) return false;
  b.vy = -480 - Math.random() * 80;
  b.vx = (Math.random() - 0.5) * 300;
  return true;
}

// 전송용으로 줄이기: "x,y;x,y;..." (탈락한 공은 빈칸)
export function encode(sim) {
  return sim.balls.map((b) => (b.alive ? `${Math.round(b.x)},${Math.round(b.y)}` : "")).join(";");
}
export function decode(str) {
  return String(str || "").split(";").map((s) => {
    if (!s) return null;
    const [x, y] = s.split(",").map(Number);
    return { x, y };
  });
}

// ---------- 그리기 ----------
// balls: [{x,y,name,color,alive,me}], t: 회전 막대 시간
export function draw(ctx, cw, ch, balls, t, opts = {}) {
  const sc = Math.min(cw / W, ch / H);
  const ox = (cw - W * sc) / 2, oy = (ch - H * sc) / 2;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, cw, ch);
  ctx.setTransform(sc, 0, 0, sc, ox, oy);
  // 판
  ctx.fillStyle = "#0f172a";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#7f1d1d";
  ctx.fillRect(HOLE_L, FLOOR_Y, HOLE_R - HOLE_L, H - FLOOR_Y);
  ctx.fillStyle = "#fca5a5";
  ctx.font = "bold 12px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("탈락", (HOLE_L + HOLE_R) / 2, FLOOR_Y + 52);
  ctx.strokeStyle = "#94a3b8"; ctx.lineWidth = 4; ctx.lineCap = "round";
  for (const [x1, y1, x2, y2] of WALLS) { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); }
  if (!gateOpen(t)) {
    ctx.strokeStyle = "#f87171"; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(GATE[0], GATE[1]); ctx.lineTo(GATE[2], GATE[3]); ctx.stroke();
  } else {
    ctx.fillStyle = "#fde047"; ctx.font = "bold 13px sans-serif";
    ctx.fillText("문 열림!", (HOLE_L + HOLE_R) / 2, FLOOR_Y - 14);
  }
  ctx.fillStyle = "#cbd5e1";
  for (const p of PEGS) { ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill(); }
  ctx.strokeStyle = "#facc15"; ctx.lineWidth = 6;
  for (const s of SPINNERS) {
    const [x1, y1, x2, y2] = spinnerSeg(s, t);
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  }
  // 공
  const fs = opts.fontSize || 9;
  for (const b of balls) {
    if (!b || !b.alive) continue;
    ctx.beginPath(); ctx.arc(b.x, b.y, BALL_R, 0, Math.PI * 2);
    ctx.fillStyle = b.color; ctx.fill();
    ctx.lineWidth = b.me ? 3 : 1.5; ctx.strokeStyle = b.me ? "#fff" : "rgba(255,255,255,.6)"; ctx.stroke();
    if (opts.names !== false || b.me) {
      ctx.font = `bold ${b.me ? fs + 3 : fs}px sans-serif`;
      ctx.lineWidth = 3; ctx.strokeStyle = "#000";
      ctx.strokeText(b.name, b.x, b.y - BALL_R - 3);
      ctx.fillStyle = b.me ? "#fde047" : "#fff";
      ctx.fillText(b.name, b.x, b.y - BALL_R - 3);
    }
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}
