// 배경음악: 저작권 걱정 없이 브라우저가 직접 연주하는 8비트 음악 (진행자 화면에서만 재생)
const SCALES = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10] };

// 곡 설정: bpm, 으뜸음(midi), 음계, 화음 진행(음계 도수), 드럼, 멜로디 악기, 분위기
const TRACKS = {
  lobby:  { bpm: 112, root: 60, scale: "major", prog: [0, 5, 3, 4], drum: "bounce", lead: "square", seed: 3, density: 0.55 },
  teams:  { bpm: 124, root: 62, scale: "major", prog: [0, 3, 4, 0], drum: "four", lead: "square", seed: 11, density: 0.7 },
  intro:  { bpm: 96,  root: 57, scale: "minor", prog: [0, 0, 5, 4], drum: "roll", lead: "triangle", seed: 5, density: 0.35 },
  pinball:{ bpm: 140, root: 64, scale: "major", prog: [0, 4, 5, 3], drum: "four", lead: "square", seed: 21, density: 0.75 },
  taps:   { bpm: 172, root: 60, scale: "minor", prog: [0, 5, 6, 4], drum: "fast", lead: "sawtooth", seed: 8, density: 0.85 },
  stop:   { bpm: 84,  root: 55, scale: "minor", prog: [0, 3, 0, 4], drum: "tick", lead: "triangle", seed: 2, density: 0.25 },
  gugu:   { bpm: 132, root: 65, scale: "major", prog: [0, 1, 4, 0], drum: "bounce", lead: "square", seed: 17, density: 0.65 },
  order:  { bpm: 150, root: 58, scale: "minor", prog: [0, 6, 5, 4], drum: "fast", lead: "square", seed: 29, density: 0.7 },
  puzzle: { bpm: 108, root: 63, scale: "major", prog: [0, 2, 3, 4], drum: "soft", lead: "triangle", seed: 13, density: 0.5 },
  memory: { bpm: 126, root: 67, scale: "major", prog: [0, 5, 1, 4], drum: "bounce", lead: "triangle", seed: 31, density: 0.6 },
  result: { bpm: 118, root: 60, scale: "major", prog: [0, 3, 4, 4], drum: "four", lead: "square", seed: 41, density: 0.6 },
  final:  { bpm: 130, root: 62, scale: "major", prog: [0, 4, 5, 3], drum: "four", lead: "square", seed: 7, density: 0.8 },
};

let ctx = null, master = null, cur = null, timer = null, muted = false;
try { muted = localStorage.getItem("tg_mute") === "1"; } catch (e) {}

const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

function rand(seed) { let a = seed * 9301 + 49297; return () => ((a = (a * 9301 + 49297) % 233280) / 233280); }

// 곡을 16스텝 × 4마디 악보로 만들기 (같은 이름이면 항상 같은 곡)
function compose(t) {
  const r = rand(t.seed), sc = SCALES[t.scale];
  const note = (deg, oct = 0) => t.root + sc[((deg % 7) + 7) % 7] + 12 * (Math.floor(deg / 7) + oct);
  // 2마디 멜로디 동기를 만들고 반복하며 살짝 바꾸기
  const motif = [];
  for (let s = 0; s < 32; s++) motif.push(r() < t.density && (s % 2 === 0 || r() < 0.3) ? Math.floor(r() * 8) : null);
  const bars = t.prog.map((deg, bar) => {
    const steps = [];
    for (let s = 0; s < 16; s++) {
      const m = motif[(bar % 2) * 16 + s];
      const chord = [deg, deg + 2, deg + 4];
      steps.push({
        bass: s % 4 === 0 ? note(deg, -2) : s % 4 === 2 && t.drum !== "tick" ? note(deg + 4, -2) : null,
        arp: s % 2 === 0 ? note(chord[(s / 2) % 3], -1) : null,
        lead: m === null ? null : note(bar === 3 && s > 11 ? deg : chord[m % 3] + (m > 5 ? 7 : 0) + (bar >= 2 && m === 4 ? 1 : 0), 0),
      });
    }
    return steps;
  });
  return bars.flat();
}

