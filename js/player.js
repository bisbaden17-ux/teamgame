// 학생(참가자) 휴대폰 화면
import {
  ref, set, update, get, onValue, runTransaction, serverTimestamp, onDisconnect, db,
  R, $, esc, GAMES, now, rosters, sec, roundKey, rng, seededShuffle,
} from "./common.js";
import { PUZZLE_IMG, MEMORY_ICONS } from "./art.js";
import * as PB from "./pinball.js";

const main = $("#main"), teambar = $("#teambar");
const S = { code: null, pid: null, config: null, state: null, me: null, players: {}, results: {}, scores: {} };
let screenKey = "", view = null, unsubs = [];

// ---------- 입장 ----------
function askCode(msg = "") {
  main.innerHTML = `<div class="center join">
    <h1>🎮 우리반 팀게임</h1><div class="muted">${msg || "선생님 화면의 방 번호를 입력하세요"}</div>
    <input id="code" inputmode="numeric" maxlength="4" placeholder="방 번호 4자리">
    <button class="btn big" id="go">입장</button></div>`;
  $("#go").onclick = () => { const c = $("#code").value.trim(); if (c) location.search = "?room=" + c; };
}

async function start() {
  const code = new URLSearchParams(location.search).get("room");
  if (!code) return askCode();
  const cfg = await get(R(code, "config"));
  if (!cfg.exists()) return askCode("방을 찾을 수 없어요. 번호를 다시 확인하세요.");
  S.code = code;
  const pid = localStorage.getItem("tg_pid_" + code);
  if (pid && (await get(R(code, "players/" + pid))).exists()) return enter(pid);
  main.innerHTML = `<div class="center join">
    <h1>🎮 우리반 팀게임</h1><div class="muted">방 번호 ${esc(code)}</div>
    <input id="name" maxlength="8" placeholder="이름을 입력하세요" autocomplete="off">
    <button class="btn big" id="go">입장</button></div>`;
  const go = async () => {
    const name = $("#name").value.trim();
    if (!name) return $("#name").focus();
    $("#go").disabled = true;
    const id = "p" + Math.random().toString(36).slice(2, 10);
    await set(R(code, "players/" + id), { name, team: -1, joined: serverTimestamp(), online: true });
    localStorage.setItem("tg_pid_" + code, id);
    enter(id);
  };
  $("#go").onclick = go;
  $("#name").onkeydown = (e) => e.key === "Enter" && go();
}

function enter(pid) {
  S.pid = pid;
  const onl = R(S.code, `players/${pid}/online`);
  onValue(ref(db, ".info/connected"), (s) => {
    if (s.val()) { onDisconnect(onl).set(false); set(onl, true); }
  });
  onValue(R(S.code, "config"), (s) => {
    S.config = s.val();
    if (!S.config) return roomClosed();
    render();
  });
  onValue(R(S.code, "state"), (s) => { S.state = s.val() || { phase: "lobby" }; render(); });
  onValue(R(S.code, "players"), (s) => {
    S.players = s.val() || {};
    S.me = S.players[pid] || null;
    if (closed) return;
    if (!S.me) { localStorage.removeItem("tg_pid_" + S.code); location.reload(); return; }
    render();
  });
  onValue(R(S.code, "results"), (s) => { S.results = s.val() || {}; render(); });
  onValue(R(S.code, "scores"), (s) => { S.scores = s.val() || {}; render(); });
}

let closed = false;
function roomClosed() {
  closed = true;
  if (view && view.stop) view.stop();
  view = null; screenKey = "closed";
  localStorage.removeItem("tg_pid_" + S.code);
  teambar.style.background = "#1e293b"; teambar.innerHTML = "";
  main.innerHTML = `<div class="center" style="gap:14px;margin-top:20vh">
    <div style="font-size:72px">👋</div><h2 style="margin:0">방이 종료되었어요</h2>
    <div class="muted">함께해 줘서 고마워요!</div></div>`;
}

const team = () => (S.me && S.me.team >= 0 && S.config ? S.config.teams[S.me.team] : null);
const totals = () => {
  const tot = S.config.teams.map(() => 0);
  Object.values(S.scores || {}).forEach((g) => { if (g) Object.entries(g).forEach(([t, p]) => { tot[t] += p; }); });
  return tot;
};

