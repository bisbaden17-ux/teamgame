// 관리자(진행자) 화면
import {
  db, ref, set, update, get, onValue, remove, R, $, esc, shuffle, planTeams, rosters,
  GAMES, COUNTDOWN_MS, now, pointsFor, rankRows, sec, roundKey,
} from "./common.js";
import * as PB from "./pinball.js";
import { Music } from "./music.js";
import { hamster, darker } from "./art.js";

const main = $("#main"), bar = $("#bar");
const S = { code: null, config: null, players: {}, state: null, results: {}, scores: {} };
let unsubs = [], screenKey = "", runner = null;

// ---------- 방 만들기 ----------
function playerUrl(code) {
  const u = new URL("play.html", location.href);
  u.search = "?room=" + code;
  u.hash = "";
  return u.toString();
}

function showSetup() {
  stopRunner();
  unsubs.forEach((u) => u()); unsubs = [];
  S.code = null; screenKey = "setup";
  $("#endRoom").classList.add("hidden");
  $("#topinfo").textContent = ""; $("#topscore").innerHTML = "";
  main.innerHTML = `
    <div class="setup card-box">
      <h2 style="margin:0">새 게임 방 만들기</h2>
      <label>참여 인원 (명)<input type="number" id="total" min="2" max="60" value="20"></label>
      <label>한 팀 인원 (명)<input type="number" id="size" min="1" max="20" value="4"></label>
      <div><div class="muted" style="margin-bottom:6px">이렇게 나뉩니다</div><div class="preview" id="preview"></div></div>
      <label style="display:flex;gap:10px;align-items:center"><input type="checkbox" id="double" style="width:24px;height:24px"> 마지막 게임 점수 2배</label>
      <button class="btn big" id="create">방 만들기</button>
    </div>`;
  bar.innerHTML = "";
  const pv = () => {
    const t = planTeams(+$("#total").value || 2, +$("#size").value || 1);
    $("#preview").innerHTML = t.map((x) => `<span class="chip" style="background:${x.color}">${x.name} ${x.cap}명</span>`).join("");
  };
  $("#total").oninput = pv; $("#size").oninput = pv; pv();
  $("#create").onclick = createRoom;
}

async function createRoom() {
  $("#create").disabled = true;
  await cleanOldRooms();
  const total = +$("#total").value || 20, size = +$("#size").value || 4;
  const teams = planTeams(total, size);
  let code;
  for (let i = 0; i < 20; i++) {
    code = String(1000 + Math.floor(Math.random() * 9000));
    const s = await get(R(code, "config"));
    if (!s.exists()) break;
  }
  const deck = shuffle(teams.flatMap((t, i) => Array(t.cap).fill(i)));
  const cards = {};
  deck.forEach((t, i) => { cards[i] = { t }; });
  await set(R(code), {
    config: { total, size, teams, double: $("#double").checked, created: Date.now() },
    cards, state: { phase: "lobby" },
  });
  localStorage.setItem("tg_host_room", code);
  history.replaceState(null, "", "?room=" + code);
  openRoom(code);
}

// ---------- 방 열기 ----------
function openRoom(code) {
  S.code = code; screenKey = "";
  $("#endRoom").classList.remove("hidden");
  unsubs.forEach((u) => u());
  unsubs = [
    onValue(R(code, "config"), (s) => { S.config = s.val(); if (!S.config) return showSetup(); render(); }),
    onValue(R(code, "players"), (s) => { S.players = s.val() || {}; render(); }),
    onValue(R(code, "state"), (s) => { S.state = s.val() || { phase: "lobby" }; render(); }),
    onValue(R(code, "results"), (s) => { S.results = s.val() || {}; render(); }),
    onValue(R(code, "scores"), (s) => { S.scores = s.val() || {}; render(); }),
  ];
}

