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
  const gateBar = byId("gate-bar");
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
    // :target may not be resolved yet when the deferred script starts.
    sawRequest: !location.hash,
    mode: "idle",
    dwell: 0,
    last: 0,
    frame: 0,
    anchors: [],
    scroll: 0,
    origin: null,
    intentUntil: 0,
    fragment: "",
    fragmentIntent: null,
    previewSettle: null,
    lastGesture: -Infinity,
    dockAt: 0,
    controlUntil: 0,
    elevation: 68,
  };
  const nextLeg = () => legs.find((leg) => leg.end > state.position);
  const steppingCheck = () =>
    reduced.matches && reached.has("fail") && state.position < ends.verified;
  const verifyLabels = {
    idle: "Verify idle.",
    fail: "First attempt failed.",
    retry: "Retrying the check.",
    pass: "Retry passed. The missing tool still leaves the separate check INCOMPLETE.",
    canceled: "Retry interrupted. The separate check stays INCOMPLETE.",
  };

  function updateReadout(scene) {
    const has = (id) => reached.has(id);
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
        ? "Step through the track."
        : playing
          ? "Rolling to Plan."
          : "Scroll to roll the marble.",
      "Four inputs, one plan.",
      "Check the field change.",
      verify === "idle"
        ? "First check ahead."
        : verify === "pass"
          ? "Retry passed."
          : verify === "canceled"
            ? "Retry interrupted."
            : verifyLabels[verify],
      state.position === ends.verified && has("pass") && state.mode === "idle"
        ? "Retry passed."
        : has("inspect") && has("compare")
          ? "Both branches visited."
          : has("inspect")
            ? "Inspect only."
            : has("compare")
              ? "Inspect the write."
              : "Compare saved results.",
      "Review the handoff.",
      complete ? "End of walkthrough." : "The whole track.",
    ];
    const label = scenes[scene].dataset.label;
    setText(byId("station-name"), "0" + (scene + 1) + " / " + label);
    setText(byId("factory-status"), hints[scene]);
    setText(byId("verify-status"), verifyLabels[verify]);
    setText(check, steppingCheck() ? "Next check step" : "Run the check loop");
    let count = 0;
    const visited = (key) =>
      key === "launch" ? state.sawRequest : has(key === "verify" ? "pass" : key);
    for (const item of overview) {
      const key = item.dataset.overview;
      const done = visited(key);
      const status = done
        ? "Viewed"
        : state.position > ends[key === "verify" ? "pass" : key]
          ? "Skipped"
          : "Pending";
      item.dataset.reached = String(done);
      item.dataset.state = status.toLowerCase();
      setText(item.querySelector("span"), status);
      if (done) count++;
    }
    for (const stop of mapStops)
      stop.dataset.reached = String(visited(stop.dataset.mapStop || stop.dataset.mapRail));
    setText(byId("map-count"), count + " / " + overview.length + " viewed");
    factory.dataset.verify = verify;
    factory.dataset.run = complete ? "finished" : state.mode;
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
              : "Run walkthrough",
    );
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
    // Swing clear before the marble crosses the barrier. Its angle belongs
    // to the drawing, so reverse travel retraces it without any saved decision.
    const lift = clamp(1 - (ends.gate - p) / 0.35);
    const gate = lift === 0 ? "closed" : lift === 1 ? "open" : "partial";
    if (gate === "partial" || gate !== factory.dataset.gate) {
      const angle = -90 * lift * lift * (3 - 2 * lift);
      gateBar.setAttribute("transform", "rotate(" + angle + " 260 90)");
      factory.dataset.gate = gate;
    }
    const key = [
      index,
      leg.name, // Refresh Pending/Skipped when reversing over an unvisited stop.
      flow > 0,
      flow === 1,
      state.mode,
      state.sawRequest,
      reduced.matches,
      p === 0,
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
    if (position === 0) state.sawRequest = true;
    for (const name of reached) {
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
      state.dwell = state.mode === "playing" ? 500 : state.target < ends.verified ? 90 : 0;
  }

  function frame(now) {
    state.frame = 0;
    // A scroll listener can change the fragment before hashchange runs.
    // Do not paint the old destination into the newly opened preview.
    if (state.mode === "scroll" && location.hash !== state.fragment) {
      followFragment();
      if (state.mode === "idle") return;
    }
    const dt = state.last ? clamp(now - state.last, 0, 48) : 16;
    state.last = now;
    if (state.dwell > 0) {
      state.dwell -= dt;
      queue();
      return;
    }
    const delta = state.target - state.position;
    const playing = state.mode === "playing";
    // Playback gains speed in the troughs. Manual travel instead
    // converges on the document position with a frame-rate independent lag.
    const speed = Math.sqrt(1 + (state.elevation - 150) / 300);
    let move = playing
      ? (dt * speed) / duration[Math.floor(state.position)]
      : delta * (1 - Math.exp(-dt / 45));
    const leg = delta > 0 ? nextLeg() : legs.find((part) => part.end >= state.position);
    if (!playing) {
      // Catch up on long rails after a fling, staying below half a rotation
      // per frame so the marble never appears to roll the wrong way. Keep
      // the check loop at one diameter and the barrier slow enough to read.
      const scale = (leg.end - leg.start) / leg.length;
      const inLoop = leg.start >= ends.review && leg.end <= ends.verified;
      const boost =
        inLoop || leg.name === "gate" ? 1 : clamp(Math.abs(delta) / (10 * radius * scale), 1, 1.5);
      const rate = leg.name === "gate" ? 0.9 : 2.5;
      const step = Math.min(dt * rate, radius * 2) * boost * scale;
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
    state.previewSettle = null;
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
    // The visual viewport locates the reading line, but the layout viewport
    // sets the scroll limit. They can differ while mobile browser bars move.
    const root = document.documentElement;
    const bottom = root.scrollHeight - root.clientHeight;
    const minSpan = Math.min(80, bottom / scenes.length);
    // Finish when the last meaningful content is readable, not after
    // scrolling through the passive footer. Physical document bottom
    // remains an upper bound even when mobile browser bars are moving.
    const visibleBottom = height + (window.visualViewport?.offsetTop || 0);
    const storyEnd = byId("finale-progress").getBoundingClientRect().bottom + scrollY - visibleBottom;
    const finish = Math.min(bottom, Math.max(minSpan * scenes.length, storyEnd));
    anchors.push(finish);
    // On tall screens several chapters can fit together. Leave each
    // scene a scroll span even when the outcome is visible early.
    for (let i = anchors.length - 2; i > 0; i--)
      anchors[i] = Math.min(anchors[i], anchors[i + 1] - minSpan);
    // Keep a native scroll out of each preview on tall screens. Without
    // this margin a Resume shortcut can already be at the document end.
    for (const [panel, span] of [
      [byId("job-resume"), 2],
      [chapters.at(-1), 1],
    ]) {
      const margin = panel.getBoundingClientRect().top + scrollY + span * minSpan - finish;
      panel.style.scrollMarginTop = margin > inset + 12 ? margin + "px" : "";
    }
    // At fractional scale Chrome can re-anchor a fragment on load without
    // changing any chapter height. The queued scroll still belongs to layout.
    const restored = event?.type === "pageshow" || event?.type === "loadingdone";
    const changed = anchors.some((y, i) => y !== state.anchors[i]);
    state.anchors = anchors;
    const atBottom = scrollY > 0 && scrollY >= bottom - 1;
    const atStoryEnd = scrollY > 0 && scrollY >= finish - 1;
    // A taller visual viewport can reveal the last outcome without changing
    // scrollY. Only finish a scroll-driven walkthrough on reflow.
    if (atStoryEnd && changed && state.mode === "scroll") {
      syncScroll();
      scrubTo(ends.finale, state.target);
    } else if (
      state.scroll !== scrollY &&
      (atBottom ||
        (atStoryEnd && performance.now() < state.intentUntil) ||
        (!state.scroll && !state.position && !location.hash))
    ) {
      // The first or last scroll of a fling may share a frame with resize.
      followScroll();
    } else if (
      performance.now() >= state.intentUntil &&
      ((restored && state.scroll !== scrollY) || changed)
    )
      syncScroll();
  }

  function skipTo(position) {
    if (reached.has("fail") && !reached.has("pass") && position >= ends.pass) {
      reached.delete("fail");
      reached.delete("retry");
      reached.add("canceled");
    }
    seek(position);
    state.target = position;
  }

  // Native fragments and job shortcuts are previews. Keep their heading
  // and rail together without playing or crediting the skipped stations.
  function preview(panel) {
    const chapter = panel?.closest(".chapter");
    let index = chapters.indexOf(chapter);
    // Back can restore a URL without a fragment at any document position.
    if (!panel) index = positionAt(scrollY);
    else if (panel.closest("footer")) index = ends.finale;
    else if (panel.id === "main") index = 0;
    if (index < 0) return false;
    stop("idle");
    skipTo(index);
    paint();
    return true;
  }

  function previewPosition(panel) {
    const root = document.documentElement;
    const bottom = root.scrollHeight - root.clientHeight;
    const margin = parseFloat(getComputedStyle(panel).scrollMarginTop) || 0;
    return clamp(panel.getBoundingClientRect().top + scrollY - margin, 0, bottom);
  }

  function settlePreview(panel, align = false) {
    const now = performance.now();
    // Native key and wheel animations may outlive a navigation command.
    // Only an observed new fragment navigation can repair an unaligned
    // preview. History traversal may restore a reader's arbitrary offset.
    if (!panel || now - state.lastGesture > 2 * settleMs) return;
    const y = previewPosition(panel);
    if (Math.abs(y - scrollY) > 1) {
      if (!align) return;
      window.scrollTo({ top: y, left: scrollX, behavior: "instant" });
      syncScroll();
    }
    state.previewSettle = { panel, until: now + settleMs, deadline: now + 3 * settleMs };
  }

  function followFragment() {
    if (location.hash === state.fragment) return false;
    const panel = document.querySelector(":target");
    if (location.hash && !panel) return false;
    const intent =
      state.fragmentIntent?.hash === location.hash ? state.fragmentIntent.kind : null;
    state.fragmentIntent = null;
    state.fragment = location.hash;
    const selected = preview(panel);
    syncScroll();
    if (selected && intent !== "traverse") settlePreview(panel, intent === "new");
    return true;
  }

  function positionAt(y) {
    const anchors = state.anchors;
    if (y <= 0) return 0;
    if (y >= anchors.at(-1) - 1) return ends.finale;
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
    if (at === 0 || (at === ends.finale && scrollY > from)) {
      state.origin = null;
      return at;
    }
    const sameChapter = Math.floor(start) === Math.floor(at);
    if (reduced.matches) {
      // Within a chapter keep the explicit step. A focus jump may have
      // put the viewport several chapters ahead of or behind that step.
      if (sameChapter && at > 0) return current;
      const chapter = Math.min(Math.floor(at), scenes.length - 1);
      return at < start ? Math.min(current, chapter) : Math.max(current, chapter);
    }
    // Both positions can map to the semantic end while the reader is still
    // in the passive footer. A reverse gesture from a focus/fragment
    // preview should rewind the displayed preview immediately, but a
    // completed walkthrough stays complete until crossing the story end.
    if (start === ends.finale && at === ends.finale && scrollY < from && current < ends.finale) {
      const span = Math.max(1, state.anchors.at(-1) - state.anchors.at(-2));
      state.origin = null;
      return clamp(current + (scrollY - from) / span, 0, ends.finale);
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
    if (relative && !state.origin && current !== start)
      state.origin = { start, offset: current - start };
    if (!state.origin) return at;
    const { start: origin, offset } = state.origin;
    const span = Math.min(1 + Math.abs(offset), at < origin ? origin : ends.finale - origin);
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
    if (state.previewSettle) {
      const { panel, until, deadline } = state.previewSettle;
      if (intended || now >= until) state.previewSettle = null;
      else {
        // A late event from the previous native animation must not move
        // the new preview or consume its remaining scroll room. Reanchor
        // before painting another scroll-driven transition. Extend only
        // for actual late events, with a fixed maximum settling interval.
        const y = previewPosition(panel);
        if (Math.abs(y - scrollY) > 1)
          window.scrollTo({ top: y, left: scrollX, behavior: "instant" });
        state.previewSettle.until = Math.min(deadline, now + settleMs);
        syncScroll();
        return;
      }
    }
    if (!intended && (state.mode === "paused" || now < state.controlUntil)) {
      state.controlUntil = now + settleMs;
      return;
    }
    state.intentUntil = state.controlUntil = 0;
    // Run finishes in place. Resume from the page before this gesture so
    // the finale cannot pin the whole scroll range to the last rail.
    if (state.mode === "idle" && reached.has("finale") && !reduced.matches)
      skipTo(positionAt(from));
    // Reverse from the visible marble, even while it is catching up to a
    // fling. Otherwise it can keep moving forward against the new gesture.
    const reversing = intended && (scrollY - from) * (state.target - state.position) < 0;
    if (reversing) state.origin = null;
    const current = state.mode === "scroll" && !reversing ? state.target : state.position;
    scrubTo(scrollTarget(from, current, intended), current);
  }

  function scrubTo(target, current) {
    // A blended offset can round a fraction beyond the last rail.
    target = clamp(target, 0, ends.finale);
    if (target === state.target && state.mode !== "playing") return;
    const jumped = Math.abs(target - current) > 1;
    if (state.mode !== "scroll" || jumped) stop("scroll");
    // A deep link, scrollbar jump or a shortcut skips unvisited chapters.
    // Never award a check or an overview tick just because it is above the fold.
    if (jumped || reduced.matches) skipTo(target);
    if (target < state.position || target >= ends.verified) state.dwell = 0;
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
    play(state.pausedTarget ?? ends.finale);
  });
  check.addEventListener("click", () => {
    if (!steppingCheck()) {
      stop("idle");
      seek(3);
    }
    play(ends.verified);
    run.focus({ preventScroll: true });
  });
  replay.addEventListener("click", () => {
    resetSample();
    window.scrollTo({ top: 0, behavior: "instant" });
    state.scroll = scrollY;
    run.focus({ preventScroll: true });
    play(ends.finale);
  });
  for (const button of shortcuts) {
    button.addEventListener("click", () => {
      for (const other of shortcuts) other.setAttribute("aria-pressed", String(button === other));
      const panel = byId("job-" + button.dataset.job);
      preview(panel);
      panel.scrollIntoView({ block: "start", behavior: "instant" });
      syncScroll();
      panel.querySelector("h3").focus({ preventScroll: true });
      settlePreview(panel);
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
  const scrollIntent = (dy = 0, trusted = false) => {
    const now = performance.now();
    if (trusted) {
      // Yield before any correction when a fresh gesture starts.
      state.lastGesture = now;
      if (state.fragmentIntent?.kind !== "traverse") state.fragmentIntent = null;
      state.previewSettle = null;
    }
    // An untouched preview or focus jump can already be at the end of
    // the document. A genuine forward gesture must work there even if
    // the browser cannot emit another scroll event. Do not finish merely
    // because focus moved, or interrupt an explicitly paused/playing run.
    if (
      trusted &&
      dy > 0 &&
      scrollY > 0 &&
      scrollY >= state.anchors.at(-1) - 1 &&
      state.mode !== "paused" &&
      state.mode !== "playing" &&
      now >= state.controlUntil
    ) {
      state.origin = null;
      scrubTo(ends.finale, state.position);
    }
    // At a document edge a wheel tick or key can arrive without any scroll.
    // Do not mistake a later scrollIntoView for the result of that input.
    const blocked =
      (dy < 0 && state.scroll <= 0) ||
      (dy > 0 && state.scroll + innerHeight >= document.documentElement.scrollHeight - 1);
    state.intentUntil = blocked ? 0 : now + 180;
  };
  addEventListener("focusin", () => {
    state.previewSettle = null;
    state.intentUntil = 0;
    if (state.scroll !== scrollY) {
      // A synchronous focus jump may be followed by a late scroll tail.
      // Preserve that evidence before rebasing a paused destination.
      if (state.mode === "paused") state.controlUntil = performance.now() + settleMs;
      syncScroll();
    }
  });
  addEventListener(
    "wheel",
    (event) => {
      if (event.deltaY && !event.ctrlKey) scrollIntent(event.deltaY, event.isTrusted);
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
      if (event.touches.length === 1 && touchY !== next) scrollIntent(touchY - next, event.isTrusted);
      touchY = next;
    },
    { passive: true },
  );
  addEventListener("keydown", (event) => {
    if (event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey) return;
    if (
      event.key === "Tab" &&
      !event.shiftKey &&
      document.activeElement === document.body &&
      state.mode === "scroll" &&
      state.position >= ends.joined
    ) {
      // Start native forward navigation at the pinned control after PageDown.
      // Do not move focus on scroll, intercept Tab or change the tab order.
      consolePanel.tabIndex = -1;
      consolePanel.focus({ preventScroll: true });
      consolePanel.removeAttribute("tabindex");
    }
    if (event.key === " " && event.target.closest("button, summary")) return;
    if (event.key === " ") scrollIntent(event.shiftKey ? -1 : 1, event.isTrusted);
    if (["ArrowDown", "PageDown", "End"].includes(event.key)) scrollIntent(1, event.isTrusted);
    if (["ArrowUp", "PageUp", "Home"].includes(event.key)) scrollIntent(-1, event.isTrusted);
  });
  addEventListener("pointerdown", (event) => {
    if (event.isTrusted) {
      if (state.fragmentIntent?.kind !== "traverse") state.fragmentIntent = null;
      state.previewSettle = null;
    }
    if (event.clientX >= document.documentElement.clientWidth || event.button === 1)
      scrollIntent(0, event.isTrusted);
  });
  // Observe, never intercept. A new same-document fragment can be
  // requested while the old native scroll is still moving. Unlike a
  // traversal, its anchor should win. Without Navigation API evidence,
  // keep the conservative already-aligned preview behavior.
  window.navigation?.addEventListener("navigate", (event) => {
    state.fragmentIntent = null;
    state.previewSettle = null;
    if (!event.hashChange) return;
    const hash = new URL(event.destination.url).hash;
    if (event.navigationType === "traverse") {
      // Do not rearm on a history restoration, aligned or otherwise.
      state.fragmentIntent = { hash, kind: "traverse" };
    } else if (
      ["push", "replace"].includes(event.navigationType) &&
      performance.now() - state.lastGesture <= 2 * settleMs
    )
      state.fragmentIntent = { hash, kind: "new" };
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
