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
const progressOrder = ["launch", "plan", "review", "verify", "compare", "gate"];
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
let runId = 0;
let motionId = 0;
let pathLength = 0;
let currentLength = 0;
const timers = new Set();
const beats = {};
const arrived = new Set(["launch"]);
let motionDone = null;
let waitStop = null;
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
    const target = Math.min(beats[stage], gateLimit());
    const landed = target + 1 >= beats[stage] ? stage : "gate";
    if (reduceMotion.matches || Math.abs(target - currentLength) < 1) {
      paintMarble(target, landed);
      finishMotion(true);
      return;
    }
    const start = currentLength;
    const delta = target - start;
    const duration = Math.max(280, Math.min(900, Math.abs(delta) * 0.45));
    const started = performance.now();
    function frame(now) {
      if (id !== motionId) return;
      const t = Math.min(1, (now - started) / duration);
      const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      paintMarble(start + delta * eased, t === 1 ? landed : marble.dataset.stage);
      if (t < 1) requestAnimationFrame(frame);
      else finishMotion(true);
    }
    requestAnimationFrame(frame);
  });
}
function chapterFor(stage) {
  if (stage === "plan") return "chapter-plan";
  if (stage === "review") return "chapter-review";
  if (stage.indexOf("verify") === 0) return "chapter-verify";
  if (stage === "compare" || stage === "inspect") return "chapter-compare";
  if (stage === "gate" || stage === "exit") return "chapter-gate";
  if (stage === "finale") return "chapter-finale";
  return "chapter-launch";
}
function chapterInView(id) {
  const chapter = document.getElementById(id);
  if (!chapter) return true;
  const rect = chapter.getBoundingClientRect();
  return rect.top < window.innerHeight - 24 && rect.bottom > 24;
}
function whenChapterInView(id) {
  return new Promise((resolve) => {
    const token = runId;
    let settled = false;
    function settle(ok) {
      if (settled) return;
      settled = true;
      stopWait();
      resolve(ok && token === runId);
    }
    function check() {
      if (token !== runId) {
        settle(false);
        return;
      }
      if (chapterInView(id)) settle(true);
    }
    if (chapterInView(id)) {
      resolve(token === runId);
      return;
    }
    const onScroll = () => check();
    window.addEventListener("scroll", onScroll, { passive: true });
    const timer = window.setInterval(check, 100);
    waitStop = () => {
      window.removeEventListener("scroll", onScroll);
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
    factory?.dataset.gate === "lifted" || factory?.dataset.verify === "canceled";
  for (const item of document.querySelectorAll("[data-overview]")) {
    const key = item.dataset.overview;
    const reached = arrived.has(key);
    item.setAttribute("data-reached", reached ? "true" : "false");
    item.setAttribute("data-state", reached ? "reached" : interrupted ? "unfinished" : "pending");
  }
}
function noteArrival(stage) {
  if (stage === "launch" || stage === "plan" || stage === "review" || stage === "compare" || stage === "gate") {
    arrived.add(stage);
  }
  if (stage === "inspect") arrived.add("compare");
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
    if (arrived.has("compare")) {
      return "Marble reached Compare and Inspect. Human disposition still missing.";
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
  factory.dataset.progress = name;
  paintOverview();
  setStatus(finaleProgress, finaleCaption());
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
async function advanceTo(stage, progressName) {
  const id = runId;
  const chapterId = chapterFor(stage);
  const visible = await whenChapterInView(chapterId);
  if (!visible || id !== runId) return false;
  const moved = await travelTo(stage);
  if (!moved || id !== runId) return false;
  noteArrival(stage);
  if (progressName) setProgress(progressName);
  else paintOverview();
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
  factory.dataset.run = "idle";
  factory.dataset.verify = "idle";
  factory.dataset.gate = "held";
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
  setProgress("launch");
  if (beats.launch || beats.launch === 0) paintMarble(beats.launch, "launch");
}
async function runSample() {
  if (!factory) return;
  if (factory.dataset.gate === "lifted") resetSample();
  cancelRuns();
  const id = runId;
  factory.dataset.run = "running";
  factory.dataset.verify = "idle";
  setPlanPills("scoping");
  setStatus(status, "Scripted sample running. No live model was scored.");
  if (!(await advanceTo("plan", "plan"))) return;
  if (id !== runId) return;
  setPlanPills("planned");
  factory.dataset.run = "planned";
  setStatus(status, "Plan recorded. Continue down the track.");
  if (!(await waitMs(450))) return;
  if (id !== runId) return;
  await advanceTo("review", "review");
}
async function runVerify() {
  if (!factory) return;
  cancelRuns();
  const id = runId;
  factory.dataset.verify = "fail";
  setStatus(verifyLabel, "Pass 1 hits fail.");
  setStatus(verifyMark, "×");
  setStatus(verifyStatus, "Illustrative pass 1 failed. The track loops back.");
  if (!(await advanceTo("verify-fail"))) return;
  if (!(await waitMs(420)) || id !== runId) return;
  factory.dataset.verify = "retry";
  setStatus(verifyLabel, "Retrying the scripted check.");
  setStatus(verifyMark, "↻");
  if (!(await advanceTo("verify-retry"))) return;
  if (!(await waitMs(420)) || id !== runId) return;
  factory.dataset.verify = "pass";
  setStatus(verifyLabel, "Pass 2 hits pass. Exit open.");
  setStatus(verifyMark, "✓");
  setStatus(
    verifyStatus,
    "Pass 2 passed. The missing-tool fixture stays INCOMPLETE until a person decides.",
  );
  if (!(await advanceTo("verify-pass", "verify"))) return;
  if (!(await waitMs(360)) || id !== runId) return;
  if (!(await advanceTo("compare", "compare"))) return;
  if (!(await waitMs(360)) || id !== runId) return;
  if (!(await advanceTo("inspect", "inspect"))) return;
  if (!(await waitMs(360)) || id !== runId) return;
  await advanceTo("gate", "gate");
}
async function liftGate() {
  if (!factory || !gate) return;
  const verifyWasOpen =
    factory.dataset.verify === "fail" || factory.dataset.verify === "retry";
  cancelRuns();
  const id = runId;
  if (verifyWasOpen) {
    factory.dataset.verify = "canceled";
    setStatus(verifyLabel, "Check canceled.");
    setStatus(verifyMark, "");
    setStatus(
      verifyStatus,
      "Verify canceled. The missing-tool fixture stays INCOMPLETE.",
    );
  }
  factory.dataset.gate = "lifted";
  gate.setAttribute("data-open", "true");
  setStatus(gateStatus, "Barrier lifted for this sample. A person still decides production.");
  setProgress("lifted");
  if (!(await advanceTo("exit"))) return;
  if (!(await waitMs(420)) || id !== runId) return;
  if (!(await advanceTo("finale", "finale"))) return;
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
    layoutTrack();
    paintMarble(
      Math.min(currentLength || beats.launch || 0, gateLimit()),
      marble?.dataset.stage ?? "launch",
    );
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
