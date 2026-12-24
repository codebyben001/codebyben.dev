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
const jobs = {
  review: { panel: "job-review", heading: "job-review-heading", stage: "review" },
  plan: { panel: "job-plan", heading: "job-plan-heading", stage: "plan" },
  verify: { panel: "job-verify", heading: "job-verify-heading", stage: "verify" },
  compare: { panel: "job-compare", heading: "job-compare-heading", stage: "compare" },
  inspect: { panel: "job-inspect", heading: "inspect-heading", stage: "inspect" },
  resume: { panel: "job-resume", heading: "job-resume-heading", stage: "gate" },
};
const progressOrder = ["launch", "plan", "review", "verify", "compare", "gate"];
let runId = 0;
const timers = new Set();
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
function cancelRuns() {
  runId += 1;
  for (const timer of timers) window.clearTimeout(timer);
  timers.clear();
}
function offsetWithin(node, root) {
  let x = 0;
  let y = 0;
  let current = node;
  while (current && current !== root) {
    x += current.offsetLeft;
    y += current.offsetTop;
    current = current.offsetParent;
  }
  return { x, y };
}
function visibleWaypoint(name) {
  const nodes = document.querySelectorAll('[data-waypoint="' + name + '"]');
  for (const node of nodes) {
    if (node.offsetParent !== null || node.getClientRects().length) return node;
  }
  return nodes[0];
}
function placeMarble(name) {
  const waypoint = visibleWaypoint(name);
  if (!waypoint || !marble || !factory) return;
  const point = offsetWithin(waypoint, factory);
  const x = point.x + waypoint.offsetWidth / 2 - marble.offsetWidth / 2;
  const y = point.y + waypoint.offsetHeight / 2 - marble.offsetHeight / 2;
  marble.style.transform = "translate(" + x + "px, " + y + "px)";
  marble.dataset.stage = name;
  factory.dataset.stage = name;
}
function setProgress(name) {
  if (!factory) return;
  factory.dataset.progress = name;
  const reached = progressOrder.indexOf(name === "inspect" ? "compare" : name);
  for (const item of document.querySelectorAll("[data-overview]")) {
    const index = progressOrder.indexOf(item.dataset.overview);
    item.setAttribute("data-reached", index !== -1 && index <= Math.max(reached, 0) ? "true" : "false");
  }
  const labels = {
    launch: "Marble at launch. Human disposition still missing.",
    plan: "Marble reached Plan. Human disposition still missing.",
    review: "Marble reached Review. Human disposition still missing.",
    verify: "Illustrative verify loop finished. Missing-tool fixture stays INCOMPLETE. Human disposition still missing.",
    compare: "Marble reached Compare and Inspect. Human disposition still missing.",
    inspect: "Marble reached Inspect. Human disposition still missing.",
    gate: "Marble stopped at the human hold. A person still decides production.",
    lifted: "Sample hold lifted. A person still decides production.",
    finale: "Marble reached the overview. Human disposition still missing.",
  };
  setStatus(finaleProgress, labels[name] ?? labels.launch);
}
function jumpToPanel(panelId, headingId, stage) {
  const panel = document.getElementById(panelId);
  const heading = document.getElementById(headingId);
  if (!panel) return;
  panel.scrollIntoView({ block: "nearest", behavior: "auto" });
  heading?.focus({ preventScroll: true });
  placeMarble(stage);
}
function resetSample() {
  if (!factory) return;
  cancelRuns();
  factory.dataset.run = "idle";
  factory.dataset.verify = "idle";
  factory.dataset.gate = "held";
  gate?.setAttribute("data-open", "false");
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
  placeMarble("launch");
}
function runSample() {
  if (!factory) return;
  cancelRuns();
  factory.dataset.run = "running";
  setPlanPills("scoping");
  setStatus(status, "Scripted sample running. No live model was scored.");
  setProgress("plan");
  placeMarble("plan");
  later(() => {
    setPlanPills("planned");
    factory.dataset.run = "planned";
    setStatus(status, "Plan recorded. Continue down the track.");
    setProgress("review");
    placeMarble("review");
  }, 450);
}
function runVerify() {
  if (!factory) return;
  cancelRuns();
  factory.dataset.verify = "fail";
  setStatus(verifyLabel, "Pass 1 hits fail.");
  setStatus(verifyMark, "×");
  setStatus(verifyStatus, "Illustrative pass 1 failed. The track loops back.");
  placeMarble("verify-fail");
  later(() => {
    factory.dataset.verify = "retry";
    setStatus(verifyLabel, "Retrying the scripted check.");
    setStatus(verifyMark, "↻");
    placeMarble("verify-retry");
    later(() => {
      factory.dataset.verify = "pass";
      setStatus(verifyLabel, "Pass 2 hits pass. Exit open.");
      setStatus(verifyMark, "✓");
      setStatus(
        verifyStatus,
        "Pass 2 passed. The missing-tool fixture stays INCOMPLETE until a person decides.",
      );
      setProgress("verify");
      placeMarble("verify-pass");
    }, 420);
  }, 420);
}
function liftGate() {
  if (!factory || !gate) return;
  factory.dataset.gate = "lifted";
  gate.setAttribute("data-open", "true");
  setStatus(gateStatus, "Barrier lifted for this sample. A person still decides production.");
  setProgress("lifted");
  placeMarble("gate");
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
document.getElementById("replay-sample")?.addEventListener("click", () => {
  resetSample();
  document.getElementById("chapter-launch")?.scrollIntoView({ block: "start", behavior: "auto" });
  document.querySelector("#chapter-launch h1")?.focus({ preventScroll: true });
});
for (const button of document.querySelectorAll("[data-job]")) {
  button.addEventListener("click", () => {
    for (const other of document.querySelectorAll("[data-job]")) {
      other.setAttribute("aria-pressed", other === button ? "true" : "false");
    }
    const job = jobs[button.dataset.job];
    if (!job) return;
    jumpToPanel(job.panel, job.heading, job.stage);
    setProgress(job.stage);
  });
}
window.addEventListener("resize", () => {
  placeMarble(marble?.dataset.stage ?? "launch");
});
window.addEventListener("scrollend", () => {
  placeMarble(marble?.dataset.stage ?? "launch");
});
window.addEventListener(
  "scroll",
  () => {
    if (!factory || factory.dataset.verify === "fail" || factory.dataset.verify === "retry") return;
    const chapters = [
      ["chapter-launch", "launch"],
      ["chapter-plan", "plan"],
      ["chapter-review", "review"],
      ["chapter-verify", factory.dataset.verify === "pass" ? "verify-pass" : "verify"],
      ["chapter-compare", "compare"],
      ["chapter-gate", "gate"],
      ["chapter-finale", "finale"],
    ];
    const mid = window.innerHeight * 0.38;
    let current = "launch";
    for (const [id, stage] of chapters) {
      const node = document.getElementById(id);
      if (!node) continue;
      const rect = node.getBoundingClientRect();
      if (rect.top <= mid && rect.bottom > mid) current = stage;
    }
    placeMarble(current);
  },
  { passive: true },
);
requestAnimationFrame(() => {
  placeMarble("launch");
  setProgress("launch");
});