const teamsOf = () => (S.config ? S.config.teams : []);
const chip = (t, extra = "") => { const x = teamsOf()[t]; return x ? `<span class="chip" style="background:${x.color}">${x.name}팀${extra}</span>` : ""; };
const totals = () => {
  const tot = teamsOf().map(() => 0);
  Object.values(S.scores || {}).forEach((g) => { if (g) Object.entries(g).forEach(([t, p]) => { tot[t] += p; }); });
  return tot;
};
const isDouble = (g) => S.config && S.config.double && g === GAMES.length - 1;

function render() {
  if (!S.config || !S.state) return;
  const st = S.state;
  const n = Object.keys(S.players).length;
  $("#topinfo").textContent = `방 번호 ${S.code} · 참가 ${n}명`;
  const tot = totals();
  $("#topscore").innerHTML = st.phase === "lobby" ? "" : teamsOf().map((t, i) => chip(i, ` ${tot[i]}`)).join(" ");
  const key = `${st.phase}:${st.game ?? ""}:${st.round ?? 0}:${st.startAt ?? ""}`;
  Music.play(st.phase === "play" ? GAMES[st.game].key : st.phase);
  if (key !== screenKey) {
    screenKey = key;
    stopRunner();
    ({ lobby: viewLobby, teams: viewTeams, intro: viewIntro, play: viewPlay, result: viewResult, final: viewFinal }[st.phase] || viewLobby)(true);
  } else {
    ({ lobby: viewLobby, teams: viewTeams, result: viewResult, final: viewFinal }[st.phase] || (() => {}))(false);
  }
}

function setBar(buttons) {
  bar.innerHTML = "";
  buttons.forEach(([label, fn, cls]) => {
    const b = document.createElement("button");
    b.className = "btn " + (cls || "");
    b.textContent = label;
    b.onclick = fn;
    if (!cls) b.id = "primary";
    bar.appendChild(b);
  });
}
document.addEventListener("keydown", (e) => {
  if (e.code === "Space" && document.activeElement.tagName !== "INPUT") {
    e.preventDefault();
    const p = $("#primary"); if (p && !p.disabled) p.click();
  }
});

// ---------- 대기실 ----------
function viewLobby(fresh) {
  if (fresh) {
    const url = playerUrl(S.code);
    main.innerHTML = `
      <div class="lobby">
        <div class="center card-box" style="gap:10px">
          <div class="qr" id="qr"></div>
          <div class="muted">휴대폰 카메라로 QR을 찍거나 아래 번호를 입력하세요</div>
          <div class="code">${S.code}</div>
          <div class="muted" style="font-size:13px;word-break:break-all">${esc(url)}</div>
        </div>
        <div class="card-box" style="display:flex;flex-direction:column;gap:14px;min-height:0">
          <div style="display:flex;justify-content:space-between;align-items:center">
            <h2 style="margin:0">들어온 친구들 <span id="cnt"></span></h2>
            <div class="preview" id="teamcnt"></div>
          </div>
          <div class="plist" id="plist"></div>
        </div>
      </div>`;
    const qr = qrcode(0, "M"); qr.addData(url); qr.make();
    $("#qr").innerHTML = qr.createImgTag(8, 0);
    setBar([["팀 확정하기", confirmTeams]]);
  }
  const list = Object.entries(S.players).sort((a, b) => (a[1].joined || 0) - (b[1].joined || 0));
  $("#cnt").textContent = `${list.length} / ${S.config.total}`;
  const ro = rosters(S.players, teamsOf().length);
  $("#teamcnt").innerHTML = teamsOf().map((t, i) => chip(i, ` ${ro[i].length}/${t.cap}`)).join("");
  $("#plist").innerHTML = list.map(([id, p]) => `
    <div class="pname ${p.online === false ? "off" : ""}">
      ${p.team >= 0 ? chip(p.team, "") : '<span class="chip" style="background:#334155">카드 고르는 중</span>'}
      ${esc(p.name)}<button class="x" data-id="${id}" title="내보내기">✕</button>
    </div>`).join("") || '<div class="muted">아직 아무도 없어요. QR을 찍어 들어오세요!</div>';
  main.querySelectorAll(".x").forEach((b) => (b.onclick = () => kick(b.dataset.id)));
}