function render() {
  if (closed || !S.config || !S.state || !S.me) return;
  const t = team();
  teambar.style.background = t ? t.color : "#1e293b";
  teambar.innerHTML = `<span>${t ? t.name + "팀" : "팀 정하는 중"}</span><span>${esc(S.me.name)}</span>`;
  const st = S.state;
  let key;
  if (!t) key = "cards";
  else if (st.phase === "play") key = `play:${st.game}:${st.round || 0}:${st.startAt}`;
  else key = `${st.phase}:${st.game ?? ""}:${st.round || 0}`;
  if (key !== screenKey) {
    screenKey = key;
    if (view && view.stop) view.stop();
    view = null;
    if (key === "cards") view = viewCards();
    else if (st.phase === "play") view = ({ pinball: gPinball, taps: gTaps, stop: gStop, gugu: gGugu, order: gOrder, puzzle: gPuzzle, memory: gMemory })[GAMES[st.game].key](st.game, st.startAt, roundKey(st));
    else phaseView(st.phase)();
  } else if (!view && st.phase !== "play") phaseView(st.phase)();
}
const phaseView = (ph) => ({ lobby: viewWait, teams: viewWait, intro: viewIntro, result: viewResult, final: viewFinal }[ph] || viewWait);

// ---------- 카드 뒤집기 ----------
function viewCards() {
  main.innerHTML = `<div class="center" style="gap:10px">
    <h2 style="margin:6px 0">카드 한 장을 뒤집어 보세요!</h2>
    <div class="muted">같은 색 카드를 뽑은 친구들과 한 팀이 됩니다</div>
    <div class="reveal hidden" id="rv"></div>
    <div class="cards" id="cards"></div></div>`;
  let cards = {}, busy = false;
  const draw = () => {
    if (busy) return;
    const ids = Object.keys(cards);
    if (!ids.length || ids.every((i) => cards[i].by)) {
      $("#cards").innerHTML = '<div class="muted" style="grid-column:1/-1">카드가 다 떨어졌어요. 선생님이 팀을 정해 주실 거예요.</div>';
      return;
    }
    $("#cards").innerHTML = ids.map((i) => `<button class="fcard ${cards[i].by ? "taken" : ""}" data-i="${i}">
      <div class="in"><div class="f">?</div><div class="b"></div></div></button>`).join("");
    main.querySelectorAll(".fcard").forEach((b) => (b.onclick = () => pick(b)));
  };
  const off = onValue(R(S.code, "cards"), (s) => { cards = s.val() || {}; draw(); });
  async function pick(el) {
    if (busy) return;
    busy = true;
    const i = el.dataset.i;
    const res = await runTransaction(R(S.code, `cards/${i}`), (c) => {
      if (!c || c.by) return; // 이미 누가 가져감
      return { ...c, by: S.pid };
    });
    if (!res.committed) { busy = false; el.classList.add("shake"); return draw(); }
    const t = res.snapshot.val().t, tm = S.config.teams[t];
    el.querySelector(".b").style.background = tm.color;
    el.querySelector(".b").textContent = tm.name;
    el.classList.add("flip");
    $("#rv").classList.remove("hidden");
    $("#rv").innerHTML = `<span style="color:${tm.color}">${tm.name}팀!</span>`;
    if (navigator.vibrate) navigator.vibrate(80);
    setTimeout(() => update(R(S.code, `players/${S.pid}`), { team: t, card: +i }), 1400);
  }
  return { stop: off };
}

function members() {
  return rosters(S.players, S.config.teams.length)[S.me.team] || [];
}

function viewWait() {
  const t = team();
  main.innerHTML = `<div class="center" style="gap:14px;margin-top:6vh">
    <div style="font-size:64px">🎉</div>
    <div class="reveal" style="color:${t.color}">${t.name}팀</div>
    <div class="card-box" style="width:100%;max-width:360px"><div class="muted">우리 팀</div>
      <div style="font-size:22px;margin-top:8px">${members().map((p) => esc(p.name)).join(", ")}</div></div>
    <div class="muted">선생님이 게임을 시작할 때까지 기다려 주세요</div></div>`;
}

