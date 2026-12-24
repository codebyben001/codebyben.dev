document.documentElement.classList.add("js");
const factory = document.querySelector("[data-factory]");
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const status = document.getElementById("factory-status");
const verifyStatus = document.getElementById("verify-status");
const verifyLabel = document.getElementById("verify-pass-label");
const verifyMark = document.getElementById("verify-mark");
const marble = document.getElementById("factory-marble");
const gate = document.getElementById("chapter-gate");
const gateStatus = document.getElementById("gate-status");
const finaleProgress = document.getElementById("finale-progress");
const copy = document.getElementById("copy-request");
const request = document.getElementById("request-text");
const trackSvg = document.getElementById("factory-track");
const railsGroup = document.getElementById("factory-rails");
const marblePath = document.getElementById("marble-path");
const schematic = document.getElementById("track-schematic");
const schematicRails = document.getElementById("schematic-rails");
const jobs = {
  review: { panel: "job-review", heading: "job-review-heading" },
  plan: { panel: "job-plan", heading: "job-plan-heading" },
  verify: { panel: "job-verify", heading: "job-verify-heading" },
  compare: { panel: "job-compare", heading: "job-compare-heading" },
  inspect: { panel: "job-inspect", heading: "inspect-heading" },
  resume: { panel: "job-resume", heading: "job-resume-heading" },
};
const progressOrder = ["launch", "plan", "review", "verify", "compare", "inspect", "gate"];
const beatOrder = [
  "launch",
  "plan",
  "review",
  "verify-fail",
  "verify-retry",
  "verify-pass",
  "compare",
  "inspect",
  "gate",
  "exit",
  "finale",
];
const waitCopy = {
  plan: "Scroll to Plan to continue the sample.",
  review: "Scroll to Review to continue the sample.",
  "verify-fail": "Scroll to Verify to continue the check.",
  "verify-retry": "Scroll to Verify to continue the check.",
  "verify-pass": "Scroll to Verify to continue the check.",
  compare: "Scroll to Compare to continue the sample.",
  inspect: "Scroll to Inspect to continue the sample.",
  gate: "Scroll to the hold to continue the sample.",
  exit: "Scroll to the hold to continue the sample.",
  finale: "Scroll to the overview to finish the sample.",
};
let runId = 0;
let motionId = 0;
let pathLength = 0;
let currentLength = 0;
const timers = new Set();
const beats = {};
const arrived = new Set(["launch"]);
let motionDone = null;
let waitStop = null;
const sample = {
  intent: "idle",
  beat: "launch",
  from: "launch",
  to: "launch",
  t: 1,
  moving: false,
};
function setStatus(node, text) {
  if (node) node.textContent = text;
}
function setPlanPills(active) {
  for (const pill of document.querySelectorAll("[data-plan-pill]")) {
    pill.setAttribute("data-active", pill.dataset.planPill === active ? "true" : "false");
  }
  for (const stop of document.querySelectorAll("[data-plan-stop]")) {
    stop.setAttribute("data-active", stop.dataset.planStop === active ? "true" : "false");
  }
}
function later(fn, ms) {
  const id = runId;
  const timer = window.setTimeout(() => {
    timers.delete(timer);
    if (id !== runId) return;
    fn();
  }, reduceMotion.matches ? 0 : ms);
  timers.add(timer);
}
function finishMotion(ok) {
  if (!motionDone) return;
  const done = motionDone;
  motionDone = null;
  done(ok);
}
function stopWait() {
  if (!waitStop) return;
  const stop = waitStop;
  waitStop = null;
  stop();
}
function cancelRuns() {
  runId += 1;
  motionId += 1;
  sample.moving = false;
  sample.t = 1;
  for (const timer of timers) window.clearTimeout(timer);
  timers.clear();
  stopWait();
  finishMotion(false);
}
function factoryBox() {
  return factory.getBoundingClientRect();
}
function stageBox(name) {
  const node = document.querySelector('[data-track-stage="' + name + '"]');
  const root = factoryBox();
  const rect = node.getBoundingClientRect();
  return {
    x: rect.left - root.left,
    y: rect.top - root.top,
    w: rect.width,
    h: rect.height,
    cx: rect.left - root.left + rect.width / 2,
    cy: rect.top - root.top + rect.height / 2,
  };
}
function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}
function railMarkup(d) {
  return (
    '<path class="twin-rail shadow" d="' +
    d +
    '"/><path class="twin-rail metal" d="' +
    d +
    '"/><path class="twin-rail core" d="' +
    d +
    '"/><path class="twin-rail spec" d="' +
    d +
    '"/>'
  );
}
function samplePath(path, step) {
  const length = path.getTotalLength();
  const steps = Math.max(24, Math.ceil(length / step));
  const points = [];
  for (let i = 0; i <= steps; i += 1) {
    const at = (length * i) / steps;
    const here = path.getPointAtLength(at);
    points.push({ at, x: here.x, y: here.y, dx: 0, dy: 1 });
  }
  for (let i = 0; i < points.length; i += 1) {
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(points.length - 1, i + 1)];
    points[i].dx = next.x - prev.x;
    points[i].dy = next.y - prev.y;
  }
  return { length, points };
}
function offsetSamples(samples, delta) {
  return samples.points
    .map((point, index) => {
      const mag = Math.hypot(point.dx, point.dy) || 1;
      const x = point.x + (-point.dy / mag) * delta;
      const y = point.y + (point.dx / mag) * delta;
      return (index === 0 ? "M" : "L") + x.toFixed(2) + " " + y.toFixed(2);
    })
    .join(" ");
}
function nearestLength(samples, x, y, after = 0) {
  let best = after;
  let bestDist = Infinity;
  for (const point of samples.points) {
    if (point.at + 0.5 < after) continue;
    const dist = Math.hypot(point.x - x, point.y - y);
    if (dist < bestDist) {
      bestDist = dist;
      best = point.at;
    }
  }
  return best;
}
function loopPath(cx, cy, r, startAngle, sweep) {
  const steps = Math.max(18, Math.ceil(Math.abs(sweep) * 10));
  let d = "";
  for (let i = 0; i <= steps; i += 1) {
    const angle = startAngle + (sweep * i) / steps;
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    d += " L " + x.toFixed(2) + " " + y.toFixed(2);
  }
  return d;
}
function trackPaths(g) {
  const spineX = g.spineX;
  const inset = g.inset;
  const launch = g.launch;
  const plan = g.plan;
  const review = g.review;
  const verify = g.verify;
  const compare = g.compare;
  const finale = g.finale;
  const verifyR = g.verifyR;
  const verifyCy = g.verifyCy;
  const failCx = g.failCx;
  const passCx = g.passCx;
  const planFanX = g.planFanX;
  const forkTop = g.forkTop;
  const forkBot = g.forkBot;
  const forkLeft = g.forkLeft;
  const forkRight = g.forkRight;
  const gateY = g.gateY;
  const gateHoldX = g.gateHoldX;
  const gateExitX = g.gateExitX;
  const gateDrop = g.gateDrop;
  let spine = "M " + spineX.toFixed(2) + " " + (launch.y + inset).toFixed(2);
  spine += " C " + (spineX + 16).toFixed(2) + " " + (launch.cy - 18).toFixed(2);
  spine += " " + (spineX - 10).toFixed(2) + " " + (launch.cy + 22).toFixed(2);
  spine += " " + spineX.toFixed(2) + " " + launch.cy.toFixed(2);
  spine += " L " + spineX.toFixed(2) + " " + (plan.y + inset).toFixed(2);
  spine +=
    " C " +
    spineX.toFixed(2) +
    " " +
    (plan.cy - 18).toFixed(2) +
    " " +
    planFanX.toFixed(2) +
    " " +
    (plan.cy - 18).toFixed(2) +
    " " +
    planFanX.toFixed(2) +
    " " +
    plan.cy.toFixed(2);
  spine +=
    " C " +
    planFanX.toFixed(2) +
    " " +
    (plan.cy + 18).toFixed(2) +
    " " +
    spineX.toFixed(2) +
    " " +
    (plan.cy + 18).toFixed(2) +
    " " +
    spineX.toFixed(2) +
    " " +
    (plan.y + plan.h - inset).toFixed(2);
  spine += " L " + spineX.toFixed(2) + " " + review.cy.toFixed(2);
  spine += " L " + spineX.toFixed(2) + " " + (verify.y + inset).toFixed(2);
  spine +=
    " C " +
    spineX.toFixed(2) +
    " " +
    verifyCy.toFixed(2) +
    " " +
    (failCx - verifyR - 16).toFixed(2) +
    " " +
    verifyCy.toFixed(2) +
    " " +
    (failCx - verifyR).toFixed(2) +
    " " +
    verifyCy.toFixed(2);
  const failLoop = loopPath(failCx, verifyCy, verifyR, Math.PI, Math.PI * 2);
  const failExit = loopPath(failCx, verifyCy, verifyR, Math.PI, -Math.PI);
  const passLoop = loopPath(passCx, verifyCy, verifyR, Math.PI, Math.PI * 2);
  const passExit = loopPath(passCx, verifyCy, verifyR, Math.PI, -Math.PI);
  let afterVerify = failExit;
  afterVerify += " L " + (passCx - verifyR).toFixed(2) + " " + verifyCy.toFixed(2);
  afterVerify += passLoop;
  afterVerify += passExit;
  afterVerify +=
    " C " +
    (passCx + verifyR + 18).toFixed(2) +
    " " +
    (verifyCy + verifyR + 8).toFixed(2) +
    " " +
    spineX.toFixed(2) +
    " " +
    (verify.y + verify.h - inset).toFixed(2) +
    " " +
    spineX.toFixed(2) +
    " " +
    (verify.y + verify.h - inset).toFixed(2);
  afterVerify += " L " + spineX.toFixed(2) + " " + compare.cy.toFixed(2);
  afterVerify += " L " + forkLeft.toFixed(2) + " " + compare.cy.toFixed(2);
  const upperFork =
    " C " +
    (forkLeft + 28).toFixed(2) +
    " " +
    compare.cy.toFixed(2) +
    " " +
    (forkLeft + 28).toFixed(2) +
    " " +
    forkTop.toFixed(2) +
    " " +
    (forkLeft + 56).toFixed(2) +
    " " +
    forkTop.toFixed(2) +
    " L " +
    (forkRight - 56).toFixed(2) +
    " " +
    forkTop.toFixed(2) +
    " C " +
    (forkRight - 28).toFixed(2) +
    " " +
    forkTop.toFixed(2) +
    " " +
    (forkRight - 28).toFixed(2) +
    " " +
    compare.cy.toFixed(2) +
    " " +
    forkRight.toFixed(2) +
    " " +
    compare.cy.toFixed(2);
  const lowerFork =
    " C " +
    (forkRight - 28).toFixed(2) +
    " " +
    compare.cy.toFixed(2) +
    " " +
    (forkRight - 28).toFixed(2) +
    " " +
    forkBot.toFixed(2) +
    " " +
    (forkRight - 56).toFixed(2) +
    " " +
    forkBot.toFixed(2) +
    " L " +
    (forkLeft + 56).toFixed(2) +
    " " +
    forkBot.toFixed(2) +
    " C " +
    (forkLeft + 28).toFixed(2) +
    " " +
    forkBot.toFixed(2) +
    " " +
    (forkLeft + 28).toFixed(2) +
    " " +
    compare.cy.toFixed(2) +
    " " +
    forkLeft.toFixed(2) +
    " " +
    compare.cy.toFixed(2);
  let afterFork = " L " + spineX.toFixed(2) + " " + compare.cy.toFixed(2);
  afterFork += " L " + spineX.toFixed(2) + " " + (compare.y + compare.h - inset).toFixed(2);
  afterFork += " L " + spineX.toFixed(2) + " " + gateY.toFixed(2);
  afterFork += " L " + gateHoldX.toFixed(2) + " " + gateY.toFixed(2);
  afterFork += " L " + gateExitX.toFixed(2) + " " + gateY.toFixed(2);
  afterFork +=
    " C " +
    gateExitX.toFixed(2) +
    " " +
    gateDrop.toFixed(2) +
    " " +
    spineX.toFixed(2) +
    " " +
    gateDrop.toFixed(2) +
    " " +
    spineX.toFixed(2) +
    " " +
    gateDrop.toFixed(2);
  afterFork += " L " + spineX.toFixed(2) + " " + finale.cy.toFixed(2);
  const motion =
    spine +
    failLoop +
    failLoop +
    afterVerify +
    upperFork +
    " L " +
    forkRight.toFixed(2) +
    " " +
    compare.cy.toFixed(2) +
    lowerFork +
    afterFork;
  const display =
    spine +
    failLoop +
    afterVerify +
    upperFork +
    afterFork +
    " M " +
    forkLeft.toFixed(2) +
    " " +
    compare.cy.toFixed(2) +
    " C " +
    (forkLeft + 28).toFixed(2) +
    " " +
    compare.cy.toFixed(2) +
    " " +
    (forkLeft + 28).toFixed(2) +
    " " +
    forkBot.toFixed(2) +
    " " +
    (forkLeft + 56).toFixed(2) +
    " " +
    forkBot.toFixed(2) +
    " L " +
    (forkRight - 56).toFixed(2) +
    " " +
    forkBot.toFixed(2) +
    " C " +
    (forkRight - 28).toFixed(2) +
    " " +
    forkBot.toFixed(2) +
    " " +
    (forkRight - 28).toFixed(2) +
    " " +
    compare.cy.toFixed(2) +
    " " +
    forkRight.toFixed(2) +
    " " +
    compare.cy.toFixed(2);
  return { motion, display };
}
function compactGeo(narrow) {
  const w = narrow ? 280 : 320;
  const h = narrow ? 360 : 480;
  const spineX = narrow ? 34 : 42;
  const inset = narrow ? 16 : 20;
  const verifyR = narrow ? 15 : 18;
  const launch = { y: 8, h: narrow ? 40 : 48, cy: narrow ? 28 : 36 };
  const plan = { y: narrow ? 48 : 58, h: narrow ? 42 : 52, cy: narrow ? 68 : 84 };
  const review = { cy: narrow ? 98 : 126 };
  const verify = { y: narrow ? 112 : 144, h: narrow ? 62 : 74 };
  const verifyCy = narrow ? 142 : 180;
  const failCx = spineX + (narrow ? 36 : 42);
  const passCx = failCx + verifyR * 2 + (narrow ? 12 : 16);
  const planFanX = spineX + (narrow ? 52 : 66);
  const compare = {
    y: narrow ? 180 : 222,
    h: narrow ? 70 : 86,
    cy: narrow ? 214 : 264,
  };
  const forkTop = narrow ? 190 : 236;
  const forkBot = narrow ? 238 : 292;
  const forkLeft = spineX + 22;
  const forkRight = w - 18;
  const gateY = narrow ? 268 : 332;
  const gateHoldX = narrow ? 78 : 96;
  const gateExitX = w - 20;
  const gateDrop = narrow ? 300 : 372;
  const finale = { cy: h - 22 };
  return {
    w,
    h,
    spineX,
    inset,
    launch,
    plan,
    review,
    verify,
    compare,
    finale,
    verifyR,
    verifyCy,
    failCx,
    passCx,
    planFanX,
    forkTop,
    forkBot,
    forkLeft,
    forkRight,
    gateY,
    gateHoldX,
    gateExitX,
    gateDrop,
  };
}
function railOffsets(display, delta) {
  const bits = display.split(/(?=M )/).filter(Boolean);
  let left = "";
  let right = "";
  const live = marblePath.getAttribute("d");
  for (const bit of bits) {
    marblePath.setAttribute("d", bit.trim());
    const bitSamples = samplePath(marblePath, 8);
    left += (left ? " " : "") + offsetSamples(bitSamples, -delta);
    right += (right ? " " : "") + offsetSamples(bitSamples, delta);
  }
  if (live) marblePath.setAttribute("d", live);
  return { left, right };
}
function paintSchematic() {
  if (!schematic || !schematicRails || !marblePath || !factory) return;
  const narrow = factory.clientWidth < 768;
  const geo = compactGeo(narrow);
  const route = trackPaths(geo);
  const rails = railOffsets(route.display, narrow ? 4 : 5);
  schematic.setAttribute("viewBox", "0 0 " + geo.w + " " + geo.h);
  schematic.setAttribute("preserveAspectRatio", "xMidYMid meet");
  schematic.dataset.compact = "true";
  schematicRails.removeAttribute("transform");
  const barX = geo.gateHoldX + 8;
  const barW = Math.max(36, geo.gateExitX - geo.gateHoldX - 16);
  schematicRails.innerHTML =
    railMarkup(rails.left) +
    railMarkup(rails.right) +
    '<rect class="schematic-gate" x="' +
    barX.toFixed(1) +
    '" y="' +
    (geo.gateY - 7).toFixed(1) +
    '" width="' +
    barW.toFixed(1) +
    '" height="14" rx="2"/>';
}
function layoutTrack() {
  if (!factory || !trackSvg || !marblePath || !railsGroup) return;
  const root = factoryBox();
  const width = Math.max(1, factory.clientWidth);
  const height = Math.max(1, factory.scrollHeight, factory.clientHeight);
  trackSvg.setAttribute("viewBox", "0 0 " + width + " " + height);
  trackSvg.setAttribute("width", String(width));
  trackSvg.setAttribute("height", String(height));
  trackSvg.style.width = width + "px";
  trackSvg.style.height = height + "px";
  const launch = stageBox("launch");
  const plan = stageBox("plan");
  const review = stageBox("review");
  const verify = stageBox("verify");
  const compare = stageBox("compare");
  const hold = stageBox("gate");
  const finale = stageBox("finale");
  const cradle = document.querySelector(".launch-cradle");
  const marbleSize = marble ? marble.offsetWidth : 34;
  const inset = marbleSize / 2 + 10;
  const spineX = clamp(width < 768 ? 34 : 56, inset, width - inset);
  if (cradle) {
    cradle.style.left = spineX - launch.x - cradle.offsetWidth / 2 + "px";
  }
  const laneRight = width - inset;
  const verifyR = clamp(
    Math.min((verify.h - inset * 2 - 28) / 2.4, (laneRight - spineX - 56) / 5.4),
    18,
    34,
  );
  const verifyCy = clamp(
    verify.y + verify.h * 0.42,
    verify.y + inset + verifyR,
    verify.y + verify.h - inset - verifyR - 22,
  );
  const loopSpan = verifyR * 4 + 28;
  const loopLeft = clamp(spineX + 32, inset + verifyR, laneRight - loopSpan);
  const failCx = loopLeft + verifyR;
  const passCx = failCx + verifyR * 2 + 28;
  const planFanX = clamp(spineX + Math.min(92, Math.max(48, plan.w * 0.16)), spineX + 36, laneRight - 24);
  const forkTop = compare.y + compare.h * 0.24;
  const forkBot = compare.y + compare.h * 0.76;
  const forkLeft = clamp(spineX + 28, inset, laneRight - 80);
  const forkRight = clamp(Math.min(compare.x + compare.w - 28, laneRight), forkLeft + 72, laneRight);
  const gateY = hold.cy;
  const gateHoldX = clamp(hold.x + hold.w * 0.16, spineX + 36, laneRight - 96);
  const gateExitX = clamp(hold.x + hold.w * 0.84, gateHoldX + 48, laneRight);
  const gateDrop = hold.y + hold.h - inset;
  const route = trackPaths({
    spineX,
    inset,
    launch,
    plan,
    review,
    verify,
    compare,
    finale,
    verifyR,
    verifyCy,
    failCx,
    passCx,
    planFanX,
    forkTop,
    forkBot,
    forkLeft,
    forkRight,
    gateY,
    gateHoldX,
    gateExitX,
    gateDrop,
  });
  const motion = route.motion;
  const display = route.display;
  marblePath.setAttribute("d", motion);
  pathLength = marblePath.getTotalLength();
  const rails = railOffsets(display, 8);
  const left = rails.left;
  const right = rails.right;
  marblePath.setAttribute("d", motion);
  const motionSamples = samplePath(marblePath, 8);
  railsGroup.innerHTML =
    railMarkup(left) +
    railMarkup(right) +
    '<text class="mark-label" x="' +
    failCx.toFixed(1) +
    '" y="' +
    (verifyCy + 5).toFixed(1) +
    '" text-anchor="middle">×</text>' +
    '<text class="mark-label" x="' +
    passCx.toFixed(1) +
    '" y="' +
    (verifyCy + 5).toFixed(1) +
    '" text-anchor="middle">✓</text>';
  beats.launch = nearestLength(motionSamples, spineX, launch.cy);
  beats.plan = nearestLength(motionSamples, planFanX, plan.cy, beats.launch);
  beats.review = nearestLength(motionSamples, spineX, review.cy, beats.plan);
  beats["verify-fail"] = nearestLength(motionSamples, failCx, verifyCy + verifyR, beats.review);
  beats["verify-retry"] = nearestLength(
    motionSamples,
    failCx - verifyR,
    verifyCy,
    beats["verify-fail"],
  );
  beats["verify-pass"] = nearestLength(
    motionSamples,
    passCx + verifyR,
    verifyCy,
    beats["verify-retry"],
  );
  beats.compare = nearestLength(
    motionSamples,
    (forkLeft + forkRight) / 2,
    forkTop,
    beats["verify-pass"],
  );
  beats.inspect = nearestLength(
    motionSamples,
    (forkLeft + forkRight) / 2,
    forkBot,
    beats.compare,
  );
  beats.gate = nearestLength(motionSamples, gateHoldX, gateY, beats.inspect);
  beats.exit = nearestLength(motionSamples, gateExitX, gateY, beats.gate);
  beats.finale = nearestLength(motionSamples, spineX, finale.cy, beats.exit);
  paintSchematic();
  factory.dataset.track = "ready";
  void root;
}
function gateLimit() {
  if (!factory || factory.dataset.gate === "lifted") return pathLength;
  return beats.gate ?? pathLength;
}
function pointOnTrack(length) {
  const at = clamp(length, 0, pathLength);
  const local = marblePath.getPointAtLength(at);
  const svgPoint = trackSvg.createSVGPoint();
  svgPoint.x = local.x;
  svgPoint.y = local.y;
  const screen = svgPoint.matrixTransform(marblePath.getScreenCTM());
  const root = factoryBox();
  return {
    x: screen.x - root.left,
    y: screen.y - root.top,
  };
}
function paintMarble(length, stage) {
  if (!marble || !marblePath || !trackSvg) return;
  length = clamp(length, 0, Math.min(pathLength || length, gateLimit()));
  const point = pointOnTrack(length);
  const x = point.x - marble.offsetWidth / 2;
  const y = point.y - marble.offsetHeight / 2;
  marble.style.transform = "translate(" + x + "px, " + y + "px)";
  currentLength = length;
  if (stage) {
    marble.dataset.stage = stage;
    factory.dataset.stage = stage;
    factory.dataset.beat = stage;
  }
  marble.dataset.pathLength = String(Math.round(length));
}
function mechanismNode(stage) {
  if (stage === "inspect" || stage === "compare") {
    return document.querySelector('[data-track-stage="compare"]');
  }
  if (stage.indexOf("verify") === 0) return document.querySelector('[data-track-stage="verify"]');
  if (stage === "gate" || stage === "exit") return document.querySelector('[data-track-stage="gate"]');
  return document.querySelector('[data-track-stage="' + stage + '"]');
}
function marbleRadius() {
  const size = marble ? Math.max(marble.offsetWidth, marble.offsetHeight) : 34;
  return size / 2;
}
function pointOnScreen(length) {
  if (!marblePath || !trackSvg || !pathLength) return null;
  const at = clamp(length, 0, pathLength);
  const local = marblePath.getPointAtLength(at);
  const ctm = marblePath.getScreenCTM();
  if (!ctm) return null;
  const svgPoint = trackSvg.createSVGPoint();
  svgPoint.x = local.x;
  svgPoint.y = local.y;
  return svgPoint.matrixTransform(ctm);
}
function beatBounds(stage) {
  const length = beats[stage];
  if (length !== 0 && !length) return null;
  const point = pointOnScreen(length);
  if (!point) return null;
  const radius = marbleRadius();
  return {
    left: point.x - radius,
    right: point.x + radius,
    top: point.y - radius,
    bottom: point.y + radius,
    cx: point.x,
    cy: point.y,
  };
}
function mechanismInView(stage) {
  const bounds = beatBounds(stage);
  if (!bounds) return false;
  const radius = marbleRadius();
  const visibleH = Math.min(bounds.bottom, window.innerHeight) - Math.max(bounds.top, 0);
  const visibleW = Math.min(bounds.right, window.innerWidth) - Math.max(bounds.left, 0);
  const centerVisible =
    bounds.cx >= 0 &&
    bounds.cx <= window.innerWidth &&
    bounds.cy >= 0 &&
    bounds.cy <= window.innerHeight;
  return centerVisible && visibleH >= radius && visibleW >= radius;
}
function waitHint(stage) {
  const base = waitCopy[stage];
  if (!base) return "";
  const bounds = beatBounds(stage);
  if (bounds && bounds.bottom < 0) return base.replace("Scroll to", "Scroll back to");
  return base;
}
function whenMechanismInView(stage) {
  return new Promise((resolve) => {
    const token = runId;
    let settled = false;
    function settle(ok) {
      if (settled) return;
      settled = true;
      stopWait();
      resolve(ok && token === runId);
    }
    function applyHint() {
      const hint = waitHint(stage);
      if (!hint) return;
      if (stage.indexOf("verify") === 0) setStatus(verifyStatus, hint);
      else if (stage === "gate" || stage === "exit") setStatus(gateStatus, hint);
      else if (stage === "finale") setStatus(finaleProgress, hint);
      else setStatus(status, hint);
    }
    function check() {
      if (token !== runId) {
        settle(false);
        return;
      }
      if (mechanismInView(stage)) settle(true);
      else applyHint();
    }
    if (mechanismInView(stage)) {
      resolve(token === runId);
      return;
    }
    applyHint();
    const onScroll = () => check();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    const timer = window.setInterval(check, 100);
    waitStop = () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      window.clearInterval(timer);
      if (!settled) {
        settled = true;
        resolve(false);
      }
    };
  });
}
function paintOverview() {
  const interrupted =
    factory?.dataset.gate === "lifted" ||
    factory?.dataset.verify === "canceled" ||
    factory?.dataset.verify === "skipped";
  for (const item of document.querySelectorAll("[data-overview]")) {
    const key = item.dataset.overview;
    const reached =
      key === "compare" ? arrived.has("compare") && arrived.has("inspect") : arrived.has(key);
    item.setAttribute("data-reached", reached ? "true" : "false");
    item.setAttribute("data-state", reached ? "reached" : interrupted ? "unfinished" : "pending");
    if (key === "compare") {
      item.setAttribute("data-compare", arrived.has("compare") ? "true" : "false");
      item.setAttribute("data-inspect", arrived.has("inspect") ? "true" : "false");
    }
  }
}
function noteArrival(stage) {
  if (
    stage === "launch" ||
    stage === "plan" ||
    stage === "review" ||
    stage === "compare" ||
    stage === "inspect" ||
    stage === "gate"
  ) {
    arrived.add(stage);
  }
  if (stage === "verify-pass") arrived.add("verify");
  if ((stage === "exit" || stage === "finale") && factory?.dataset.gate === "lifted") {
    arrived.add("gate");
  }
}
function unfinishedStages() {
  return progressOrder.filter((name) => !arrived.has(name));
}
function finaleCaption() {
  const stage = marble?.dataset.stage ?? "launch";
  const missing = unfinishedStages();
  if (stage !== "finale") {
    if (factory?.dataset.gate === "lifted") {
      return missing.length
        ? "Hold lifted. Unfinished: " + missing.join(", ") + ". A person still decides production."
        : "Sample hold lifted. A person still decides production.";
    }
    if (arrived.has("gate")) {
      return "Marble stopped at the human hold. A person still decides production.";
    }
    if (arrived.has("compare") && arrived.has("inspect")) {
      return "Marble reached Compare and Inspect. Human disposition still missing.";
    }
    if (arrived.has("compare")) {
      return "Marble reached Compare. Inspect still pending. Human disposition still missing.";
    }
    if (arrived.has("verify")) {
      return "Illustrative verify loop finished. Missing-tool fixture stays INCOMPLETE. Human disposition still missing.";
    }
    if (arrived.has("review")) {
      return "Marble reached Review. Human disposition still missing.";
    }
    if (arrived.has("plan")) {
      return "Marble reached Plan. Human disposition still missing.";
    }
    return "Marble at launch. Human disposition still missing.";
  }
  if (missing.length) {
    return (
      "Marble reached the overview. Unfinished: " +
      missing.join(", ") +
      ". A person still decides production."
    );
  }
  return "Marble reached the overview. A person still decides production.";
}
function setProgress(name) {
  if (!factory) return;
  if (name) factory.dataset.progress = name;
  paintOverview();
  const caption = finaleCaption();
  setStatus(finaleProgress, caption);
  const lifted = factory.dataset.gate === "lifted";
  if (lifted || sample.beat === "gate") setStatus(status, caption);
  if (lifted) {
    const message = "Barrier lifted for this sample. A person still decides production.";
    if (gateStatus?.textContent !== message) setStatus(gateStatus, message);
  } else if (sample.beat === "gate") {
    const message = "Hold. A person decides production.";
    if (gateStatus?.textContent !== message) setStatus(gateStatus, message);
  }
}
function waitMs(ms) {
  return new Promise((resolve) => {
    const id = runId;
    const timer = window.setTimeout(() => {
      timers.delete(timer);
      resolve(id === runId);
    }, reduceMotion.matches ? 0 : ms);
    timers.add(timer);
  });
}
function poseLength() {
  const from = beats[sample.from] ?? beats.launch ?? 0;
  let to = beats[sample.to] ?? from;
  to = Math.min(to, gateLimit());
  const start = Math.min(from, gateLimit());
  return start + (to - start) * sample.t;
}
function applyVerifyArrival(stage) {
  if (stage === "verify-fail") {
    factory.dataset.verify = "fail";
    setStatus(verifyLabel, "Pass 1 hits fail.");
    setStatus(verifyMark, "×");
    setStatus(verifyStatus, "Illustrative pass 1 failed. The track loops back.");
  }
  if (stage === "verify-retry") {
    factory.dataset.verify = "retry";
    setStatus(verifyLabel, "Retrying the scripted check.");
    setStatus(verifyMark, "↻");
    setStatus(verifyStatus, "Retrying the scripted check.");
  }
  if (stage === "verify-pass") {
    factory.dataset.verify = "pass";
    setStatus(verifyLabel, "Pass 2 hits pass. Exit open.");
    setStatus(verifyMark, "✓");
    setStatus(
      verifyStatus,
      "Pass 2 passed. The missing-tool fixture stays INCOMPLETE until a person decides.",
    );
  }
}
function travelTo(stage) {
  return new Promise((resolve) => {
    if (!beats[stage] && beats[stage] !== 0) {
      resolve(false);
      return;
    }
    motionId += 1;
    finishMotion(false);
    const id = motionId;
    motionDone = resolve;
    sample.from = sample.beat;
    sample.to = stage;
    sample.t = 0;
    sample.moving = true;
    const rawTarget = beats[stage];
    const landed = rawTarget <= gateLimit() + 1 ? stage : "gate";
    if (reduceMotion.matches) {
      sample.t = 1;
      sample.moving = false;
      sample.beat = landed;
      paintMarble(poseLength(), landed);
      finishMotion(true);
      return;
    }
    const span = Math.abs(Math.min(rawTarget, gateLimit()) - (beats[sample.from] ?? currentLength));
    const duration = Math.max(320, Math.min(1100, span * 0.5));
    let started = performance.now();
    let paused = 0;
    let pauseStarted = 0;
    function frame(now) {
      if (id !== motionId) return;
      if (!mechanismInView(stage)) {
        if (!pauseStarted) pauseStarted = now;
        const hint = waitHint(stage);
        if (hint) {
          if (stage.indexOf("verify") === 0) setStatus(verifyStatus, hint);
          else if (stage === "gate" || stage === "exit") setStatus(gateStatus, hint);
          else if (stage === "finale") setStatus(finaleProgress, hint);
          else setStatus(status, hint);
        }
        requestAnimationFrame(frame);
        return;
      }
      if (pauseStarted) {
        paused += now - pauseStarted;
        pauseStarted = 0;
      }
      const t = Math.min(1, (now - started - paused) / duration);
      const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      sample.t = eased;
      paintMarble(poseLength(), t === 1 ? landed : sample.beat);
      if (t < 1) requestAnimationFrame(frame);
      else {
        sample.t = 1;
        sample.moving = false;
        sample.beat = landed;
        sample.from = landed;
        sample.to = landed;
        finishMotion(true);
      }
    }
    requestAnimationFrame(frame);
  });
}
async function advanceTo(stage, progressName) {
  const id = runId;
  const visible = await whenMechanismInView(stage);
  if (!visible || id !== runId) return false;
  const moved = await travelTo(stage);
  if (!moved || id !== runId) return false;
  if (sample.beat !== stage && stage !== "gate") return false;
  noteArrival(sample.beat);
  applyVerifyArrival(sample.beat);
  if (sample.beat === "plan") {
    setPlanPills("planned");
    factory.dataset.run = "planned";
    setStatus(status, "Plan recorded. Continue down the track.");
  }
  if (sample.beat === "review") {
    factory.dataset.run = "reviewed";
    setStatus(status, "Review recorded. Run the check loop when Verify is in view.");
  }
  if (sample.beat === "compare") {
    setStatus(status, "Compare recorded. Continue to Inspect on the fork.");
  }
  if (sample.beat === "inspect") {
    setStatus(status, "Inspect recorded. Continue to the hold.");
  }
  setProgress(progressName);
  return true;
}
function jumpToPanel(panelId, headingId) {
  const panel = document.getElementById(panelId);
  const heading = document.getElementById(headingId);
  if (!panel) return;
  panel.scrollIntoView({ block: "nearest", behavior: "auto" });
  heading?.focus({ preventScroll: true });
}
function resetSample() {
  if (!factory) return;
  cancelRuns();
  sample.intent = "idle";
  sample.beat = "launch";
  sample.from = "launch";
  sample.to = "launch";
  sample.t = 1;
  sample.moving = false;
  factory.dataset.run = "idle";
  factory.dataset.verify = "idle";
  factory.dataset.gate = "held";
  factory.dataset.stage = "launch";
  factory.dataset.beat = "launch";
  gate?.setAttribute("data-open", "false");
  arrived.clear();
  arrived.add("launch");
  setPlanPills("queued");
  setStatus(status, "Idle. The marble waits at the launch gate.");
  setStatus(verifyStatus, "Verify idle.");
  setStatus(verifyLabel, "Waiting for the scripted check.");
  setStatus(verifyMark, "");
  setStatus(gateStatus, "Hold. A person decides production.");
  if (copy) copy.textContent = "Copy request";
  for (const button of document.querySelectorAll("[data-job]")) {
    button.setAttribute("aria-pressed", "false");
  }
  if (marble) marble.dataset.stage = "launch";
  if (beats.launch || beats.launch === 0) paintMarble(beats.launch, "launch");
  setProgress("launch");
}
function factoryStatusForBeat(beat) {
  if (beat === "review") return "Review recorded. Run the check loop when Verify is in view.";
  if (beat === "plan") return "Plan recorded. Continue down the track.";
  if (beat === "launch") return "Idle. The marble waits at the launch gate.";
  return "Idle. The marble waits at the launch gate.";
}
function resetDownstream() {
  cancelRuns();
  factory.dataset.gate = "held";
  gate?.setAttribute("data-open", "false");
  factory.dataset.verify = "idle";
  arrived.delete("verify");
  arrived.delete("compare");
  arrived.delete("inspect");
  arrived.delete("gate");
  setStatus(verifyStatus, "Verify idle.");
  setStatus(verifyLabel, "Waiting for the scripted check.");
  setStatus(verifyMark, "");
  setStatus(gateStatus, "Hold. A person decides production.");
  const holdBeat = arrived.has("review") ? "review" : arrived.has("plan") ? "plan" : "launch";
  sample.beat = holdBeat;
  sample.from = holdBeat;
  sample.to = holdBeat;
  sample.t = 1;
  sample.moving = false;
  factory.dataset.stage = holdBeat;
  factory.dataset.beat = holdBeat;
  if (marble) marble.dataset.stage = holdBeat;
  if (beats[holdBeat] || beats[holdBeat] === 0) {
    paintMarble(Math.min(beats[holdBeat], gateLimit()), holdBeat);
  } else {
    paintMarble(Math.min(currentLength, gateLimit()), holdBeat);
  }
  setStatus(status, factoryStatusForBeat(holdBeat));
  setProgress(holdBeat === "review" ? "review" : holdBeat === "plan" ? "plan" : "launch");
}
function nextBeat() {
  if (sample.intent === "run") {
    if (!arrived.has("plan")) return "plan";
    if (!arrived.has("review")) return "review";
    return null;
  }
  if (sample.intent === "check") {
    if (factory.dataset.verify !== "fail" && factory.dataset.verify !== "retry" && factory.dataset.verify !== "pass") {
      return "verify-fail";
    }
    if (factory.dataset.verify === "fail") return "verify-retry";
    if (factory.dataset.verify === "retry") return "verify-pass";
    if (!arrived.has("compare")) return "compare";
    if (!arrived.has("inspect")) return "inspect";
    if (!arrived.has("gate")) return "gate";
    return null;
  }
  if (sample.intent === "lift") {
    if (sample.beat !== "exit" && sample.beat !== "finale") return "exit";
    if (sample.beat !== "finale") return "finale";
    return null;
  }
  return null;
}
async function pump() {
  const id = runId;
  while (id === runId) {
    const stage = nextBeat();
    if (!stage) {
      if (sample.intent === "run") sample.intent = "idle";
      if (sample.intent === "check") sample.intent = "idle";
      if (sample.intent === "lift") sample.intent = "idle";
      return;
    }
    const progressName =
      stage === "plan"
        ? "plan"
        : stage === "review"
          ? "review"
          : stage === "verify-pass"
            ? "verify"
            : stage === "compare"
              ? "compare"
              : stage === "inspect"
                ? "inspect"
                : stage === "gate"
                  ? "gate"
                  : stage === "finale"
                    ? "finale"
                    : null;
    const moved = await advanceTo(stage, progressName);
    if (!moved || id !== runId) return;
    if (stage === "plan") {
      setPlanPills("planned");
      if (!(await waitMs(280)) || id !== runId) return;
    }
    if (stage === "verify-fail" || stage === "verify-retry") {
      if (!(await waitMs(420)) || id !== runId) return;
    }
    if (stage === "verify-pass" || stage === "compare" || stage === "inspect") {
      if (!(await waitMs(280)) || id !== runId) return;
    }
    if (stage === "exit") {
      if (!(await waitMs(280)) || id !== runId) return;
    }
  }
}
async function runSample() {
  if (!factory) return;
  resetSample();
  const id = runId;
  sample.intent = "run";
  factory.dataset.run = "running";
  setPlanPills("scoping");
  setStatus(status, "Scripted sample running. Scroll to Plan to continue the sample.");
  await pump();
  if (id !== runId) return;
}
async function runVerify() {
  if (!factory) return;
  resetDownstream();
  const id = runId;
  sample.intent = "check";
  factory.dataset.verify = "queued";
  setStatus(verifyStatus, "Check queued. Scroll to Verify to continue the check.");
  setStatus(verifyLabel, "Waiting for the Verify track.");
  await pump();
  if (id !== runId) return;
}
async function liftGate() {
  if (!factory || !gate) return;
  const verifyPassed = factory.dataset.verify === "pass" && arrived.has("verify");
  const verifyUnfinished =
    !verifyPassed &&
    factory.dataset.verify !== "idle" &&
    factory.dataset.verify !== "skipped" &&
    (factory.dataset.verify === "queued" ||
      factory.dataset.verify === "fail" ||
      factory.dataset.verify === "retry" ||
      sample.intent === "check" ||
      !arrived.has("verify"));
  cancelRuns();
  const id = runId;
  if (verifyUnfinished) {
    factory.dataset.verify = "canceled";
    setStatus(verifyLabel, "Check canceled.");
    setStatus(verifyMark, "");
    setStatus(verifyStatus, "Verify canceled. The missing-tool fixture stays INCOMPLETE.");
  }
  sample.intent = "lift";
  factory.dataset.gate = "lifted";
  gate.setAttribute("data-open", "true");
  setProgress("lifted");
  await pump();
  if (id !== runId) return;
}
function replaySample() {
  resetSample();
  document.getElementById("chapter-launch")?.scrollIntoView({ block: "start", behavior: "auto" });
  document.querySelector("#chapter-launch h1")?.focus({ preventScroll: true });
  runSample();
}
copy?.addEventListener("click", async () => {
  const value = request?.textContent ?? "";
  try {
    await navigator.clipboard.writeText(value);
  } catch {
    const area = document.createElement("textarea");
    area.value = value;
    document.body.append(area);
    area.select();
    document.execCommand("copy");
    area.remove();
  }
  copy.textContent = "Copied";
});
document.getElementById("run-sample")?.addEventListener("click", runSample);
document.getElementById("run-verify")?.addEventListener("click", runVerify);
document.getElementById("lift-gate")?.addEventListener("click", liftGate);
document.getElementById("replay-sample")?.addEventListener("click", replaySample);
for (const button of document.querySelectorAll("[data-job]")) {
  button.addEventListener("click", () => {
    for (const other of document.querySelectorAll("[data-job]")) {
      other.setAttribute("aria-pressed", other === button ? "true" : "false");
    }
    const job = jobs[button.dataset.job];
    if (!job) return;
    jumpToPanel(job.panel, job.heading);
  });
}
let layoutQueued = false;
function syncTrack() {
  if (layoutQueued) return;
  layoutQueued = true;
  requestAnimationFrame(() => {
    layoutQueued = false;
    const moving = sample.moving;
    layoutTrack();
    const length = Math.min(poseLength() || beats.launch || 0, gateLimit());
    paintMarble(length, moving ? sample.beat : marble?.dataset.stage ?? sample.beat);
  });
}
window.addEventListener("resize", syncTrack);
window.addEventListener("load", syncTrack);
if (document.fonts?.ready) document.fonts.ready.then(syncTrack);
if (factory && "ResizeObserver" in window) {
  new ResizeObserver(syncTrack).observe(factory);
}
requestAnimationFrame(() => {
  syncTrack();
  setProgress("launch");
});
