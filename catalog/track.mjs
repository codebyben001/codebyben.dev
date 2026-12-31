// One coordinate system for the drawing and the rolling token. Consecutive
// scenes meet at a common port, including the return from the check loop.
const rail = (id, d, end) => `<g class="guide">
  <path id="rail-${id}" data-end="${end}" d="${d}" pathLength="1"/>
  <use href="#rail-${id}" class="channel"/>
  <use href="#rail-${id}" class="wire"/>
  <use href="#rail-${id}" class="trail" stroke-dasharray="1" stroke-dashoffset="1"/>
</g>`;

const station = (x, y, id) => `<g transform="translate(${x} ${y})" data-station="${id}">
  <circle r="13"/><circle class="hub" r="5"/>
</g>`;

function branch([id, label, y]) {
  const d = `M404 150 C364 150 390 ${y} 322 ${y} L198 ${y} C130 ${y} 156 150 116 150`;
  return `<g data-plan-branch="${id}">
    <path d="${d}"/><path class="signal" d="${d}" pathLength="1" stroke-dasharray="1" stroke-dashoffset="1"/>
    <rect x="168" y="${y - 19}" width="184" height="38" rx="19"/>
    <text x="260" y="${y + 6}">${label}</text>
  </g>`;
}

function scene(name, label, layers) {
  return `<g data-track-stage="${name}" data-label="${label}" opacity="${name === "launch" ? 1 : 0}">${layers}</g>`;
}

const launch = scene(
  "launch",
  "Request",
  `
  ${rail("launch", "M54 68 C144 68 111 244 222 244 C329 244 228 54 342 54 C409 54 466 83 466 150", 1)}
  <g class="cradle" transform="translate(54 68)">
    <circle r="38" stroke-dasharray="1 5" pathLength="120"/><circle r="31"/>
  </g>
  <g class="bearing" transform="translate(222 244)"><circle cy="-44" r="25"/><circle cy="-44" r="5"/></g>
  <path class="chevron" d="M86 147 l13 5 5 -13 M377 81 l5 12 12 -5"/>
  ${station(466, 150, "launch")}
  <text x="449" y="196">Plan</text>
`,
);

const plan = scene(
  "plan",
  "Plan",
  `
  ${[
    ["review", "Review evidence", 39],
    ["verify", "Checks", 92],
    ["compare", "Compare", 208],
    ["inspect", "Inspect", 261],
  ]
    .map(branch)
    .join("")}
  ${rail("plan", "M466 150 C466 189 434 150 404 150 L116 150 C86 150 54 111 54 150", 2)}
  ${station(466, 150, "entry")}${station(54, 150, "exit-plan")}
  ${station(404, 150, "split")}${station(116, 150, "join")}
`,
);

const review = scene(
  "review",
  "Review",
  `
  ${rail("review", "M54 150 C54 250 155 284 219 197 L301 103 C365 16 466 50 466 150", 3)}
  <g class="lens" transform="translate(260 150)">
    <circle r="77" stroke-dasharray="2 8" pathLength="480"/>
    <circle r="65" stroke-dasharray="55 45" pathLength="200"/>
    <path d="M-39 -18 h-10 v-10 M39 18 h10 v10"/>
  </g>
  <text x="111" y="98">Optional</text><text x="410" y="223">Required</text>
  ${station(54, 150, "entry")}${station(466, 150, "review")}
`,
);

const verify = scene(
  "verify",
  "Verify",
  `
  ${rail("fail", "M466 150 C466 208 439 239 380 239", 3.17)}
  ${rail("retry", "M380 239 C287 239 227 61 140 61 C75 61 75 239 140 239", 3.51)}
  ${rail("pass", "M140 239 C227 239 287 61 380 61 C461 61 461 150 380 150 L140 150", 3.91)}
  ${rail("verified", "M140 150 C100 150 54 101 54 150", 4)}
  ${station(466, 150, "entry")}${station(54, 150, "verified")}
  ${station(380, 239, "fail")}${station(140, 239, "retry")}${station(140, 150, "pass")}
  <text x="380" y="276">Fail</text><text x="140" y="276">Retry</text><text x="140" y="115">Pass</text>
`,
);

const compare = scene(
  "compare",
  "Compare + Inspect",
  `
  ${rail("compare", "M54 150 C54 197 119 197 119 150 C119 32 401 32 401 150", 4.4)}
  ${rail("inspect", "M401 150 C401 268 119 268 119 150", 4.71)}
  ${rail("joined", "M119 150 L401 150 C434 150 466 111 466 150", 5)}
  ${station(54, 150, "entry")}${station(466, 150, "joined")}
  ${station(119, 150, "inspect")}${station(401, 150, "compare")}
  <text x="260" y="35">Compare</text><text x="260" y="276">Inspect</text>
`,
);

const gate = scene(
  "gate",
  "Resume",
  `
  ${rail("gate", "M466 150 C466 245 364 252 343 192 C332 160 328 150 294 150", 5.55)}
  ${rail("exit", "M294 150 L202 150 C159 150 178 65 116 65 C78 65 120 150 54 150", 6)}
  <g class="lock"><path d="M260 59 V90 M260 210 V241"/>
  <circle cx="260" cy="90" r="12"/><circle cx="260" cy="210" r="12"/>
  <path class="gate-bar" id="gate-bar" d="M260 90 V210"/></g>
  ${station(466, 150, "entry")}${station(54, 150, "exit")}
  <path class="chevron" d="M413 184 l-12 9 12 9 M398 184 l-12 9 12 9"/>
`,
);