function viewIntro() {
  const g = S.state.game, G = GAMES[g];
  main.innerHTML = `<div class="center" style="gap:14px;margin-top:4vh">
    <div class="muted">${g + 1}번째 게임</div><div style="font-size:80px">${G.icon}</div>
    <h1 style="margin:0">${G.title}</h1>
    ${S.config.double && g === GAMES.length - 1 ? '<div class="badge2x">점수 2배!</div>' : ""}
    <p style="font-size:18px;line-height:1.6;color:#cbd5e1">${G.rule}</p>
    <div class="muted">곧 시작합니다. 화면을 켜 두세요!</div></div>`;
}

// 카운트다운 + 매 프레임
function loop(startAt, frame) {
  const ov = document.createElement("div");
  ov.className = "pov"; document.body.appendChild(ov);
  let alive = true, raf;
  const tick = () => {
    if (!alive) return;
    const left = startAt - now();
    if (left > 0) { ov.classList.remove("hidden"); ov.textContent = Math.ceil(left / 1000 - 0.5) || "시작!"; }
    else if (left > -600) ov.textContent = "시작!";
    else ov.classList.add("hidden");
    frame(now() - startAt);
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  return () => { alive = false; cancelAnimationFrame(raf); ov.remove(); };
}

// ---------- 1. 핀볼 ----------
function gPinball(g, startAt, gk) {
  main.style.padding = "0";
  main.innerHTML = `<canvas class="pcanvas" id="cv"></canvas>
    <div class="center" style="gap:6px;padding:8px 12px 12px">
      <div id="pmsg" class="muted">하얀 테두리가 내 공이에요</div>
      <button class="btn" id="bump" style="width:100%;background:#f59e0b;font-size:24px;padding:16px" disabled>⬆️ 튕기기 (한 번만!)</button></div>`;
  const cv = $("#cv"), ctx = cv.getContext("2d");
  let balls = [], prev = null, cur = null, curAt = 0, out = {}, lastT = performance.now();
  const cam = PB.makeCam();
  const usedKey = `tg_bump_${S.code}_${startAt}`;
  let used = !!localStorage.getItem(usedKey);
  const offs = [
    onValue(R(S.code, `g/${gk}/balls`), (s) => { balls = s.val() || []; }),
    onValue(R(S.code, `g/${gk}/f`), (s) => {
      const f = s.val(); if (!f) return;
      prev = cur; cur = { b: PB.decode(f.s), t: f.t, e: f.e }; curAt = performance.now();
    }),
    onValue(R(S.code, `g/${gk}/out`), (s) => { out = s.val() || {}; }),
  ];
  $("#bump").onclick = () => {
    if (used) return;
    used = true; localStorage.setItem(usedKey, "1");
    set(R(S.code, `g/${gk}/bump/${S.pid}`), true);
    if (navigator.vibrate) navigator.vibrate(60);
  };
  const stopLoop = loop(startAt, (el) => {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const w = Math.round(cv.clientWidth * dpr), h = Math.round(cv.clientHeight * dpr);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const pt = performance.now(), dt = Math.min(0.05, (pt - lastT) / 1000); lastT = pt;
    const myOut = out[S.pid] != null;
    const btn = $("#bump");
    btn.disabled = used || myOut || el < 0 || (cur && cur.e);
    btn.textContent = used ? "튕기기 사용함" : "⬆️ 튕기기 (한 번만!)";
    $("#pmsg").innerHTML = myOut ? `<b style="color:#f87171">탈락! (${out[S.pid]}번째)</b> 우리 팀을 응원하세요` : "하얀 테두리가 내 공이에요";
    const r = balls.length <= 30 ? 12 : 10;
    let list = [], t = 0;
    if (cur) {
      const a = Math.min(1, (pt - curAt) / 110);
      t = prev ? prev.t + (cur.t - prev.t) * a : cur.t;
      list = balls.map((b, i) => {
        const c = cur.b[i]; if (!c) return null;
        const p = prev && prev.b[i];
        const pos = p ? { x: p.x + (c.x - p.x) * a, y: p.y + (c.y - p.y) * a } : c;
        return { ...pos, r, alive: true, name: b.name, me: b.id === S.pid, color: S.config.teams[b.team].color };
      });
    }
    const mine = list.find((b) => b && b.me);
    const focus = PB.lastBall(list);
    // 내 공이 살아 있으면 내 공을, 탈락했으면 꼴찌 공을 따라감
    PB.follow(cam, mine || focus, dt, cur && cur.e ? 1.35 : 1);
    PB.draw(ctx, cv.width, cv.height, list, t, cam, { dpr, focus: mine ? null : focus, viewH: 900 });
  });
  return { stop() { stopLoop(); offs.forEach((o) => o()); main.style.padding = ""; } };
}

// ---------- 2. 연타 ----------
function gTaps(g, startAt, gk) {
  const t = team();
  main.innerHTML = `<div class="center" style="flex:1;gap:12px">
    <div style="font-size:28px;font-weight:800" id="cnt">0회</div>
    <button class="mybig" id="tap" style="background:${t.color}">연타!</button></div>`;
  let count = 0, sent = 0, lastSend = 0;
  const btn = $("#tap");
  const LIMIT = 20000;
  btn.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    const el = now() - startAt;
    if (el < 0 || el > LIMIT) return;
    count++;
    $("#cnt").textContent = `${count}회`;
  });
  const stopLoop = loop(startAt, (el) => {
    const p = performance.now();
    if (count !== sent && p - lastSend > 150) {
      sent = count; lastSend = p;
      set(R(S.code, `g/${gk}/taps/${S.pid}`), count);
    }
    btn.textContent = el < 0 ? "준비!" : el > LIMIT ? "끝!" : "연타!";
  });
  return { stop() { stopLoop(); if (count !== sent) set(R(S.code, `g/${gk}/taps/${S.pid}`), count); } };
}

