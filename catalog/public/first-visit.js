(() => {
  const byId = (id) => document.getElementById(id);
  const all = (selector) => [...document.querySelectorAll(selector)];
  const factory = document.querySelector("[data-factory]");
  const consolePanel = document.querySelector(".console");
  const marble = byId("factory-marble");
  const carriage = byId("carriage");
  const spin = byId("spin");
  const lens = document.querySelector(".lens");
  const run = byId("run-sample");
  const lift = byId("lift-gate");
  const check = byId("run-verify");
  const replay = byId("replay-sample");
  const copy = byId("copy-request");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const stacked = matchMedia("(width <= 900px)");
  const settleMs = 200;
  const scenes = all("[data-track-stage]");
  const chapters = scenes.map((scene) => byId("chapter-" + scene.dataset.trackStage));
  const lastHeadings = chapters.map((chapter) =>
    [...chapter.querySelectorAll(".job-preview h3")].at(-1),
  );
  const branches = all("[data-plan-branch]").map((node) => ({
    node,
    signal: node.querySelector(".signal"),
  }));
  const stations = all("[data-station]");
  const overview = all("[data-overview]");
  const mapStops = all("[data-map-stop], [data-map-rail]");
  const shortcuts = all("[data-job]");
  const meter = document.querySelector(".meter span");
  const clamp = (n, low = 0, high = 1) => Math.min(high, Math.max(low, n));
  const setText = (node, text) => {
    if (node.textContent !== text) node.textContent = text;
  };

  // Integrate signed arc length, including turns inside a single rail. The
  // surface rolls clockwise to the right, unwinds to the left and retraces
  // the same orientation when scrubbing backwards. Cache only the turns.
  let rotationDistance = 0;
  function rollingDistance(path, length) {
    const turns = [];
    let x = path.getPointAtLength(0).x;
    let direction = 0;
    const count = Math.ceil(length / 6);
    for (let i = 0; i < count; i++) {
      const start = (length * i) / count;
      const next = path.getPointAtLength((length * (i + 1)) / count).x;
      const sign = Math.sign(next - x) || direction;
      if (sign !== direction || !i) {
        direction = sign;
        turns.push({ start, direction, offset: rotationDistance });
      }
      rotationDistance += (direction * length) / count;
      x = next;
    }
    return (at) => {
      const turn = turns.findLast((t) => t.start <= at);
      return turn.offset + (at - turn.start) * turn.direction;
    };
  }

  // Each unit of the playhead is a chapter. All distances are SVG units.
  let distance = 0;
  let previous = 0;
  const legs = all(".guide path").map((path) => {
    const length = path.getTotalLength();
    const end = Number(path.dataset.end);
    const leg = {
      path,
      length,
      roll: rollingDistance(path, length),
      end,
      distance,
      start: previous,
      name: path.id.slice(5),
      trail: path.parentNode.querySelector(".trail"),
    };
    distance += length;
    previous = end;
    return leg;
  });
  const ends = Object.fromEntries(legs.map(({ name, end }) => [name, end]));
  const branch = branches[0].signal;
  const split = branch.getPointAtLength(0).x;
  const join = branch.getPointAtLength(branch.getTotalLength()).x;
  const radius = marble.r.baseVal.value;
  const duration = [1720, 1620, 1400, 2860, 2400, 1740, 1650];
  const reached = new Set();
  const state = {
    position: 0,
    target: 0,
    pausedTarget: null,
    open: false,
    mode: "idle",
    dwell: 0,
    last: 0,
    frame: 0,
    anchors: [],
    scroll: 0,
    origin: null,
    intentUntil: 0,
    fragment: "",
    gateTab: false,
    dockAt: 0,
    controlUntil: 0,
    elevation: 68,
  };
  const limit = () => (state.open ? ends.finale : ends.gate);
  const nextLeg = () => legs.find((leg) => leg.end > state.position);
  const steppingCheck = () =>
    reduced.matches && reached.has("fail") && state.position < ends.verified;
  const verifyLabels = {
    idle: "Verify idle.",
    fail: "Pass 1 failed. Follow the return loop.",
    retry: "Retrying the scripted check.",
    pass: "Pass 2 passed. The missing-tool fixture stays INCOMPLETE.",
    canceled: "Loop interrupted. The fixture stays INCOMPLETE.",
  };

  function updateReadout(scene) {
    const has = (id) => reached.has(id);
    const held = state.position === ends.gate && !state.open;
    const complete = state.position === ends.finale;
    const verify = has("pass")
      ? "pass"
      : has("retry")
        ? "retry"
        : has("fail")
          ? "fail"
          : has("canceled")
            ? "canceled"
            : "idle";
    const playing = state.mode === "playing";
    const hints = [
      reduced.matches
        ? "Step through the sample."
        : playing
          ? "Rolling to Plan."
          : "Scroll to roll the marble.",
      "One pass scopes four inputs.",
      "Check the changed field.",
      verify === "idle"
        ? "Approaching the first check."
        : verify === "pass"
          ? "Pass 2 passed. Exit open."
          : verifyLabels[verify],
      state.position === ends.verified && has("pass") && state.mode === "idle"
        ? "Pass 2 passed. Loop complete."
        : has("inspect") && has("compare")
          ? "Both branches visited."
          : has("inspect")
            ? "Inspect visited. Compare skipped."
            : has("compare")
              ? "Inspect the attempted write."
              : "Compare saved results.",
      state.open
        ? "Sample gate open."
        : held
          ? "Sample only. Migration stays blocked."
          : "Approaching the hold.",
      complete ? "End of sample. Migration blocked." : "Assembling the overview.",
    ];
    const label = scenes[scene].dataset.label;
    setText(byId("station-name"), "0" + (scene + 1) + " / " + label);
    setText(byId("factory-status"), hints[scene]);
    setText(byId("verify-status"), verifyLabels[verify]);
    setText(check, steppingCheck() ? "Next check step" : "Run the check loop");
    setText(
      byId("gate-status"),
      state.open
        ? "Sample hold lifted. A person still decides production."
        : "Hold. A person decides production.",
    );
    const missing = [];
    const visited = (key) => key === "launch" || has(key === "verify" ? "pass" : key);
    for (const item of overview) {
      const key = item.dataset.overview;
      const done = visited(key);
      const status = done
        ? "Reached"
        : state.open || state.position > ends[key === "verify" ? "pass" : key]
          ? "Unfinished"
          : "Pending";
      item.dataset.reached = String(done);
      item.dataset.state = status.toLowerCase();
      setText(item.querySelector("span"), status);
      if (!done) missing.push(key);
    }
    for (const stop of mapStops)
      stop.dataset.reached = String(visited(stop.dataset.mapStop || stop.dataset.mapRail));
    setText(
      byId("map-count"),
      overview.length - missing.length + " / " + overview.length + " reached",
    );
    const progress = !state.open
      ? held
        ? "Marble at the human gate. Lift the hold to finish the sample."
        : state.position
          ? "The sample still needs a human decision."
          : "Marble at launch. Human disposition still missing."
      : (complete ? "Marble reached the overview." : "Sample hold lifted.") +
        (missing.length ? " Unfinished: " + missing.join(", ") + "." : "") +
        " A person still decides production.";
    setText(byId("finale-progress"), progress);
    factory.dataset.verify = verify;
    factory.dataset.run = held ? "held" : complete ? "finished" : state.mode;
    factory.dataset.gate = state.open ? "lifted" : "held";
    byId("chapter-gate").dataset.open = String(state.open);
    const transferFocus = document.activeElement === (held ? run : lift);
    if (held && lift.hidden) state.gateTab = document.activeElement === document.body;
    lift.hidden = !held;
    run.hidden = held;
    setText(
      run,
      complete
        ? "Replay"
        : reduced.matches
          ? "Next step"
          : playing
            ? "Pause"
            : state.mode === "paused"
              ? "Continue"
              : "Run sample",
    );
    if (transferFocus) (held ? lift : run).focus({ preventScroll: true });
  }

  let readoutKey = "";
  function paint() {
    const p = state.position;
    const index = Math.min(Math.floor(p), scenes.length - 1);
    const local = p - index;
    const scene = scenes[index];
    const leg = legs.find((part) => part.end >= p);
    const amount = (p - leg.start) / (leg.end - leg.start);
    const length = leg.length * amount;
    const point = leg.path.getPointAtLength(length);
    const travel = leg.distance + length;
    state.elevation = point.y;
    carriage.setAttribute("transform", "translate(" + point.x + " " + point.y + ")");
    // The light stays fixed as the surface rolls and reverses direction.
    spin.setAttribute("transform", "rotate(" + (leg.roll(length) * 180) / (Math.PI * radius) + ")");
    marble.dataset.pathLength = travel.toFixed(2);
    marble.dataset.position = p.toFixed(5);
    meter.style.transform = "scaleX(" + p / ends.finale + ")";

    for (const part of legs) {
      const offset = 1 - clamp((p - part.start) / (part.end - part.start));
      if (part.trail.getAttribute("stroke-dashoffset") !== String(offset)) {
        part.trail.setAttribute("stroke-dashoffset", offset);
      }
    }
    // The branch ports sit on Plan's straight, right-to-left middle span.
    const flow = index === 1 ? clamp((split - point.x) / (split - join)) : Number(index > 1);
    if (index === 1) {
      branches.forEach(({ node, signal }) => {
        signal.setAttribute("stroke-dashoffset", 1 - flow);
        node.toggleAttribute("data-lit", flow >= 0.5);
      });
    }
    if (index === 2)
      lens.setAttribute("transform", "translate(260 150) rotate(" + local * 180 + ")");
    const key = [
      index,
      leg.name, // Also invalidates Pending/Unfinished when reversing over an unvisited stop.
      flow > 0,
      flow === 1,
      state.mode,
      state.open,
      reduced.matches,
      p === 0,
      p === ends.gate,
      p === ends.finale,
      ...reached,
    ].join();
    if (key === readoutKey) return;
    readoutKey = key;
    // A time-based fade always ends at one opaque scene, even if the
    // playhead stops, pauses or reverses a fraction from a shared port.
    for (const group of scenes) group.setAttribute("opacity", group === scene ? "1" : "0");
    factory.dataset.stage = marble.dataset.stage = scene.dataset.trackStage;
    for (const node of stations) {
      const name = node.dataset.station;
      node.toggleAttribute(
        "data-lit",
        reached.has(name) || (name === "split" && flow > 0) || (name === "join" && flow === 1),
      );
    }
    updateReadout(index);
  }

  function seek(position) {
    state.position = position;
    for (const name of reached) {
      // The gate arrival belongs to the lifted hold until replay or recheck.
      if (state.open && name === "gate") continue;
      if (ends[name] > position || (name === "canceled" && position <= 3)) reached.delete(name);
    }
    state.dwell = 0;
  }

  function queue() {
    if (!state.frame) state.frame = requestAnimationFrame(frame);
  }

  // Crossing an exit after following a fragment or rewinding into the
  // middle of the loop cannot stand in for the two preceding arrivals.
  function arrive(name) {
    if (name === "fail") reached.delete("canceled");
    if (
      (name === "retry" && !reached.has("fail")) ||
      (name === "pass" && !(reached.has("fail") && reached.has("retry")))
    ) {
      reached.add("canceled");
      return;
    }
    if (name === "verified" && !reached.has("pass")) return;
    reached.add(name);
    if (["fail", "retry", "pass"].includes(name) && !reduced.matches)
      state.dwell = state.mode === "playing" ? 500 : 90;
  }

  function frame(now) {
    state.frame = 0;
    const dt = state.last ? clamp(now - state.last, 0, 48) : 16;
    state.last = now;
    if (state.dwell > 0) {
      state.dwell -= dt;
      queue();
      return;
    }
    const delta = state.target - state.position;
    const playing = state.mode === "playing";
    // The scripted run gains speed in the troughs. Manual travel instead
    // converges on the document position with a frame-rate independent lag.
    const speed = Math.sqrt(1 + (state.elevation - 150) / 300);
    let move = playing
      ? (dt * speed) / duration[Math.floor(state.position)]
      : delta * (1 - Math.exp(-dt / 65));
    const leg = delta > 0 ? nextLeg() : legs.find((part) => part.end >= state.position);
    // The page can travel a long way during a station hold. Limit catch-up
    // by rail distance, so even the long return loop rolls out of the stop.
    if (!playing) {
      const step = (Math.min(dt * 2, radius * 2) * (leg.end - leg.start)) / leg.length;
      move = clamp(move, -step, step);
    }
    if (Math.abs(delta) < 0.0005 || reduced.matches) move = delta;
    if (delta < 0) {
      seek(Math.max(leg.start, state.position + move));
    } else if (delta > 0) {
      state.position = Math.min(state.target, leg.end, state.position + move);
      // A label changes only on a frame painted exactly at its station.
      if (state.position === leg.end) arrive(leg.name);
    }
    if (state.position !== state.target) queue();
    else {
      state.last = state.dwell = 0;
      if (playing) state.mode = "idle";
    }
    paint();
  }

  function stop(mode) {
    cancelAnimationFrame(state.frame);
    state.frame = state.dwell = state.last = 0;
    if (mode !== "paused") state.pausedTarget = null;
    else if (state.mode === "playing") state.pausedTarget = state.target;
    state.target = state.position;
    state.mode = mode;
    if (mode !== "scroll") state.origin = null;
    state.intentUntil = state.controlUntil = 0;
  }

  function play(to) {
    const now = performance.now();
    const settling =
      state.mode === "paused" && (now < state.controlUntil || state.scroll !== scrollY);
    stop("playing");
    // A scroll already in flight while paused can continue for several
    // frames after the control receives focus. A new gesture wins immediately.
    state.scroll = scrollY;
    if (settling) state.controlUntil = now + settleMs;
    state.target = reduced.matches ? nextLeg().end : to;
    paint();
    queue();
  }

  function resetSample() {
    stop("idle");
    reached.clear();
    state.open = false;
    seek(0);
    state.target = 0;
    for (const button of shortcuts) button.setAttribute("aria-pressed", "false");
    paint();
  }

  // The reading line sits in the free space below the pinned stage on phones.
  // Measure only on reflow, never per frame. Normal scroll always owns the page.
  function dock() {
    consolePanel.toggleAttribute("data-docked", stacked.matches && scrollY >= state.dockAt);
  }

  // Focus and layout can move the viewport before their scroll event arrives.
  // Keep the playhead and any pending check, and rebase the next gesture.
  function syncScroll() {
    state.scroll = scrollY;
    state.origin = null;
    state.intentUntil = 0;
    dock();
  }

  function measure(event) {
    state.dockAt =
      byId("chapter-launch").getBoundingClientRect().bottom +
      scrollY +
      parseFloat(getComputedStyle(consolePanel).marginTop);
    dock();
    const inset = stacked.matches ? consolePanel.offsetHeight : 0;
    factory.style.setProperty("--factory-inset", inset + "px");
    const height = window.visualViewport?.height || innerHeight;
    const line = inset + (height - inset) * (stacked.matches ? 0.58 : 0.46);
    const anchors = chapters.map((chapter, i) => {
      if (!i) return 0;
      const start = chapter.getBoundingClientRect().top + scrollY - line;
      // On a tall screen the next band may already be above the reading
      // line while the last job (especially Inspect) is still fully visible.
      // Keep that diagram until its heading clears the top of the reading area.
      const previous = lastHeadings[i - 1];
      return previous
        ? Math.max(start, previous.getBoundingClientRect().bottom + scrollY - inset)
        : start;
    });
    anchors[1] = Math.max(180, anchors[1]);
    anchors.push(Math.max(anchors.at(-1) + 1, document.documentElement.scrollHeight - height));
    // At fractional scale Chrome can re-anchor a fragment on load without
    // changing any chapter height. The queued scroll still belongs to layout.
    const restored = event?.type === "pageshow" || event?.type === "loadingdone";
    if (
      performance.now() >= state.intentUntil &&
      ((restored && state.scroll !== scrollY) || anchors.some((y, i) => y !== state.anchors[i]))
    )
      syncScroll();
    state.anchors = anchors;
  }

  function skipTo(position) {
    if (reached.has("fail") && !reached.has("pass") && position >= ends.pass) {
      reached.delete("fail");
      reached.delete("retry");
      reached.add("canceled");
    }
    seek(position);
    state.target = position;
    // The closed gate is a hard stop, even on a direct link to the finale.
    if (position === ends.gate && !state.open) arrive("gate");
  }

  // Native fragments and job shortcuts are previews. Keep their heading
  // and rail together without playing or crediting the skipped stations.
  function preview(panel) {
    const chapter = panel?.closest(".chapter");
    if (!chapter) return;
    const index = scenes.findIndex((scene) => "chapter-" + scene.dataset.trackStage === chapter.id);
    stop("idle");
    skipTo(Math.min(index, limit()));
    paint();
  }

  function followFragment() {
    if (location.hash === state.fragment) return false;
    const panel = document.querySelector(":target");
    if (location.hash && !panel) return false;
    state.fragment = location.hash;
    preview(panel);
    syncScroll();
    return true;
  }

  function positionAt(y) {
    const anchors = state.anchors;
    const i = clamp(
      anchors.findLastIndex((anchor) => anchor <= y),
      0,
      scenes.length - 1,
    );
    return i + clamp((y - anchors[i]) / (anchors[i + 1] - anchors[i]));
  }

  function scrollTarget(from, current, intended) {
    const start = positionAt(from);
    const at = positionAt(scrollY);
    const sameChapter = Math.floor(start) === Math.floor(at);
    if (reduced.matches) {
      // Within a chapter keep the explicit step. A focus jump may have
      // put the viewport several chapters ahead of or behind that step.
      if (sameChapter && at > 0) return current;
      const chapter = Math.min(Math.floor(at), scenes.length - 1);
      return at < start ? Math.min(current, chapter) : Math.max(current, chapter);
    }
    // A direct seek during Run selects the requested document position.
    if (state.mode === "playing" && !intended) return at;
    // A heading can be near the end of the chapter it previews. Start at
    // the displayed position, then taper the offset over enough travel to
    // keep the mapping increasing in both directions and meet both ends.
    // Native scrollbar movement has no preceding key or wheel event. A
    // move smaller than the offset can even cross a chapter in the page
    // while the marble is still on the other side of that boundary.
    const relative = intended || sameChapter || Math.abs(at - start) < Math.abs(current - start);
    if (relative && !state.origin && current !== Math.min(limit(), start))
      state.origin = { start, offset: current - start };
    if (!state.origin) return at;
    const { start: origin, offset } = state.origin;
    const span = Math.min(1 + Math.abs(offset), at < origin ? origin : ends.finale - origin);
    // At the bottom the remaining span is zero. Returning to the exact
    // point where focus landed must restore the full preview offset.
    const blend = span ? clamp(Math.abs(at - origin) / span) : 0;
    if (blend === 1) state.origin = null;
    return at + offset * (1 - blend);
  }

  function followScroll() {
    dock();
    if (followFragment() || state.scroll === scrollY) return;
    const from = state.scroll;
    state.scroll = scrollY;
    // Focus, find-in-page and scrollIntoView can move the viewport without
    // a request to scrub. A paused destination has no expiration time.
    const now = performance.now();
    const intended = now < state.intentUntil;
    if (!intended && (state.mode === "paused" || now < state.controlUntil)) {
      state.controlUntil = now + settleMs;
      return;
    }
    state.intentUntil = state.controlUntil = 0;
    const current = state.mode === "scroll" ? state.target : state.position;
    const target = Math.min(limit(), scrollTarget(from, current, intended));
    if (target === state.target && state.mode !== "playing") return;
    const jumped = Math.abs(target - current) > 1;
    if (state.mode !== "scroll" || jumped) stop("scroll");
    // A deep link, scrollbar jump or a shortcut skips unvisited chapters.
    // Never award a check or an overview tick just because it is above the fold.
    if (jumped || reduced.matches) skipTo(target);
    if (target < state.position) state.dwell = 0;
    state.target = target;
    queue();
  }

  run.addEventListener("click", () => {
    if (state.mode === "playing") {
      stop("paused");
      paint();
      return;
    }
    if (state.position === ends.finale || (!reduced.matches && state.mode !== "paused"))
      resetSample();
    play(state.pausedTarget ?? limit());
  });
  check.addEventListener("click", () => {
    if (!steppingCheck()) {
      stop("idle");
      state.open = false;
      seek(3);
    }
    play(ends.verified);
    run.focus({ preventScroll: true });
  });
  lift.addEventListener("click", () => {
    if (state.position !== ends.gate || state.open) return;
    state.open = true;
    play(ends.finale);
    // Replacing the focused sticky gate button can scroll the document on
    // mobile. Ignore that short settling scroll, not a new user gesture.
    state.controlUntil = performance.now() + settleMs;
    if (!reduced.matches) state.dwell = 280;
  });
  replay.addEventListener("click", () => {
    resetSample();
    window.scrollTo({ top: 0, behavior: "instant" });
    state.scroll = scrollY;
    run.focus({ preventScroll: true });
    play(limit());
  });
  for (const button of shortcuts) {
    button.addEventListener("click", () => {
      for (const other of shortcuts) other.setAttribute("aria-pressed", String(button === other));
      const panel = byId("job-" + button.dataset.job);
      preview(panel);
      panel.scrollIntoView({ block: "start", behavior: "instant" });
      syncScroll();
      panel.querySelector("h3").focus({ preventScroll: true });
    });
  }
  copy.addEventListener("click", async () => {
    const text = byId("request-text").textContent;
    let copied = false;
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
    } catch {
      const range = document.createRange();
      range.selectNodeContents(byId("request-text"));
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      copied = document.execCommand("copy");
    }
    setText(copy, copied ? "Copied" : "Select and copy below");
  });

  for (const node of [run, copy, check, replay, document.querySelector(".job-switch")])
    node.hidden = false;
  paint();
  measure();
  followFragment();
  // A real gesture may immediately take over explicit playback, including
  // during the brief focus/scroll-anchoring settling interval.
  const scrollIntent = (dy = 0) => {
    const now = performance.now();
    // At a document edge a wheel tick or key can arrive without any scroll.
    // Do not mistake a later scrollIntoView for the result of that input.
    const blocked =
      (dy < 0 && state.scroll <= 0) ||
      (dy > 0 && state.scroll + innerHeight >= document.documentElement.scrollHeight - 1);
    state.intentUntil = blocked ? 0 : now + 180;
  };
  addEventListener("focusin", () => {
    state.gateTab = false;
    state.intentUntil = 0;
    if (state.scroll !== scrollY) syncScroll();
  });
  addEventListener(
    "wheel",
    (event) => {
      if (event.deltaY && !event.ctrlKey) scrollIntent(event.deltaY);
    },
    { passive: true },
  );
  let touchY;
  addEventListener(
    "touchstart",
    (event) => {
      touchY = event.touches[0]?.clientY;
    },
    { passive: true },
  );
  addEventListener(
    "touchmove",
    (event) => {
      const next = event.touches[0]?.clientY;
      if (event.touches.length === 1 && touchY !== next) scrollIntent(touchY - next);
      touchY = next;
    },
    { passive: true },
  );
  addEventListener("keydown", (event) => {
    if (event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey) return;
    if (event.key === "Tab" && !event.shiftKey && state.gateTab && !lift.hidden) {
      // Start native forward navigation at the pinned controls just once.
      // Do not move focus on scroll, intercept Tab or change the tab order.
      consolePanel.tabIndex = -1;
      consolePanel.focus({ preventScroll: true });
      consolePanel.removeAttribute("tabindex");
    }
    if (event.key === " " && event.target.closest("button, summary")) return;
    if (event.key === " ") scrollIntent(event.shiftKey ? -1 : 1);
    if (["ArrowDown", "PageDown", "End"].includes(event.key)) scrollIntent(1);
    if (["ArrowUp", "PageUp", "Home"].includes(event.key)) scrollIntent(-1);
  });
  addEventListener("pointerdown", (event) => {
    if (event.clientX >= document.documentElement.clientWidth || event.button === 1) scrollIntent();
  });
  addEventListener("hashchange", followFragment);
  addEventListener("scroll", followScroll, { passive: true });
  const observer = new ResizeObserver(measure);
  observer.observe(factory);
  observer.observe(consolePanel);
  // Chrome can re-anchor a cold fragment before either observer reports
  // the final font metrics. Sample the restored viewport on pageshow too.
  addEventListener("pageshow", measure);
  document.fonts.addEventListener("loadingdone", measure);
  window.addEventListener("resize", measure);
  window.visualViewport?.addEventListener("resize", measure);
  reduced.addEventListener("change", () => {
    if (state.mode === "playing") stop("paused");
    paint();
  });
})();
