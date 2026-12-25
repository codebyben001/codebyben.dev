// The entire animation is a function of document position. No clocks, gates,
// touch handlers, animations that must finish, or scroll ownership.
(() => {
  const section = document.getElementById("factory-line");
  if (!section) return;
  const board = section.querySelector("[data-factory-board]");
  const art = section.querySelector("[data-factory-art]");
  const ticket = section.querySelector("[data-factory-workpiece]");
  const ticketFace = section.querySelector("[data-factory-ticket]");
  const shell = section.querySelector("[data-factory-shell]");
  const shadow = section.querySelector("[data-factory-shell-shadow]");
  const core = section.querySelector("[data-factory-core]");
  const field = section.querySelector("[data-factory-field]");
  const reviewerFace = section.querySelector("[data-factory-review-ticket]");
  const branchTrace = section.querySelector("[data-factory-branch-trace]");
  const iris = section.querySelector("[data-factory-review-iris]");
  const scan = section.querySelector("[data-factory-test-scan]");
  const plates = [...section.querySelectorAll("[data-factory-checkpoint-plate]")];
  const clasps = [...section.querySelectorAll("[data-factory-clasp]")];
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
  const traces = new Map(
    [...section.querySelectorAll("[data-factory-trace]")].map((trace) => [trace.dataset.factoryTrace, trace]),
  );
  const titles = {
    request: "Intake",
    plan: "Scope the fix",
    work: "Make the change",
    review: "Independent review",
    checkpoint: "Save the handoff",
    evidence: "Check the fix",
    decision: "Human decision",
  };
  if (!board || !art || !ticket || !ticketFace || !shell || !shadow || !core || !field ||
      !reviewer || !reviewerFace || !branch || !branchTrace || !caption || !progressBar ||
      traces.size !== 8 ||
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
      const id = path.getAttribute("data-factory-leg");
      const trace = traces.get(id);
      if (!trace) return;
      route.push({ path, trace, start: length, size });
      length += size;
      distances.set(id, length);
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
  const mix = (a, b, t) => a + (b - a) * t;
  const smooth = (t) => t * t * (3 - 2 * t);
  const cssColor = (a, b, t) =>
    `rgb(${a.map((value, i) => Math.round(mix(value, b[i], t))).join(", ")})`;
  const rgb = (hex) => hex.match(/../g).map((pair) => Number.parseInt(pair, 16));

  // Shapes share ordered perimeter samples. Interpolating the same points,
  // rather than crossfading artwork, keeps one body and its core on the belt.
  const shapes = [
    { w: 32, h: 32, curve: 2, shell: "ffbc66", field: "493226" },      // intake orb
    { w: 40, h: 34, sides: 6, shell: "ffa180", field: "543533" },      // cut plan jig
    { w: 45, h: 25, curve: 5, notch: 6, shell: "a7b9ff", field: "26385e" }, // build cartridge
    { w: 33, h: 36, curve: 2.15, shell: "f3bce9", field: "493352" },  // review aperture
    { w: 46, h: 22, curve: 5, shell: "a0e9ce", field: "284842" },     // clipped archive
    { w: 42, h: 32, curve: 4, shell: "d9c4ff", field: "463955" },     // test plate
    { w: 43, h: 28, curve: 3.5, shell: "dcee81", field: "3e482d" },   // handoff parcel
  ].map(({ w, h, curve = 2, sides, notch = 0, shell, field }) => ({
    shell: rgb(shell),
    field: rgb(field),
    points: Array.from({ length: 32 }, (_, i) => {
      const angle = i * Math.PI / 16;
      const x = Math.cos(angle);
      const y = Math.sin(angle);
      if (sides) {
        const half = Math.PI / sides;
        const radius = Math.cos(half) / Math.cos(angle % (half * 2) - half);
        return [w * x * radius, h * y * radius];
      }
      const xInset = notch * unit(1 - Math.abs(y) * 4);
      return [
        (w - xInset) * Math.sign(x) * Math.pow(Math.abs(x), 2 / curve),
        h * Math.sign(y) * Math.pow(Math.abs(y), 2 / curve),
      ];
    }),
  }));

  const fullView = "0 0 840 430";
  let queued = false;
  let anchor = -1;
  let lastStage = "";
  let lastMode = "";
  const initialHash = location.hash;
  const initialChapter = chapters.find((item) => `#${item.id}` === initialHash);
  // Preserve native Back/Forward scroll restoration, including BFCache.
  const navigationType = performance.getEntriesByType("navigation")[0]?.type;
  let initial = Boolean(initialChapter) && navigationType !== "back_forward";
  let alignmentStarted = false;

  function translate(point) {
    return `translate(${number(point.x)} ${number(point.y)})`;
  }

  function paintTrace(trace, offset, visible) {
    trace.setAttribute("stroke-dasharray", `${number(offset)} 2000`);
    trace.setAttribute("opacity", visible ? "1" : "0");
  }

  function morph(index, fraction, distance) {
    const start = shapes[index];
    const end = shapes[Math.min(index + 1, shapes.length - 1)];
    const phase = smooth(fraction);
    const points = start.points.map(([x, y], i) => [
      mix(x, end.points[i][0], phase),
      mix(y, end.points[i][1], phase),
    ]);
    const midpoint = (a, b) => `${number((a[0] + b[0]) / 2)} ${number((a[1] + b[1]) / 2)}`;
    const path = `M${midpoint(points.at(-1), points[0])}${points
      .map((point, i) => `Q${number(point[0])} ${number(point[1])} ${midpoint(point, points[(i + 1) % points.length])}`)
      .join("")}Z`;
    shell.setAttribute("d", path);
    shadow.setAttribute("d", path);
    shell.setAttribute("fill", cssColor(start.shell, end.shell, phase));
    field.setAttribute("fill", cssColor(start.field, end.field, phase));

    // The core rolls as the carrier travels; the chassis rocks and compresses
    // under each machine. Both are a pure function of scroll position.
    core.setAttribute("transform", `rotate(${number(distance * 2.85)})`);
    const bounce = Math.sin(Math.PI * fraction);
    const rock = -8 * bounce * Math.cos(Math.PI * fraction);
    const press = Math.pow(Math.sin(Math.PI * fraction), 4);
    ticketFace.setAttribute("transform", `rotate(${number(rock)}) scale(${number(1 + .055 * press)} ${number(1 - .08 * press)})`);
    ticket.dataset.form = chapters[index].dataset.factoryStage;
    for (const layer of layers) {
      const detail = chapters.findIndex((chapter) => chapter.dataset.factoryStage === layer.dataset.packetLayer);
      const opacity = detail === index ? 1 - phase : (detail === index + 1 ? phase : 0);
      layer.setAttribute("opacity", String(number(opacity)));
      layer.setAttribute("transform", `translate(0 ${number(-8 * (1 - opacity))})`);
      if (layer.dataset.packetLayer === "checkpoint") {
        for (const plate of plates) {
          const side = plate.dataset.factoryCheckpointPlate === "top" ? -1 : 1;
          plate.setAttribute("transform", `translate(0 ${number(side * 20 * (1 - opacity))})`);
        }
      } else if (layer.dataset.packetLayer === "evidence" && scan) {
        const scanPhase = unit((phase - .3) / .64);
        scan.setAttribute("transform", `translate(${number(mix(-30, 30, scanPhase))} 0)`);
        scan.setAttribute("opacity", String(index === detail - 1 ? number(Math.sin(scanPhase * Math.PI)) : 0));
      } else if (layer.dataset.packetLayer === "decision") {
        for (const clasp of clasps) {
          const side = clasp.dataset.factoryClasp === "left" ? -1 : 1;
          clasp.setAttribute("transform", `translate(${number(side * 10 * (1 - opacity))} 0)`);
        }
      }
    }
  }

  function place(distance) {
    const leg = route.find((piece) => distance <= piece.start + piece.size) ?? route[route.length - 1];
    const local = clamp(distance - leg.start, 0, leg.size);
    const point = leg.path.getPointAtLength(local);
    ticket.setAttribute("transform", translate(point));
    ticket.dataset.distance = String(number(distance));
    ticket.dataset.leg = leg.path.getAttribute("data-factory-leg");
    return point;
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
    place(0);
    morph(0, 0, 0);
    for (const leg of route) paintTrace(leg.trace, 0, false);
    paintTrace(branchTrace, 0, false);
    reviewer.dataset.active = "false";
    reviewer.setAttribute("opacity", "0");
    for (const actuator of actuators) actuator.removeAttribute("transform");
    iris?.removeAttribute("transform");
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

  function actuate(distance, reviewPoint, reviewActive) {
    for (const actuator of actuators) {
      const stage = actuator.dataset.factoryActuator;
      const midpoint = distances.get(stage);
      const pressure = stage === "review"
        ? (reviewActive ? unit(1 - Math.hypot(reviewPoint.x - 382, reviewPoint.y - 305) / 53) : 0)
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
    let fraction = 0;
    if (index < stops.length - 1) {
      const next = stops[index + 1];
      // Native anchors round subpixels differently across browsers. Treat a
      // one-CSS-pixel arrival as the exact station, with no animation delay.
      const offset = scroll - current.y;
      fraction = Math.abs(offset) <= 1 ? 0 : unit(offset / Math.max(1, next.y - current.y));
      distance += (distances.get(next.stage) - distance) * fraction;
    }
    distance = clamp(distance, 0, length);
    if (scroll >= stops[stops.length - 1].y - 1) distance = length;
    const point = place(distance);
    const progress = unit(distance / length);
    section.dataset.progress = String(number(progress));
    progressBar.style.width = `${number(progress * 100)}%`;
    morph(index, fraction, distance);
    for (const leg of route) {
      const offset = clamp(distance - leg.start, 0, leg.size);
      paintTrace(leg.trace, offset, offset > 0);
    }
    const reviewFraction = unit((distance - split) / (join - split));
    const reviewOffset = branchLength * reviewFraction;
    const reviewActive = distance > split && distance < join;
    const reviewPoint = branch.getPointAtLength(reviewOffset);
    const aperture = reviewActive ? smooth(unit(1 - Math.hypot(reviewPoint.x - 382, reviewPoint.y - 305) / 66)) : 0;
    iris?.setAttribute("transform", `rotate(${number(aperture * 21)}) scale(${number(1 + aperture * .14)})`);
    paintTrace(branchTrace, reviewOffset, reviewOffset > 0);
    reviewer.dataset.active = String(reviewActive);
    reviewer.setAttribute("transform", translate(reviewPoint));
    const separate = unit(reviewFraction * 9) * unit((1 - reviewFraction) * 9);
    reviewer.setAttribute("opacity", reviewActive ? String(number(separate)) : "0");
    reviewerFace.setAttribute("transform", `rotate(${number(reviewOffset * 1.7)}) scale(${number(.45 + .55 * separate)})`);
    actuate(distance, reviewPoint, reviewActive);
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
    if (!initial || location.hash !== initialHash) return;
    const margin = parseFloat(getComputedStyle(initialChapter).scrollMarginBlockStart);
    const top = window.scrollY || document.documentElement.scrollTop || 0;
    const limit = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    const target = clamp(top + initialChapter.getBoundingClientRect().top - margin, 0, limit);
    if (Math.abs(top - target) > 1) {
      initialChapter.scrollIntoView({ block: "start", behavior: "instant" });
      schedule();
    }
  }

  function settleInitialFragment() {
    if (!initial || alignmentStarted) return;
    alignmentStarted = true;
    alignInitialFragment();
    // WebKit can reset a reload to the top after load/pageshow and font
    // layout. Allow only an untouched initial chapter a bounded repair
    // window after the current fonts settle; the story itself owns no scroll.
    const afterFonts = () => {
      const deadline = performance.now() + 450;
      let frames = 0;
      const settle = () => {
        if (!initial || location.hash !== initialHash) return;
        alignInitialFragment();
        if (++frames < 60 && performance.now() < deadline) requestAnimationFrame(settle);
        else initial = false;
      };
      requestAnimationFrame(settle);
    };
    if (document.fonts?.ready) document.fonts.ready.then(afterFonts, afterFonts);
    else afterFonts();
  }

  const interacted = () => { initial = false; };
  window.addEventListener("pointerdown", interacted, { passive: true, once: true });
  window.addEventListener("wheel", interacted, { passive: true, once: true });
  window.addEventListener("touchstart", interacted, { passive: true, once: true });
  window.addEventListener("touchmove", interacted, { passive: true, once: true });
  window.addEventListener("keydown", interacted, { once: true });
  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", schedule, { passive: true });
  window.addEventListener("orientationchange", schedule, { passive: true });
  window.addEventListener("hashchange", () => { interacted(); schedule(); });
  window.addEventListener("pagehide", interacted);
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) interacted();
    else requestAnimationFrame(settleInitialFragment);
    schedule();
  });
  window.visualViewport?.addEventListener("resize", schedule, { passive: true });
  const watchMedia = (query) => query.addEventListener ? query.addEventListener("change", schedule) : query.addListener(schedule);
  for (const query of [media, narrow, short]) watchMedia(query);
  if ("ResizeObserver" in window) {
    const observer = new ResizeObserver(schedule);
    observer.observe(board);
    for (const chapter of chapters) observer.observe(chapter);
  }
  render();
  if (document.readyState === "complete") requestAnimationFrame(settleInitialFragment);
  else window.addEventListener("load", () => requestAnimationFrame(settleInitialFragment), { once: true });
  document.fonts?.ready.then(schedule);
})();