// ---------- 3. 10초 멈추기 ----------
function gStop(g, startAt, gk) {
  main.innerHTML = `<div class="center" style="flex:1;gap:12px">
    <div class="stopclock" id="clk">0.0</div>
    <div id="res" style="font-size:24px;font-weight:800;min-height:34px"></div>
    <button class="mybig" id="stop" style="background:#ef4444">STOP</button></div>`;
  let mine = null;
  const off = onValue(R(S.code, `g/${gk}/rec/${S.pid}`), (s) => { if (s.val() != null) mine = s.val(); });
  $("#stop").addEventListener("pointerdown", (e) => {
    e.preventDefault();
    const el = now() - startAt;
    if (el <= 0 || mine != null) return;
    mine = el;
    set(R(S.code, `g/${gk}/rec/${S.pid}`), el);
    if (navigator.vibrate) navigator.vibrate(100);
  });
  const stopLoop = loop(startAt, (el) => {
    const btn = $("#stop");
    if (mine != null) {
      const d = (mine - 10000) / 1000;
      $("#clk").textContent = `${sec(mine)}초`;
      $("#res").textContent = Math.abs(d) < 0.005 ? "🎯 정확히 10초!" : `10초보다 ${Math.abs(d).toFixed(2)}초 ${d > 0 ? "늦었어요" : "빨랐어요"}`;
      btn.disabled = true; btn.textContent = "기록 완료";
      return;
    }
    $("#clk").textContent = el < 0 ? "0.0" : el < 3000 ? (el / 1000).toFixed(1) : "???";
    $("#res").textContent = el > 3000 ? "마음속으로 세어 보세요…" : "";
    btn.disabled = el < 0;
  });
  return { stop() { stopLoop(); off(); } };
}

