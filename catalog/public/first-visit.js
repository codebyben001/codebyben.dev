document.documentElement.classList.add("js");
const factory = document.querySelector("[data-factory]");
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const status = document.getElementById("factory-status");
const verifyStatus = document.getElementById("verify-status");
const verifyLabel = document.getElementById("verify-pass-label");
const verifyMark = document.getElementById("verify-mark");
const retryBall = document.getElementById("retry-ball");
const gate = document.getElementById("chapter-gate");
const gateStatus = document.getElementById("gate-status");
const copy = document.getElementById("copy-request");
const request = document.getElementById("request-text");
const chapters = {
  review: "chapter-review",
  plan: "chapter-plan",
  verify: "chapter-verify",
  compare: "chapter-compare",
  inspect: "chapter-compare",
  resume: "chapter-gate",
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
function jumpTo(id) {
  const node = document.getElementById(id);
  if (!node) return;
  node.scrollIntoView({ block: "start", behavior: reduceMotion.matches ? "auto" : "smooth" });
  const heading = node.querySelector("h1, h2");
  if (heading instanceof HTMLElement) heading.setAttribute("tabindex", "-1");
  heading?.focus({ preventScroll: true });
}
function resetSample() {
  if (!factory) return;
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
  if (retryBall) {
    retryBall.setAttribute("cx", "44");
    retryBall.setAttribute("cy", "118");
  }
}
function runSample() {
  if (!factory) return;
  factory.dataset.run = "running";
  setPlanPills("scoping");
  setStatus(status, "Scripted sample running. No live model was scored.");
  window.setTimeout(() => {
    setPlanPills("planned");
    factory.dataset.run = "planned";
    setStatus(status, "Plan recorded. Continue down the track.");
  }, reduceMotion.matches ? 0 : 450);
}
function placeBall(pass) {
  if (!retryBall) return;
  if (pass === 1) {
    retryBall.setAttribute("cx", "110");
    retryBall.setAttribute("cy", "184");
  } else if (pass === 2) {
    retryBall.setAttribute("cx", "296");
    retryBall.setAttribute("cy", "118");
  } else {
    retryBall.setAttribute("cx", "44");
    retryBall.setAttribute("cy", "118");
  }
}
function runVerify() {
  if (!factory) return;
  factory.dataset.verify = "fail";
  setStatus(verifyLabel, "Pass 1 hits fail.");
  setStatus(verifyMark, "×");
  setStatus(verifyStatus, "Pass 1 failed. The track loops back.");
  placeBall(1);
  window.setTimeout(() => {
    factory.dataset.verify = "retry";
    setStatus(verifyLabel, "Retrying the scripted check.");
    setStatus(verifyMark, "↻");
    placeBall(0);
    window.setTimeout(() => {
      factory.dataset.verify = "pass";
      setStatus(verifyLabel, "Pass 2 hits pass. Exit open.");
      setStatus(verifyMark, "✓");
      setStatus(verifyStatus, "Pass 2 passed. The invented sample still stays incomplete until a person decides.");
      placeBall(2);
    }, reduceMotion.matches ? 0 : 420);
  }, reduceMotion.matches ? 0 : 420);
}
function liftGate() {
  if (!factory || !gate) return;
  factory.dataset.gate = "lifted";
  gate.setAttribute("data-open", "true");
  setStatus(gateStatus, "Barrier lifted for this sample. A person still decides production.");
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
  jumpTo("chapter-launch");
});
for (const button of document.querySelectorAll("[data-job]")) {
  button.addEventListener("click", () => {
    for (const other of document.querySelectorAll("[data-job]")) {
      other.setAttribute("aria-pressed", other === button ? "true" : "false");
    }
    jumpTo(chapters[button.dataset.job] ?? "chapter-launch");
  });
}