async function kick(id) {
  const p = S.players[id];
  if (!p || !confirm(`${p.name} 님을 내보낼까요?`)) return;
  const upd = { [`players/${id}`]: null };
  if (p.card != null) upd[`cards/${p.card}/by`] = null;
  await update(R(S.code), upd);
}

// 카드를 안 뒤집은 사람은 인원이 가장 적은 팀에 넣기
async function confirmTeams() {
  const ro = rosters(S.players, teamsOf().length);
  const counts = ro.map((r) => r.length);
  const upd = {};
  Object.entries(S.players).filter(([, p]) => !(p.team >= 0)).forEach(([id]) => {
    let best = 0;
    counts.forEach((c, i) => { if (c / teamsOf()[i].cap < counts[best] / teamsOf()[best].cap) best = i; });
    counts[best]++;
    upd[`players/${id}/team`] = best;
  });
  upd.state = { phase: "teams" };
  await update(R(S.code), upd);
}

// ---------- 팀 발표 ----------
function viewTeams(fresh) {
  const ro = rosters(S.players, teamsOf().length);
  main.innerHTML = `<h1 style="text-align:center;margin:0 0 20px">우리 팀을 확인하세요!</h1>
    <div class="teams">${teamsOf().map((t, i) => `
      <div class="team-col" style="border-color:${t.color}"><h3 style="color:${t.color}">${t.name}팀</h3>
      ${ro[i].map((p) => `<div>${esc(p.name)}</div>`).join("") || '<div class="muted">-</div>'}</div>`).join("")}
    </div>`;
  if (fresh) setBar([["첫 게임으로", () => goIntro(0)], ["대기실로 돌아가기", () => update(R(S.code), { state: { phase: "lobby" } }), "ghost"]]);
}

const goIntro = (g, round = 0) => set(R(S.code, "state"), { phase: "intro", game: g, round });
const roundsOf = (g) => Object.keys(S.results || {}).filter((k) => k.startsWith(`r${g}_`)).map((k) => +k.split("_")[1]);
const roundLabel = (st) => (st.round ? ` (${st.round + 1}회차)` : "");

// 숫자 순서 게임 크기 (16, 25, 36)
let orderN = +(localStorage.getItem("tg_orderN") || 16);
const ORDER_LIMITS = { 16: 60000, 25: 90000, 36: 120000 };

function viewIntro() {
  const g = S.state.game, G = GAMES[g];
  main.innerHTML = `<div class="center intro">
    <div class="muted" style="font-size:24px">${g + 1}번째 게임${roundLabel(S.state)}</div>
    <div class="icon">${G.icon}</div><h1>${G.title}</h1>
    ${isDouble(g) ? '<div class="badge2x">점수 2배!</div>' : ""}
    <p>${G.rule}</p>
    ${G.key === "order" ? `<div class="sizes">${[16, 25, 36].map((n) => `<button class="btn ${n === orderN ? "" : "ghost"}" data-n="${n}">1~${n}</button>`).join("")}</div>` : ""}
    </div>`;
  main.querySelectorAll(".sizes button").forEach((b) => (b.onclick = () => {
    orderN = +b.dataset.n; localStorage.setItem("tg_orderN", orderN); viewIntro();
  }));
  setBar([["게임 시작 (스페이스바)", () => startGame(g)], ["건너뛰기", () => (g + 1 < GAMES.length ? goIntro(g + 1) : set(R(S.code, "state"), { phase: "final" })), "ghost"]]);
}

// ---------- 게임 시작 ----------
async function startGame(g) {
  const ro = rosters(S.players, teamsOf().length);
  const startAt = now() + COUNTDOWN_MS;
  const round = S.state.round || 0, rk = roundKey({ game: g, round });
  const seed = Math.floor(Math.random() * 1e9);
  const upd = { [`g/${rk}`]: { seed, n: orderN }, [`results/${rk}`]: null, [`scores/${rk}`]: null };
  if (GAMES[g].key === "pinball") {
    const list = shuffle(ro.flat()).map((p) => ({ id: p.id, name: p.name, team: p.team }));
    upd[`g/${rk}`] = { balls: list };
  }
  if (GAMES[g].key === "gugu") {
    const t = {}, order = {};
    ro.forEach((r, i) => {
      order[i] = r.map((p) => p.id);
      t[i] = { a: 2 + Math.floor(Math.random() * 8), b: 1 + Math.floor(Math.random() * 9), turn: 0, n: 0, at: startAt };
    });
    upd[`g/${rk}`] = { t, order };
  }
  upd.state = { phase: "play", game: g, round, startAt };
  await update(R(S.code), upd);
}