// ---------- 4. 구구단 릴레이 ----------
function gGugu(g, startAt, gk) {
  const my = S.me.team;
  main.innerHTML = `<div class="center" style="flex:1;gap:8px">
    <div class="muted" id="left"></div>
    <div id="turn" style="font-size:22px;font-weight:800"></div>
    <div class="q" id="q">?</div>
    <div class="answer" id="ans"></div>
    <div class="keypad" id="kp">${[1, 2, 3, 4, 5, 6, 7, 8, 9, "지움", 0, "확인"].map((k) =>
      `<button data-k="${k}" class="${k === "확인" ? "ok" : ""}">${k}</button>`).join("")}</div>
    <div class="muted" id="n"></div></div>`;
  let st = null, order = [], input = "", lastQ = "";
  const LIMIT = 60000, SKIP = 10000;
  const offs = [
    onValue(R(S.code, `g/${gk}/t/${my}`), (s) => { st = s.val(); }),
    onValue(R(S.code, `g/${gk}/order/${my}`), (s) => { order = s.val() || []; }),
  ];
  const myTurn = () => st && order.length && order[st.turn % order.length] === S.pid;
  const nq = () => ({ a: 2 + Math.floor(Math.random() * 8), b: 1 + Math.floor(Math.random() * 9) });
  $("#kp").onclick = async (e) => {
    const k = e.target.dataset && e.target.dataset.k;
    if (k == null || !myTurn()) return;
    const el = now() - startAt;
    if (el < 0 || el > LIMIT) return;
    if (k === "지움") input = input.slice(0, -1);
    else if (k === "확인") {
      if (!input) return;
      const turn = st.turn;
      if (+input === st.a * st.b) {
        input = "";
        await runTransaction(R(S.code, `g/${gk}/t/${my}`), (c) => {
          if (!c || c.turn !== turn) return;
          return { ...c, ...nq(), turn: c.turn + 1, n: c.n + 1, at: now() };
        });
        if (navigator.vibrate) navigator.vibrate(40);
      } else {
        input = "";
        const a = $("#ans"); a.classList.remove("shake"); void a.offsetWidth; a.classList.add("shake");
        a.dataset.wrong = "1"; setTimeout(() => (a.dataset.wrong = ""), 600);
      }
    } else if (input.length < 3) input += k;
  };
  const stopLoop = loop(startAt, (el) => {
    if (!st) return;
    const names = order.map((id) => (S.players[id] ? S.players[id].name : "?"));
    const who = names[st.turn % (names.length || 1)];
    const over = el > LIMIT;
    $("#left").textContent = el < 0 ? "" : over ? "끝!" : `남은 시간 ${Math.ceil((LIMIT - el) / 1000)}초`;
    $("#n").textContent = `우리 팀 ${st.n}문제 맞힘 · 순서: ${names.join(" → ")}`;
    const qk = `${st.a}x${st.b}:${st.turn}`;
    if (qk !== lastQ) { lastQ = qk; input = ""; }
    $("#q").textContent = el < 0 ? "준비!" : over ? "그만!" : `${st.a} × ${st.b}`;
    const mine = myTurn() && !over && el >= 0;
    $("#turn").innerHTML = el < 0 ? "" : mine ? '<span style="color:#facc15">내 차례! 정답을 입력하세요</span>' : `${esc(who)} 차례`;
    const a = $("#ans");
    a.textContent = a.dataset.wrong ? "땡!" : mine ? (input || "_") : "";
    $("#kp").style.opacity = mine ? 1 : 0.3;
    // 차례인 친구가 10초 동안 못 풀면(자리에 없으면) 다음 사람으로 넘기기
    if (!over && el > 0 && now() - st.at > SKIP && order.length > 1) {
      const turn = st.turn;
      runTransaction(R(S.code, `g/${gk}/t/${my}`), (c) => {
        if (!c || c.turn !== turn || now() - c.at <= SKIP) return;
        return { ...c, turn: c.turn + 1, at: now() };
      });
      st = { ...st, at: now() };
    }
  });
  return { stop() { stopLoop(); offs.forEach((o) => o()); } };
}

