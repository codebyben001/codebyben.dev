// The entire animation is a function of document position. No clocks, gates,
// touch handlers, animations that must finish, or scroll ownership.
(() => {
  const section = document.getElementById("factory-line");
  if (!section) return;
  const board = section.querySelector("[data-factory-board]");
  const art = section.querySelector("[data-factory-art]");
  const ticket = section.querySelector("[data-factory-workpiece]");
  const ticketFace = section.querySelector("[data-factory-ticket]");
  const reviewer = section.querySelector("[data-factory-review-piece]");
  const branch = section.querySelector("[data-factory-review-route]");
  const caption = section.querySelector("[data-factory-caption]");
  const progressBar = section.querySelector("[data-factory-progress]");
  const chapters = [...section.querySelectorAll("[data-factory-stage]")];
  const legs = [...section.querySelectorAll("[data-factory-leg]")];
  const jumps = [...section.querySelectorAll("[data-factory-jump]")];
  const stations = [...section.querySelectorAll("[data-factory-station]")];
  const layers = [...section.querySelectorAll("[data-packet-layer]")];
  const actuators = [...section.querySelectorAll("[data-factory-actuator]")];
  const titles = {
    request: "Request",
    plan: "Plan",
    work: "Work",
    review: "Review",
    checkpoint: "Checkpoint",
    evidence: "Evidence",
    decision: "Human decision",
  };
  if (!board || !art || !ticket || !ticketFace || !reviewer || !branch || !caption || !progressBar ||
      chapters.length !== 7 || legs.length !== 8 || typeof branch.getTotalLength !== "function") return;

  // SVG paths are the authoritative conveyor geometry. Compute distances,
  // including the branch split and reunion, from the very same visible paths.
  const distances = new Map([["request", 0]]);
  let length = 0;
  const route = [];
  try {
    for (const path of legs) {
      const size = path.getTotalLength();
      if (!(size > 0) || !Number.isFinite(size)) return;
      route.push({ path, start: length, size });
      length += size;
      distances.set(path.getAttribute("data-factory-leg"), length);
    }
  } catch {
    return;
  }
  const split = distances.get("fork");
  const join = distances.get("merge");
  const branchLength = branch.getTotalLength();
  if (!(branchLength > 0) || !(join > split) ||
      chapters.some((chapter) => !distances.has(chapter.dataset.factoryStage))) return;

  const media = window.matchMedia("(prefers-reduced-motion: reduce)");
  const narrow = window.matchMedia("(max-width: 46rem)");
  const short = window.matchMedia("(max-width: 46rem) and (max-height: 450px)");
  const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
  const unit = (n) => clamp(n, 0, 1);
  const number = (n) => Number(n.toFixed(5));
  const fullView = "0 0 840 430";
  let queued = false;
  let anchor = -1;
  let lastStage = "";
  let lastMode = "";
  let initial = true;

  function pose(path, position) {
    const point = path.getPointAtLength(position);
    return `translate(${number(point.x)} ${number(point.y)})`;
  }

  function place(distance) {
    const leg = route.find((piece) => distance <= piece.start + piece.size) ?? route[route.length - 1];
    const local = clamp(distance - leg.start, 0, leg.size);
    const point = leg.path.getPointAtLength(local);
    ticket.setAttribute("transform", `translate(${number(point.x)} ${number(point.y)})`);
    ticket.dataset.distance = String(number(distance));
    ticket.dataset.leg = leg.path.getAttribute("data-factory-leg");
    return point;
  }

  function layerProgress(name, distance) {
    const index = chapters.findIndex((chapter) => chapter.dataset.factoryStage === name);
    if (index < 1) return 0;
    const start = distances.get(chapters[index - 1].dataset.factoryStage);
    const end = distances.get(name);
    return unit((distance - start) / (end - start));
  }

  function markStage(stage) {
    if (stage === lastStage) return;
    lastStage = stage;
    section.dataset.activeStage = stage;
    caption.textContent = titles[stage];
    for (const link of jumps) {
      if (link.dataset.factoryJump === stage) link.setAttribute("aria-current", "step");
      else link.removeAttribute("aria-current");
    }
    for (const station of stations) {
      station.dataset.lit = String(station.dataset.factoryStation === stage);
    }
  }

  function staticPose(reduced) {
    section.dataset.motion = reduced ? "reduced" : "static";
    section.dataset.progress = "0";
    section.style.removeProperty("--line-anchor");
    anchor = -1;
    lastStage = "";
    section.dataset.activeStage = "request";
    caption.textContent = "The full line";
    for (const jump of jumps) jump.removeAttribute("aria-current");
    for (const station of stations) station.removeAttribute("data-lit");
    art.setAttribute("viewBox", fullView);
    ticketFace.setAttribute("transform", "scale(1.7)");
    place(0);
    reviewer.dataset.active = "false";
    reviewer.setAttribute("opacity", "0");
    for (const layer of layers) layer.setAttribute("opacity", "0");
    for (const actuator of actuators) actuator.removeAttribute("transform");
    progressBar.style.width = "0%";
  }

  function measureAnchor() {
    // Match native anchor navigation to the very same scroll measurement.
    // Stable viewport units in CSS avoid a height change when browser bars
    // show/hide; remeasure for actual font/layout/rotation changes.
    const top = parseFloat(window.getComputedStyle(board).top);
    const desktop = Number.isFinite(top) ? top + 20 : 16;
    const next = narrow.matches && !short.matches
      ? Math.ceil(board.getBoundingClientRect().height + 12)
      : Math.round(short.matches ? 16 : desktop);
    if (next !== anchor) {
      anchor = next;
      section.style.setProperty("--line-anchor", `${anchor}px`);
    }
  }

  function camera(point, reviewFraction) {
    if (!narrow.matches || short.matches) {
      art.setAttribute("viewBox", fullView);
      return;
    }
    const bounds = art.getBoundingClientRect();
    // Close-up for the ticket and its station; widen continuously at the
    // branch so both active lines and the reunion remain visible.
    const widening = unit(reviewFraction * 3) * unit((1 - reviewFraction) * 3);
    const height = 242 + 110 * widening;
    const width = clamp(height * bounds.width / Math.max(1, bounds.height), 330, 840);
    const centerY = point.y * (1 - widening) + 224 * widening;
    const x = clamp(point.x - width * .50, 0, 840 - width);
    const y = clamp(centerY - height * .50, 0, 430 - height);
    art.setAttribute("viewBox", `${number(x)} ${number(y)} ${number(width)} ${number(height)}`);
  }

  function actuate(distance, reviewFraction) {
    for (const actuator of actuators) {
      const stage = actuator.dataset.factoryActuator;
      const midpoint = distances.get(stage);
      const pressure = stage === "review"
        ? unit(1 - Math.abs(reviewFraction - (distances.get("review") - split) / (join - split)) * 6)
        : unit(1 - Math.abs(distance - midpoint) / 40);
      // A stamp approaches the ticket then withdraws as the belt carries it
      // onward. There is no independent animation clock or collision gate.
      actuator.setAttribute("transform", `translate(0 ${number(pressure * 13)})`);
      actuator.dataset.offset = String(number(pressure * 13));
    }
  }

  function render() {
    queued = false;
    const mode = media.matches ? "reduced" : "full";
    if (mode === "reduced") {
      if (lastMode !== mode) staticPose(true);
      lastMode = mode;
      return;
    }
    if (lastMode !== mode) {
      lastMode = mode;
      section.dataset.motion = mode;
      lastStage = "";
    }
    measureAnchor();
    const scroll = window.scrollY || document.documentElement.scrollTop || 0;
    const stops = chapters.map((chapter) => ({
      stage: chapter.dataset.factoryStage,
      y: chapter.getBoundingClientRect().top + scroll - anchor,
    }));
    let index = 0;
    while (index < stops.length - 1 && scroll >= stops[index + 1].y - 1) index++;
    const current = stops[index];
    let distance = distances.get(current.stage);
    if (index < stops.length - 1) {
      const next = stops[index + 1];
      // Native anchors round subpixels differently across browsers. Treat a
      // one-CSS-pixel arrival as the exact station, with no animation delay.
      const offset = scroll - current.y;
      const fraction = Math.abs(offset) <= 1 ? 0 : unit(offset / Math.max(1, next.y - current.y));
      distance += (distances.get(next.stage) - distance) * fraction;
    }
    distance = clamp(distance, 0, length);
    if (scroll >= stops[stops.length - 1].y - 1) distance = length;
    const point = place(distance);
    const progress = unit(distance / length);
    section.dataset.progress = String(number(progress));
    progressBar.style.width = `${number(progress * 100)}%`;
    ticketFace.setAttribute("transform", narrow.matches && !short.matches ? "scale(2)" : "scale(1.7)");
    const reviewFraction = unit((distance - split) / (join - split));
    const reviewActive = distance > split && distance < join;
    reviewer.dataset.active = String(reviewActive);
    reviewer.setAttribute("transform", pose(branch, branchLength * reviewFraction));
    reviewer.setAttribute("opacity", reviewActive ? String(number(unit(reviewFraction * 12) * unit((1 - reviewFraction) * 12))) : "0");
    for (const layer of layers) {
      const fraction = layerProgress(layer.dataset.packetLayer, distance);
      layer.setAttribute("opacity", String(number(fraction)));
      // Paper layers physically slide into the same packet as the route
      // advances, and slide back out when the reader reverses.
      layer.setAttribute("transform", `translate(0 ${number((1 - fraction) * -11)})`);
    }
    actuate(distance, reviewFraction);
    markStage(current.stage);
    camera(point, reviewFraction);
  }

  function schedule() {
    if (!queued) {
      queued = true;
      requestAnimationFrame(render);
    }
  }

  function alignInitialFragment() {
    if (!initial) return;
    initial = false;
    if (media.matches) return;
    const chapter = chapters.find((item) => `#${item.id}` === location.hash);
    // CSS fallback margins work before JS. Align a directly opened chapter
    // once to the measured board, only if the reader has not interacted.
    if (chapter) chapter.scrollIntoView({ block: "start" });
    schedule();
  }

  const interacted = () => { initial = false; };
  window.addEventListener("pointerdown", interacted, { passive: true, once: true });
  window.addEventListener("wheel", interacted, { passive: true, once: true });
  window.addEventListener("touchstart", interacted, { passive: true, once: true });
  window.addEventListener("keydown", interacted, { once: true });
  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", schedule, { passive: true });
  window.addEventListener("orientationchange", schedule, { passive: true });
  window.addEventListener("hashchange", schedule);
  window.addEventListener("pageshow", schedule);
  window.visualViewport?.addEventListener("resize", schedule, { passive: true });
  const watchMedia = (query) => query.addEventListener ? query.addEventListener("change", schedule) : query.addListener(schedule);
  for (const query of [media, narrow, short]) watchMedia(query);
  if ("ResizeObserver" in window) {
    const observer = new ResizeObserver(schedule);
    observer.observe(board);
    for (const chapter of chapters) observer.observe(chapter);
  }
  render();
  if (document.readyState === "complete") requestAnimationFrame(alignInitialFragment);
  else window.addEventListener("load", () => requestAnimationFrame(alignInitialFragment), { once: true });
  document.fonts?.ready.then(schedule);
})();