function stopRunner() { if (runner) { runner.stop(); runner = null; } }

function viewPlay() {
  const g = S.state.game, startAt = S.state.startAt;
  const key = GAMES[g].key;
  const gk = roundKey(S.state);
  runner = ({ pinball: runPinball, taps: runTaps, stop: runStop, gugu: runGugu, order: runTimed, puzzle: runTimed, memory: runTimed })[key](g, startAt, gk);
  setBar([["지금 끝내고 결과 보기", () => runner && runner.finish(), "ghost"], ["다시 시작", () => startGame(g), "ghost"]]);
}

// 공통: 카운트다운 오버레이 + 매 프레임 실행
function loop(startAt, frame) {
  const ov = document.createElement("div");
  ov.className = "overlay"; main.appendChild(ov);
  let alive = true, raf;
  const tick = () => {
    if (!alive) return;
    const left = startAt - now();
    if (left > 0) {
      ov.classList.remove("hidden");
      const txt = Math.ceil(left / 1000 - 0.5) || "시작!";
      if (ov.textContent !== String(txt)) Music.beep(txt === "시작!" ? 1320 : 660, txt === "시작!" ? 0.4 : 0.15);
      ov.textContent = txt;
    } else if (left > -700) ov.textContent = "시작!";
    else ov.classList.add("hidden");
    frame(now() - startAt);
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  return () => { alive = false; cancelAnimationFrame(raf); };
}

function teamMembers() { return rosters(S.players, teamsOf().length); }

async function finishGame(g, rows, higherIsBetter) {
  rankRows(rows, higherIsBetter);
  const n = teamsOf().length, scores = {};
  rows.forEach((r) => { r.pts = pointsFor(r.rank, n, isDouble(g)); scores[r.team] = r.pts; });
  const rk = roundKey(S.state);
  await update(R(S.code), { [`results/${rk}`]: rows, [`scores/${rk}`]: scores, state: { phase: "result", game: g, round: S.state.round || 0 } });
}

// ---------- 1. 핀볼 ----------
function runPinball(g, startAt, gk) {
  main.innerHTML = `<div class="pinball-host">
    <canvas id="cv"></canvas>
    <div class="side card-box"><h3>살아남은 공</h3><div id="alive"></div><h3 style="margin-top:20px">탈락</h3><div class="feed" id="feed"></div></div></div>`;
  const cv = $("#cv"), ctx = cv.getContext("2d");
  let sim = null, ended = false, lastSend = 0, lastT = performance.now(), outUpd = {}, slow = 1;
  const cam = PB.makeCam(), used = new Set(), feed = [];
  const offBalls = onValue(R(S.code, `g/${gk}/balls`), (s) => { if (!sim && s.val()) sim = PB.createSim(s.val()); });
  const offBump = onValue(R(S.code, `g/${gk}/bump`), (s) => {
    Object.keys(s.val() || {}).forEach((id) => { if (!used.has(id) && sim && now() > startAt) { used.add(id); PB.bump(sim, id); } });
  });
  const stopLoop = loop(startAt, (el) => {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const w = Math.round(cv.clientWidth * dpr), h = Math.round(cv.clientHeight * dpr);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const t = performance.now(), dt = Math.min(0.05, (t - lastT) / 1000); lastT = t;
    if (!sim) return;
    const alive = sim.balls.filter((b) => b.alive);
    // 2개 남고 골대 근처면 슬로모션
    let want = 1, zoom = 1;
    if (!ended && alive.length === 2 && alive.some((b) => b.y > PB.C.goalY - 260)) want = 0.45;
    if (ended) { want = 0.35; zoom = 1.35; }
    slow += (want - slow) * Math.min(1, dt * 6);
    if (el > 0) {
      PB.step(sim, dt, (b) => {
        outUpd[`out/${b.id}`] = sim.out.length;
        feed.unshift(`${chip(b.team)} ${esc(b.name)}`);
      }, slow);
      if (!ended && (sim.balls.filter((b) => b.alive).length <= 1 || sim.t > 180)) { ended = true; setTimeout(finish, 2500); }
    }
    const focus = PB.lastBall(sim.balls);
    PB.follow(cam, focus, dt, zoom);
    if (t - lastSend > 100) {
      lastSend = t;
      update(R(S.code, `g/${gk}`), { f: { s: PB.encode(sim), t: +sim.t.toFixed(3), e: ended ? 1 : 0 }, ...outUpd });
      outUpd = {};
      const cnt = teamsOf().map((x, i) => sim.balls.filter((b) => b.team === i && b.alive).length);
      $("#alive").innerHTML = teamsOf().map((x, i) => `<div class="alive-row">${chip(i)} <b>${cnt[i]}</b>개</div>`).join("")
        + (ended && focus ? `<div style="margin-top:14px;font-size:26px;font-weight:900;color:#ffd23f">👑 ${esc(focus.name)}</div>` : "");
      $("#feed").innerHTML = feed.slice(0, 16).join("<br>");
    }
    const drawn = sim.balls.map((b) => ({ ...b, color: teamsOf()[b.team].color }));
    PB.draw(ctx, cv.width, cv.height, drawn, sim.t, cam, { dpr, focus: focus ? drawn[sim.balls.indexOf(focus)] : null });
  });
  function finish() {
    if (!sim) return;
    const alive = sim.balls.filter((b) => b.alive).sort((a, b) => a.y - b.y);
    const rows = teamsOf().map((x, i) => {
      const mine = sim.balls.filter((b) => b.team === i);
      if (!mine.length) return { team: i, score: -1, label: "-" };
      const al = alive.filter((b) => b.team === i);
      if (al.length) {
        const top = alive.indexOf(al[0]);
        return { team: i, score: 100000 - top, label: top === 0 ? `👑 최후 생존: ${al[0].name}` : `생존: ${al[0].name}` };
      }
      const last = Math.max(...mine.map((b) => b.outAt));
      return { team: i, score: last, label: `마지막 공 ${sec(last * 1000, 1)}초에 탈락` };
    });
    ended = true;
    finishGame(g, rows, true);
  }
  return { stop() { stopLoop(); offBalls(); offBump(); }, finish };
}

// ---------- 2. 연타 레이스 ----------
const TAP_GOAL = 100, TAP_LIMIT = 20000;
function runTaps(g, startAt, gk) {
  const ro = teamMembers();
  main.innerHTML = `<div class="race">
    <div style="text-align:center;font-size:40px;font-weight:900" id="clock"></div>
    ${teamsOf().map((t, i) => `<div class="lane"><div class="fill" id="fill${i}" style="background:${t.color};width:0"></div>
      <div class="lbl" style="color:${t.color}">${t.name}</div><div class="goal"></div>
      <div class="val" id="val${i}"></div><div class="runner" id="run${i}" style="left:8%">${hamster(t.color, darker(t.color))}</div></div>`).join("")}</div>`;
  let taps = {}, done = {}, ended = false;
  const off = onValue(R(S.code, `g/${gk}/taps`), (s) => { taps = s.val() || {}; });
  const avg = (i) => ro[i].length ? ro[i].reduce((a, p) => a + (taps[p.id] || 0), 0) / ro[i].length : 0;
  const stopLoop = loop(startAt, (el) => {
    if (ended) return;
    $("#clock").textContent = el < 0 ? "준비!" : `${Math.max(0, (TAP_LIMIT - el) / 1000).toFixed(1)}초`;
    teamsOf().forEach((t, i) => {
      const a = avg(i), p = Math.min(1, a / TAP_GOAL);
      if (p >= 1 && done[i] == null && el > 0) done[i] = el;
      $(`#run${i}`).style.left = `${6 + p * 84}%`;
      $(`#run${i}`).classList.toggle("moving", el > 0 && done[i] == null);
      $(`#run${i}`).classList.toggle("won", done[i] != null);
      $(`#fill${i}`).style.width = `${p * 90}%`;
      $(`#val${i}`).textContent = done[i] != null ? `🏁 ${sec(done[i])}초` : `${a.toFixed(0)}`;
    });
    const all = teamsOf().every((t, i) => done[i] != null || !ro[i].length);
    if (el > TAP_LIMIT || all) { ended = true; setTimeout(finish, 1200); }
  });
  function finish() {
    ended = true;
    const rows = teamsOf().map((t, i) => done[i] != null
      ? { team: i, score: 1e6 - done[i], label: `결승선 도착 ${sec(done[i])}초` }
      : { team: i, score: avg(i), label: `평균 ${avg(i).toFixed(1)}회 (도착 못함)` });
    finishGame(g, rows, true);
  }
  return { stop() { stopLoop(); off(); }, finish };
}

// ---------- 3. 10초 멈추기 ----------
const STOP_LIMIT = 25000;
function runStop(g, startAt, gk) {
  const ro = teamMembers();
  main.innerHTML = `<div class="center" style="height:100%;gap:20px">
    <div style="font-size:40px;font-weight:800">마음속으로 10초를 세고 STOP!</div>
    <div class="bigclock" id="clock">0.0</div>
    <div class="progress-teams" id="prog"></div></div>`;
  let rec = {}, ended = false;
  const off = onValue(R(S.code, `g/${gk}/rec`), (s) => { rec = s.val() || {}; });
  const stopLoop = loop(startAt, (el) => {
    if (ended) return;
    $("#clock").textContent = el < 0 ? "0.0" : el < 3000 ? (el / 1000).toFixed(1) : "???";
    $("#prog").innerHTML = teamsOf().map((t, i) => chip(i, ` ${ro[i].filter((p) => rec[p.id] != null).length}/${ro[i].length}`)).join("");
    const all = ro.flat().every((p) => rec[p.id] != null);
    if (el > STOP_LIMIT || (all && el > 0)) { ended = true; setTimeout(finish, 800); }
  });
  function finish() {
    ended = true;
    const rows = teamsOf().map((t, i) => {
      if (!ro[i].length) return { team: i, score: 1e9, label: "-" };
      const errs = ro[i].map((p) => (rec[p.id] != null ? Math.abs(rec[p.id] - 10000) : 10000));
      const a = errs.reduce((x, y) => x + y, 0) / errs.length;
      return { team: i, score: a, label: `평균 오차 ${sec(a)}초`,
        detail: ro[i].map((p) => `${esc(p.name)} ${rec[p.id] != null ? sec(rec[p.id]) + "초" : "안 누름"}`).join(" · ") };
    });
    finishGame(g, rows, false);
  }
  return { stop() { stopLoop(); off(); }, finish };
}

// ---------- 4. 구구단 릴레이 ----------
const GUGU_LIMIT = 60000;
function runGugu(g, startAt, gk) {
  main.innerHTML = `<div class="center" style="height:100%;gap:10px">
    <div style="font-size:40px;font-weight:800" id="msg">팀별로 준비!</div>
    <div class="bigclock" id="clock">60</div></div>`;
  let t = {}, ended = false;
  const off = onValue(R(S.code, `g/${gk}/t`), (s) => { t = s.val() || {}; });
  const stopLoop = loop(startAt, (el) => {
    if (ended) return;
    $("#clock").textContent = el < 0 ? "60" : Math.max(0, Math.ceil((GUGU_LIMIT - el) / 1000));
    $("#msg").textContent = el < 0 ? "팀별로 준비!" : el < 2000 ? "시작!" : "순서대로 풀어요!";
    if (el > GUGU_LIMIT + 800) { ended = true; $("#msg").textContent = "그만!"; setTimeout(finish, 1200); }
  });
  function finish() {
    ended = true;
    const ro = teamMembers();
    const rows = teamsOf().map((x, i) => ({ team: i, score: ro[i].length ? (t[i] ? t[i].n : 0) : -1, label: `${t[i] ? t[i].n : 0}문제 맞힘` }));
    finishGame(g, rows, true);
  }
  return { stop() { stopLoop(); off(); }, finish };
}

// ---------- 5. 1~16 순서대로 ----------
// 개인 기록 게임 (숫자 순서, 퍼즐, 짝맞추기): 팀 평균 시간으로 순위
const TIMED = {
  order: { title: (n) => `1부터 ${n}까지 순서대로!`, limit: (n) => ORDER_LIMITS[n] || 60000 },
  puzzle: { title: () => "그림 퍼즐을 완성하세요!", limit: () => 180000 },
  memory: { title: () => "같은 그림 짝을 모두 찾으세요!", limit: () => 120000 },
};
function runTimed(g, startAt, gk) {
  const ro = teamMembers(), T = TIMED[GAMES[g].key];
  const n = GAMES[g].key === "order" ? orderN : 0, LIMIT = T.limit(n);
  main.innerHTML = `<div class="center" style="height:100%;gap:20px">
    <div style="font-size:40px;font-weight:800">${T.title(n)}</div>
    <div class="bigclock" id="clock">0.0</div>
    <div class="muted" style="font-size:22px">제한 시간 ${LIMIT / 1000}초</div>
    <div class="progress-teams" id="prog"></div></div>`;
  let rec = {}, ended = false;
  const off = onValue(R(S.code, `g/${gk}/rec`), (s) => { rec = s.val() || {}; });
  const stopLoop = loop(startAt, (el) => {
    if (ended) return;
    $("#clock").textContent = el < 0 ? "0.0" : (Math.min(el, LIMIT) / 1000).toFixed(1);
    $("#prog").innerHTML = teamsOf().map((t, i) => chip(i, ` 완료 ${ro[i].filter((p) => rec[p.id] != null).length}/${ro[i].length}`)).join("");
    const all = ro.flat().every((p) => rec[p.id] != null);
    if (el > LIMIT + 500 || (all && el > 0)) { ended = true; setTimeout(finish, 800); }
  });
  function finish() {
    ended = true;
    const rows = teamsOf().map((t, i) => {
      if (!ro[i].length) return { team: i, score: 1e9, label: "-" };
      const ts = ro[i].map((p) => (rec[p.id] != null ? rec[p.id] : LIMIT));
      const a = ts.reduce((x, y) => x + y, 0) / ts.length;
      return { team: i, score: a, label: `평균 ${sec(a)}초`,
        detail: ro[i].map((p) => `${esc(p.name)} ${rec[p.id] != null ? sec(rec[p.id]) + "초" : "못 끝냄"}`).join(" · ") };
    });
    finishGame(g, rows, false);
  }
  return { stop() { stopLoop(); off(); }, finish };
}

// ---------- 결과 ----------
function viewResult(fresh) {
  const g = S.state.game, round = S.state.round || 0, rows = S.results[roundKey(S.state)];
  if (fresh) {
    const last = g + 1 >= GAMES.length;
    setBar([[last ? "최종 결과 보기" : "다음 게임", () => (last ? set(R(S.code, "state"), { phase: "final" }) : goIntro(g + 1))],
      ["↺ 다시 하기 (이번 기록 지움)", () => goIntro(g, round), "ghost"],
      ["＋ 한 번 더 하기 (기록 유지)", () => goIntro(g, Math.max(round, ...roundsOf(g)) + 1), "ghost"]]);
  }
  if (!rows) { main.innerHTML = '<h1 style="text-align:center">결과 집계 중…</h1>'; return; }
  const tot = totals();
  const medal = (r) => ["", "🥇", "🥈", "🥉"][r] || r;
  main.innerHTML = `<h1 style="text-align:center;margin:0 0 6px">${GAMES[g].icon} ${GAMES[g].title}${roundLabel(S.state)} 결과 ${isDouble(g) ? '<span class="badge2x">2배</span>' : ""}</h1>
    <div class="muted" style="text-align:center;margin-bottom:16px">게임 ${g + 1} / ${GAMES.length}</div>
    <table class="res"><tr><th>순위</th><th>팀</th><th>기록</th><th>이번 점수</th><th>누적</th></tr>
    ${rows.map((r) => `<tr><td class="rank">${medal(r.rank)}</td><td>${chip(r.team)}</td>
      <td>${esc(r.label)}${r.detail ? `<div class="detail">${r.detail}</div>` : ""}</td>
      <td><b>+${r.pts}</b></td><td><b>${tot[r.team]}</b></td></tr>`).join("")}</table>`;
}

function viewFinal(fresh) {
  const tot = totals();
  const rows = rankRows(teamsOf().map((t, i) => ({ team: i, score: tot[i] })), true);
  const ro = teamMembers();
  const pod = [rows[1], rows[0], rows[2]].filter(Boolean);
  const hgt = { 1: 240, 2: 180, 3: 130 };
  main.innerHTML = `<h1 style="text-align:center;margin:0">🏆 최종 결과 🏆</h1>
    <div class="podium">${pod.map((r) => `<div class="p" style="height:${hgt[r.rank] || 140}px;background:${teamsOf()[r.team].color}">
      <div class="m">${["", "🥇", "🥈", "🥉"][r.rank] || r.rank}</div><div class="n">${teamsOf()[r.team].name}팀</div><div class="s">${r.score}점</div></div>`).join("")}</div>
    <table class="res" style="margin-top:24px"><tr><th>순위</th><th>팀</th><th>팀원</th><th>총점</th></tr>
    ${rows.map((r) => `<tr><td class="rank">${r.rank}</td><td>${chip(r.team)}</td><td class="detail">${ro[r.team].map((p) => esc(p.name)).join(", ")}</td><td><b>${r.score}</b></td></tr>`).join("")}</table>`;
  if (fresh) setBar([["처음 게임부터 다시", async () => { await update(R(S.code), { results: null, scores: null, g: null }); goIntro(0); }, "ghost"]]);
}

// ---------- 시작 ----------
// 배경음악 켜기/끄기 (브라우저는 첫 클릭 뒤에만 소리를 허락합니다)
const muteBtn = $("#mute");
const showMute = () => { muteBtn.textContent = Music.muted ? "🔇 음악 꺼짐" : "🔊 음악 켜짐"; };
muteBtn.onclick = (e) => { e.stopPropagation(); Music.toggle(); showMute(); };
showMute();
document.addEventListener("pointerdown", () => Music.unlock());
document.addEventListener("keydown", () => Music.unlock());

// 방 종료: 방 데이터를 모두 지우고, 학생 화면에는 '방이 종료되었어요'가 나옵니다
$("#endRoom").onclick = async () => {
  if (!S.code || !confirm(`${S.code}번 방을 종료할까요?\n점수와 팀 정보가 모두 지워지고 학생들 화면도 닫힙니다.`)) return;
  const code = S.code;
  unsubs.forEach((u) => u()); unsubs = [];
  await remove(R(code));
  localStorage.removeItem("tg_host_room");
  history.replaceState(null, "", location.pathname);
  showSetup();
};

// 만든 지 12시간이 지난 방은 자동으로 정리
async function cleanOldRooms() {
  try {
    const s = await get(ref(db, "rooms"));
    const upd = {};
    Object.entries(s.val() || {}).forEach(([c, r]) => {
      if (!r || !r.config || Date.now() - (r.config.created || 0) > 12 * 3600 * 1000) upd[c] = null;
    });
    if (Object.keys(upd).length) await update(ref(db, "rooms"), upd);
  } catch (e) { console.warn(e); }
}
const qs = new URLSearchParams(location.search).get("room");
const saved = qs || localStorage.getItem("tg_host_room");
if (saved) openRoom(saved); else showSetup();