// 개인 기록 저장 + 화면 위 시간 표시 (숫자, 퍼즐, 짝맞추기 공통)
function timedGame(g, startAt, gk, limit, build) {
  main.innerHTML = `<div class="center" style="flex:1;gap:12px">
    <div style="font-size:24px;font-weight:800" id="info">준비!</div>
    <div id="board" style="width:100%;display:flex;flex-direction:column;align-items:center;gap:10px"></div></div>`;
  let mine = null, api = null, lim = limit;
  const done = () => {
    if (mine != null) return;
    const el = now() - startAt;
    mine = el; set(R(S.code, `g/${gk}/rec/${S.pid}`), el);
    if (navigator.vibrate) navigator.vibrate(120);
  };
  const offs = [
    onValue(R(S.code, `g/${gk}/rec/${S.pid}`), (s) => { if (s.val() != null) mine = s.val(); }),
    onValue(R(S.code, `g/${gk}`), (s) => {
      if (api) return;
      const d = s.val(); if (!d || d.seed == null) return;
      api = build($("#board"), d, done, () => mine == null && now() - startAt >= 0 && now() - startAt <= lim);
      if (api.limit) lim = api.limit;
    }),
  ];
  const stopLoop = loop(startAt, (el) => {
    $("#board").style.visibility = el < 0 ? "hidden" : "visible";
    if (mine != null) { $("#info").innerHTML = `완료! <span style="color:#facc15">${sec(mine)}초</span>`; api && api.finish && api.finish(); }
    else $("#info").textContent = el < 0 ? "준비!" : el > lim ? "시간 끝!" : `${api && api.status ? api.status() + "  ·  " : ""}${(el / 1000).toFixed(1)}초`;
  });
  return { stop() { stopLoop(); offs.forEach((o) => o()); } };
}

// ---------- 5. 숫자 순서대로 ----------
const ORDER_LIMITS = { 16: 60000, 25: 90000, 36: 120000 };
function gOrder(g, startAt, gk) {
  let n = 16;
  return timedGame(g, startAt, gk, 120000, (box, d, done, can) => {
    n = d.n || 16;
    const nums = Array.from({ length: n }, (_, i) => i + 1).sort(() => Math.random() - 0.5);
    box.innerHTML = `<div class="grid16 n${n}" id="grid">${nums.map((k) => `<button data-n="${k}">${k}</button>`).join("")}</div>`;
    let next = 1;
    $("#grid").addEventListener("pointerdown", (e) => {
      const b = e.target.closest("button"); if (!b) return;
      e.preventDefault();
      if (!can()) return;
      if (+b.dataset.n === next) { b.classList.add("done"); next++; if (next > n) done(); }
      else { b.classList.remove("shake"); void b.offsetWidth; b.classList.add("shake"); }
    });
    return { limit: ORDER_LIMITS[n] || 60000, status: () => `다음 숫자: ${Math.min(next, n)}`, finish: () => box.querySelectorAll("button").forEach((b) => b.classList.add("done")) };
  });
}

// ---------- 6. 그림 슬라이딩 퍼즐 (4×4) ----------
function gPuzzle(g, startAt, gk) {
  return timedGame(g, startAt, gk, 180000, (box, d, done, can) => {
    const N = 4, rand = rng(d.seed);
    // 완성된 상태에서 무작위로 밀어서 섞기 (항상 풀 수 있음). 모두 같은 배치
    let cells = Array.from({ length: 16 }, (_, i) => i); // cells[위치] = 조각 번호, 15 = 빈칸
    let empty = 15, prev = -1;
    for (let k = 0; k < 160; k++) {
      const r = Math.floor(empty / N), c = empty % N;
      const nb = [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]].filter(([y, x]) => y >= 0 && y < N && x >= 0 && x < N).map(([y, x]) => y * N + x).filter((p) => p !== prev);
      const p = nb[Math.floor(rand() * nb.length)];
      cells[empty] = cells[p]; cells[p] = 15; prev = empty; empty = p;
    }
    box.innerHTML = `<div style="display:flex;gap:12px;align-items:center"><div class="puz-ref" style="background-image:${PUZZLE_IMG}"></div>
      <div class="muted" style="text-align:left">완성 그림<br>빈칸 옆 조각을 누르세요</div></div>
      <div class="puz" id="puz">${Array.from({ length: 15 }, (_, t) => `<div class="tile" data-t="${t}"><div style="background-image:${PUZZLE_IMG};background-position:${(t % N) * 100 / 3}% ${Math.floor(t / N) * 100 / 3}%"><span>${t + 1}</span></div></div>`).join("")}</div>`;
    const tiles = [...box.querySelectorAll(".tile")];
    let moves = 0;
    const place = () => cells.forEach((t, pos) => { if (t < 15) tiles[t].style.transform = `translate(${(pos % N) * 100}%, ${Math.floor(pos / N) * 100}%)`; });
    place();
    $("#puz").addEventListener("pointerdown", (e) => {
      const el = e.target.closest(".tile"); if (!el || !can()) return;
      e.preventDefault();
      const pos = cells.indexOf(+el.dataset.t);
      const r = Math.floor(pos / N), c = pos % N, er = Math.floor(empty / N), ec = empty % N;
      if (r !== er && c !== ec) return;
      // 같은 줄이면 여러 칸도 한 번에 밀기
      const step = r === er ? (c < ec ? -1 : 1) : (r < er ? -N : N);
      while (empty !== pos) { const nx = empty + step; cells[empty] = cells[nx]; cells[nx] = 15; empty = nx; }
      moves++; place();
      if (cells.every((t, i) => t === i)) { $("#puz").classList.add("solved"); done(); }
    });
    return { status: () => `${moves}번 움직임` };
  });
}

