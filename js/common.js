// 관리자 화면과 학생 화면이 함께 쓰는 기능
import { firebaseConfig } from "./firebase-config.js";
import {
  initializeApp, getDatabase, ref, set, update, get, onValue, remove,
  runTransaction, serverTimestamp, onDisconnect
} from "./fb.js";

const app = initializeApp(firebaseConfig);
export const db = getDatabase(app);
export { ref, set, update, get, onValue, remove, runTransaction, serverTimestamp, onDisconnect };

// 팀 색깔 (색 이름이 곧 팀 이름)
export const COLORS = [
  { name: "빨강", hex: "#ef4444" },
  { name: "파랑", hex: "#3b82f6" },
  { name: "초록", hex: "#22c55e" },
  { name: "노랑", hex: "#eab308" },
  { name: "보라", hex: "#a855f7" },
  { name: "주황", hex: "#f97316" },
  { name: "분홍", hex: "#ec4899" },
  { name: "하늘", hex: "#06b6d4" },
  { name: "갈색", hex: "#92400e" },
  { name: "회색", hex: "#6b7280" },
];

export const GAMES = [
  { key: "pinball", title: "팀별 핀볼", icon: "🎱",
    rule: "이름이 적힌 공이 떨어집니다. 아래 구멍으로 빠지면 탈락! 마지막까지 남은 공의 팀이 1등입니다. 위험할 때 내 휴대폰의 '튕기기' 버튼을 딱 한 번 쓸 수 있어요." },
  { key: "taps", title: "팀 연타 레이스", icon: "🏃",
    rule: "버튼을 최대한 빠르게 연타하세요! 팀원 평균 연타 수만큼 팀 캐릭터가 달립니다. 먼저 결승선에 닿는 팀이 1등." },
  { key: "stop", title: "10초 멈추기", icon: "⏱️",
    rule: "시계는 처음 3초만 보여요. 마음속으로 세다가 딱 10초라고 생각될 때 STOP! 10초에 가까울수록 좋고, 팀 평균 오차로 순위를 정합니다." },
  { key: "gugu", title: "구구단 릴레이", icon: "✖️",
    rule: "팀원이 순서대로 한 문제씩 풉니다. 내 차례에 정답을 맞히면 다음 사람에게 넘어가요. 60초 동안 가장 많이 맞힌 팀이 1등!" },
  { key: "order", title: "숫자 순서대로 누르기", icon: "🔢",
    rule: "휴대폰에 숫자판(1~16, 1~25, 1~36 중 선생님이 고른 크기)이 섞여 나옵니다. 1부터 순서대로 빠르게 누르세요. 팀 평균 기록이 빠른 팀이 1등!" },
  { key: "puzzle", title: "그림 슬라이딩 퍼즐", icon: "🧩",
    rule: "16칸 그림 퍼즐이 섞여 있어요. 빈칸 옆 조각을 눌러 밀면서 그림을 완성하세요. 팀 평균 완성 시간이 짧은 팀이 1등!" },
  { key: "memory", title: "카드 짝맞추기", icon: "🃏",
    rule: "카드 20장 속에 같은 그림이 두 장씩 숨어 있어요. 두 장을 뒤집어 짝을 모두 찾으세요. 팀 평균 기록이 빠른 팀이 1등!" },
];

export const COUNTDOWN_MS = 3500;

// 서버 시계와 맞추기
let offset = 0;
onValue(ref(db, ".info/serverTimeOffset"), (s) => { offset = s.val() || 0; });
export const now = () => Date.now() + offset;

export const R = (code, path = "") => ref(db, `rooms/${code}${path ? "/" + path : ""}`);

export const $ = (sel, el = document) => el.querySelector(sel);
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export function shuffle(a) {
  a = a.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// 총 인원과 팀당 인원으로 팀 나누기. 나머지가 팀당 인원의 절반 이하면 한 팀에 더하고, 많으면 작은 팀 하나를 더 만듭니다.
export function planTeams(total, size) {
  total = Math.max(2, Math.floor(total));
  size = Math.max(1, Math.min(Math.floor(size), total));
  let count = Math.floor(total / size);
  const rest = total - count * size;
  const caps = Array(count).fill(size);
  if (rest > 0) {
    if (rest <= size / 2 || count >= COLORS.length) caps[caps.length - 1] += rest;
    else caps.push(rest);
  }
  while (caps.length > COLORS.length) { const x = caps.pop(); caps[caps.length - 1] += x; }
  return caps.map((cap, i) => ({ name: COLORS[i].name, color: COLORS[i].hex, cap }));
}

// 팀별 선수 목록 (들어온 순서대로)
export function rosters(players, teamCount) {
  const out = Array.from({ length: teamCount }, () => []);
  Object.entries(players || {})
    .filter(([, p]) => p && p.team >= 0 && p.team < teamCount)
    .sort((a, b) => (a[1].joined || 0) - (b[1].joined || 0))
    .forEach(([id, p]) => out[p.team].push({ id, ...p }));
  return out;
}

// 점수: 팀이 N개면 1등 N점, 2등 N-1점 … (동점은 같은 순위)
export function pointsFor(rank, teamCount, doubled) {
  const p = Math.max(1, teamCount - rank + 1);
  return doubled ? p * 2 : p;
}

export function rankRows(rows, higherIsBetter) {
  rows.sort((a, b) => higherIsBetter ? b.score - a.score : a.score - b.score);
  let rank = 0, prev = null;
  rows.forEach((r, i) => {
    if (prev === null || Math.abs(r.score - prev) > 1e-9) rank = i + 1;
    r.rank = rank; prev = r.score;
  });
  return rows;
}

export const sec = (ms, d = 2) => (ms / 1000).toFixed(d);

// 회차 구분: 같은 게임을 "한 번 더" 하면 round가 1, 2…로 늘어납니다
export const roundKey = (st) => `r${st.game}_${st.round || 0}`;

// 모두에게 같은 배치를 주기 위한 난수
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function seededShuffle(arr, rand) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