function tone(freq, time, dur, type, vol) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, time);
  g.gain.setValueAtTime(0.0001, time);
  g.gain.exponentialRampToValueAtTime(vol, time + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
  o.connect(g); g.connect(master); o.start(time); o.stop(time + dur + 0.02);
}
let noiseBuf = null;
function noise(time, dur, vol, hp) {
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.3, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noiseBuf; f.type = "highpass"; f.frequency.value = hp;
  g.gain.setValueAtTime(vol, time); g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
  s.connect(f); f.connect(g); g.connect(master); s.start(time); s.stop(time + dur + 0.02);
}
function kick(time) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.frequency.setValueAtTime(150, time); o.frequency.exponentialRampToValueAtTime(40, time + 0.12);
  g.gain.setValueAtTime(0.5, time); g.gain.exponentialRampToValueAtTime(0.0001, time + 0.15);
  o.connect(g); g.connect(master); o.start(time); o.stop(time + 0.16);
}
function drums(kind, s, time) {
  const K = { four: [0, 4, 8, 12], bounce: [0, 6, 8], fast: [0, 4, 8, 10, 12], soft: [0, 8], roll: [0], tick: [] }[kind] || [];
  if (K.includes(s)) kick(time);
  if (["four", "bounce", "fast"].includes(kind) && (s === 4 || s === 12)) noise(time, 0.12, 0.18, 1500);
  if (kind === "fast" ? s % 1 === 0 : s % 2 === 0) noise(time, 0.03, kind === "soft" ? 0.03 : 0.06, 7000);
  if (kind === "roll" && s >= 8) noise(time, 0.05, 0.04 + s * 0.006, 3000);
  if (kind === "tick" && s % 4 === 0) tone(s % 8 ? 1500 : 1900, time, 0.04, "square", 0.05);
}

function start(name) {
  const t = TRACKS[name]; if (!t) return;
  const song = compose(t), stepDur = 60 / t.bpm / 4;
  let i = 0, next = ctx.currentTime + 0.08;
  clearInterval(timer);
  timer = setInterval(() => {
    while (next < ctx.currentTime + 0.15) {
      const st = song[i % song.length], s = i % 16;
      if (st.bass) tone(hz(st.bass), next, stepDur * 1.8, "triangle", 0.22);
      if (st.arp) tone(hz(st.arp), next, stepDur * 0.9, "square", 0.035);
      if (st.lead) tone(hz(st.lead), next, stepDur * 1.6, t.lead, t.lead === "sawtooth" ? 0.05 : 0.07);
      drums(t.drum, s, next);
      next += stepDur; i++;
    }
  }, 25);
}

export const Music = {
  play(name) {
    if (cur === name) return;
    cur = name;
    if (!ctx || muted) return;
    master.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.05);
    setTimeout(() => { if (cur !== name || muted) return; master.gain.setTargetAtTime(0.5, ctx.currentTime, 0.1); start(name); }, 200);
  },
  // 버튼을 누른 순간에 불러야 브라우저가 소리를 허락합니다
  unlock() {
    if (!ctx) {
      try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
      master = ctx.createGain(); master.gain.value = muted ? 0 : 0.5;
      const comp = ctx.createDynamicsCompressor(); master.connect(comp); comp.connect(ctx.destination);
      if (cur && !muted) start(cur);
    }
    if (ctx.state === "suspended") ctx.resume();
  },
  toggle() {
    muted = !muted;
    try { localStorage.setItem("tg_mute", muted ? "1" : "0"); } catch (e) {}
    if (!ctx) this.unlock();
    if (!ctx) return muted;
    if (muted) { clearInterval(timer); master.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.05); }
    else { master.gain.setTargetAtTime(0.5, ctx.currentTime, 0.05); if (cur) start(cur); }
    return muted;
  },
  get muted() { return muted; },
  // 짧은 효과음
  beep(f = 880, d = 0.15) { if (ctx && !muted) tone(f, ctx.currentTime, d, "square", 0.08); },
};