// ---------- 7. 카드 짝맞추기 (10쌍) ----------
function gMemory(g, startAt, gk) {
  return timedGame(g, startAt, gk, 120000, (box, d, done, can) => {
    const deck = seededShuffle([...MEMORY_ICONS, ...MEMORY_ICONS], rng(d.seed));
    box.innerHTML = `<div class="mem" id="mem">${deck.map((ic, i) => `<button data-i="${i}"><div class="in"><div class="f">?</div><div class="b">${ic}</div></div></button>`).join("")}</div>`;
    const btns = [...box.querySelectorAll("#mem button")];
    let open = [], found = 0, lock = false;
    $("#mem").addEventListener("pointerdown", (e) => {
      const b = e.target.closest("button"); if (!b || lock || !can()) return;
      e.preventDefault();
      if (b.classList.contains("open") || b.classList.contains("done")) return;
      b.classList.add("open"); open.push(b);
      if (open.length < 2) return;
      const [x, y] = open; open = [];
      if (deck[x.dataset.i] === deck[y.dataset.i]) {
        x.classList.replace("open", "done"); y.classList.replace("open", "done"); found++;
        if (found === MEMORY_ICONS.length) done();
      } else {
        lock = true;
        setTimeout(() => { x.classList.remove("open"); y.classList.remove("open"); lock = false; }, 650);
      }
    });
    return { status: () => `찾은 짝 ${found}/${MEMORY_ICONS.length}` };
  });
}

// ---------- 결과 ----------
function viewResult() {
  const g = S.state.game, rows = S.results[roundKey(S.state)];
  if (!rows) { main.innerHTML = '<div class="center" style="margin-top:20vh"><h2>결과 집계 중…</h2></div>'; return; }
  const mine = rows.find((r) => r.team === S.me.team);
  const tot = totals();
  main.innerHTML = `<div class="center" style="gap:10px;margin-top:4vh">
    <div class="muted">${GAMES[g].title}${S.state.round ? ` (${S.state.round + 1}회차)` : ""} 결과</div>
    <div style="font-size:72px">${["", "🥇", "🥈", "🥉"][mine.rank] || "👏"}</div>
    <div class="reveal" style="margin:0">우리 팀 ${mine.rank}등</div>
    <div style="font-size:22px">+${mine.pts}점 (누적 ${tot[S.me.team]}점)</div>
    <div class="muted">${esc(mine.label)}</div>
    <div class="card-box" style="width:100%;max-width:360px;margin-top:10px">
      ${rows.map((r) => `<div style="display:flex;justify-content:space-between;padding:4px 0;font-size:18px">
        <span>${r.rank}등 <span class="chip" style="background:${S.config.teams[r.team].color}">${S.config.teams[r.team].name}</span></span><b>+${r.pts}</b></div>`).join("")}
    </div></div>`;
}

function viewFinal() {
  const tot = totals();
  const order = tot.map((s, i) => ({ s, i })).sort((a, b) => b.s - a.s);
  const myRank = 1 + order.filter((o) => o.s > tot[S.me.team]).length;
  main.innerHTML = `<div class="center" style="gap:10px;margin-top:6vh">
    <div style="font-size:90px">${["", "🏆", "🥈", "🥉"][myRank] || "🎉"}</div>
    <div class="reveal" style="margin:0">최종 ${myRank}등!</div>
    <div style="font-size:24px">${team().name}팀 ${tot[S.me.team]}점</div>
    <div class="muted" style="margin-top:12px">모두 수고했어요!</div></div>`;
}

start();