// Fold the six jobs back into a single circuit. These absolute curves
// generate both the measured route and its individually lit sections.
// The return through the centre terminates at the sample's playhead.
const itinerary = [
  [
    "launch",
    "Request",
    110,
    37,
    "C22 150 22 60 62 60 C86 60 78 111 108 111 C139 111 105 56 140 56 C157 56 174 61 174 84",
  ],
  ["plan", "Plan", 260, 37, "C174 108 202 108 202 84 L318 84 C318 62 346 62 346 84"],
  ["review", "Review", 409, 37, "C346 113 376 122 394 97 L418 71 C438 46 466 55 466 84"],
  [
    "verify",
    "Verify",
    441,
    275,
    "C466 117 493 111 493 150 C493 191 462 186 462 217 C462 233 454 242 438 242 C412 242 395 192 371 192 C353 192 353 242 371 242 C395 242 412 192 438 192 C461 192 461 217 438 217 L371 217 C359 217 346 204 346 217",
  ],
  ["compare", "Compare", 211, 275, "C346 242 318 242 318 217 C318 180 202 180 202 217"],
  ["inspect", "Inspect", 326, 275, "C202 254 318 254 318 217"],
  [
    "gate",
    "Human gate",
    76,
    275,
    "L202 217 C202 195 174 195 174 217 C174 244 146 245 140 229 C137 220 136 217 127 217 L102 217 C90 217 94 194 79 194 C66 194 66 217 54 217",
  ],
];
let point = "54 150";
let route = "M" + point;
const sections = [];
const miniatures = itinerary.map(([key, label, x, y, d]) => {
  sections.push(`<path data-map-rail="${key}" d="M${point} ${d}"/>`);
  point = d.split(" ").slice(-2).join(" ");
  route += " " + d;
  return `<g data-map-stop="${key}">
    <g transform="translate(${point})"><circle r="8"/><path class="tick" d="M-3 0 l2 2 4 -5"/></g>
    <text x="${x}" y="${y}">${label}</text>
  </g>`;
});
route += " C18 217 16 180 69 180 L132 180 C168 180 164 150 197 150 L260 150";

const finale = scene(
  "finale",
  "Overview",
  `
  ${rail("finale", route, 7)}
  <g class="map-detail">
    ${[49, 66, 102, 119].map((y) => `<path d="M211 84 C225 84 219 ${y} 240 ${y} L280 ${y} C301 ${y} 295 84 309 84"/>`).join("")}
    <circle cx="406" cy="84" r="20" stroke-dasharray="4 5"/>
    <path d="M115 231 V244 M115 203 V188 M115 203 H148 M202 230 V248 M318 230 V248"/>
  </g>
  ${sections.join("")}
  ${miniatures.join("")}
  <circle class="map-origin" cx="54" cy="150" r="7"/>
  <circle class="map-end" cx="260" cy="150" r="27"/>
  <text id="map-count" x="374" y="156"></text>
`,
);

export const track = `<svg id="factory-track" xmlns="http://www.w3.org/2000/svg" viewBox="0 15 520 270" aria-hidden="true">
<defs>
  <radialGradient id="glass" cx=".35" cy=".27" r=".77">
    <stop stop-color="#fff9bb"/><stop offset=".2" stop-color="#ffc459"/>
    <stop offset=".48" stop-color="#ff7317"/><stop offset=".77" stop-color="#bd2905"/>
    <stop offset=".91" stop-color="#8e2107"/><stop offset="1" stop-color="#ffb143"/>
  </radialGradient>
  <radialGradient id="marble-shadow"><stop stop-color="#020718" stop-opacity=".82"/><stop offset="1" stop-color="#020718" stop-opacity="0"/></radialGradient>
  <pattern id="grid" width="26" height="26" patternUnits="userSpaceOnUse">
    <circle cx="13" cy="7" r="1" fill="currentColor" opacity=".18"/>
  </pattern>
</defs>
<rect width="520" height="300" fill="url(#grid)"/>
${launch}${plan}${review}${verify}${compare}${gate}${finale}
<g id="carriage" transform="translate(54 68)">
  <ellipse rx="29" ry="24" cx="3" cy="8" fill="url(#marble-shadow)"/>
  <g>
    <circle id="factory-marble" data-stage="launch" r="21" fill="url(#glass)" stroke="#ffcc89" stroke-width=".8"/>
    <g id="spin" fill="#fff4b4">
      <path d="M-20 -5 C-9 8 6 10 20 1 C7 14 -11 11 -20 -5" opacity=".65"/>
      <path d="M-12 16 Q1 21 14 12 Q4 22 -12 16" opacity=".46"/>
    </g>
    <ellipse cx="-7" cy="-12" rx="6.5" ry="3.1" transform="rotate(-32 -7 -12)" fill="#fff"/>
    <circle cx="-14" cy="-5" r="1.6" fill="#fff" opacity=".83"/>
    <path d="M10 15 Q15 12 17 6" fill="none" stroke="#ffbd79" stroke-width="1.6" stroke-linecap="round"/>
  </g>
</g>
</svg>`;
