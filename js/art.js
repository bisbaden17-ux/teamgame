// 그림: 달리는 햄찌, 슬라이딩 퍼즐 그림, 짝맞추기 카드 그림

// 동글동글 햄찌 (c: 팀 색, d: 진한 팀 색). 애니메이션은 css의 .bob/.legA/.legB/.armA
export function hamster(c, d) {
  return `<svg viewBox="0 0 100 100" class="ham">
    <g class="legB"><rect x="50" y="78" width="10" height="16" rx="5" fill="${d}"/></g>
    <g class="bob">
      <circle cx="18" cy="62" r="6" fill="${c}"/>
      <circle cx="36" cy="26" r="10" fill="${c}"/><circle cx="36" cy="26" r="5" fill="#fda4af"/>
      <circle cx="66" cy="24" r="10" fill="${c}"/><circle cx="66" cy="24" r="5" fill="#fda4af"/>
      <ellipse cx="50" cy="56" rx="34" ry="30" fill="${c}"/>
      <ellipse cx="56" cy="64" rx="20" ry="17" fill="#fff" opacity=".7"/>
      <circle cx="58" cy="46" r="4.5" fill="#111"/><circle cx="76" cy="46" r="4.5" fill="#111"/>
      <circle cx="59.5" cy="44.5" r="1.6" fill="#fff"/><circle cx="77.5" cy="44.5" r="1.6" fill="#fff"/>
      <ellipse cx="54" cy="55" rx="5" ry="3" fill="#fb7185" opacity=".7"/><ellipse cx="82" cy="55" rx="4" ry="3" fill="#fb7185" opacity=".7"/>
      <path d="M66 52 q2 3 4 0" stroke="#111" stroke-width="2" fill="none" stroke-linecap="round"/>
      <g class="armA"><rect x="70" y="66" width="8" height="13" rx="4" fill="${d}"/></g>
    </g>
    <g class="legA"><rect x="36" y="78" width="10" height="16" rx="5" fill="${d}"/></g>
  </svg>`;
}

// 진한 색 만들기
export function darker(hex, k = 0.72) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.round(((n >> 16) & 255) * k), g = Math.round(((n >> 8) & 255) * k), b = Math.round((n & 255) * k);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

// 슬라이딩 퍼즐 그림: 무지개 언덕 위의 햄찌 집 (칸마다 다른 모양이 보이도록 구성)
const SCENE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#60a5fa"/><stop offset="1" stop-color="#bae6fd"/></linearGradient>
    <linearGradient id="hill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4ade80"/><stop offset="1" stop-color="#15803d"/></linearGradient>
  </defs>
  <rect width="400" height="400" fill="url(#sky)"/>
  <g fill="none" stroke-width="14" opacity=".9">
    <path d="M-20 260 A220 220 0 0 1 420 260" stroke="#ef4444"/>
    <path d="M-6 260 A206 206 0 0 1 406 260" stroke="#f97316"/>
    <path d="M8 260 A192 192 0 0 1 392 260" stroke="#facc15"/>
    <path d="M22 260 A178 178 0 0 1 378 260" stroke="#22c55e"/>
    <path d="M36 260 A164 164 0 0 1 364 260" stroke="#3b82f6"/>
    <path d="M50 260 A150 150 0 0 1 350 260" stroke="#a855f7"/>
  </g>
  <g transform="translate(330 62)">
    <g stroke="#fbbf24" stroke-width="6" stroke-linecap="round">
      <path d="M0 -50V-38M0 38V50M-50 0H-38M38 0H50M-35 -35L-27 -27M27 27L35 35M-35 35L-27 27M27 -27L35 -35"/>
    </g>
    <circle r="30" fill="#fde047"/><circle cx="-10" cy="-4" r="3.5" fill="#92400e"/><circle cx="10" cy="-4" r="3.5" fill="#92400e"/>
    <path d="M-10 8 q10 9 20 0" stroke="#92400e" stroke-width="3" fill="none" stroke-linecap="round"/>
  </g>
  <g fill="#fff"><ellipse cx="70" cy="70" rx="38" ry="18"/><ellipse cx="96" cy="58" rx="24" ry="18"/><ellipse cx="200" cy="40" rx="30" ry="14"/><ellipse cx="220" cy="32" rx="18" ry="14"/></g>
  <path d="M0 300 Q100 230 200 290 T400 270 V400 H0Z" fill="url(#hill)"/>
  <path d="M0 340 Q120 300 240 340 T400 330 V400 H0Z" fill="#16a34a"/>
  <g transform="translate(250 220)">
    <rect x="0" y="40" width="100" height="80" fill="#fef3c7" stroke="#78350f" stroke-width="4"/>
    <path d="M-12 44 L50 -6 L112 44Z" fill="#dc2626" stroke="#7f1d1d" stroke-width="4" stroke-linejoin="round"/>
    <rect x="38" y="76" width="26" height="44" rx="12" fill="#a16207"/>
    <rect x="12" y="56" width="20" height="20" fill="#7dd3fc" stroke="#78350f" stroke-width="3"/>
    <rect x="70" y="56" width="20" height="20" fill="#7dd3fc" stroke="#78350f" stroke-width="3"/>
  </g>
  <g fill="#f472b6"><circle cx="40" cy="360" r="8"/><circle cx="80" cy="375" r="7"/><circle cx="360" cy="370" r="8"/></g>
  <g fill="#facc15"><circle cx="40" cy="360" r="3"/><circle cx="80" cy="375" r="3"/><circle cx="360" cy="370" r="3"/></g>
  <g transform="translate(70 230) scale(1.5)">${hamster("#fbbf24", "#b45309").replace(/<svg[^>]*>|<\/svg>/g, "")}</g>
</svg>`;
// style="..." 속성 안에 넣으므로 작은따옴표를 쓰고, 따옴표 문자는 모두 인코딩
export const PUZZLE_IMG = `url('data:image/svg+xml;charset=utf-8,${encodeURIComponent(SCENE).replace(/'/g, "%27")}')`;

// 짝맞추기 카드 그림 10가지
export const MEMORY_ICONS = ["🍎", "🐶", "⭐", "🚗", "🌈", "🎈", "🐱", "🍉", "⚽", "🎵"];
