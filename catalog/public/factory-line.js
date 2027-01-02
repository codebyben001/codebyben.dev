// Story artwork is evaluated directly from native document scroll.
// No auto-playing work, independent motion clock, or scroll ownership.
(() => {
  const section = document.getElementById("factory-line");
  if (!section) return;
  const board = section.querySelector("[data-factory-board]");
  const field = section.querySelector("[data-story-field]");
  const nextField = section.querySelector("[data-story-next-field]");
  const outgoingClip = section.querySelector("[data-story-out]");
  const incomingClip = section.querySelector("[data-story-in]");
  const art = section.querySelector("[data-factory-art]");
  const chapters = [...section.querySelectorAll("[data-factory-stage]")];
  const parts = new Map(
    [...section.querySelectorAll("[data-story-part]")].map((element) => [element.dataset.storyPart, element]),
  );
  const receipt = section.querySelector('[data-story-receipt="second"]');
  const pointer = section.querySelector("[data-story-pointer]");
  if (!board || !field || !nextField || !outgoingClip || !incomingClip || !art || !receipt || !pointer || chapters.length !== 7 || parts.size !== 7) return;

  const media = window.matchMedia("(prefers-reduced-motion: reduce)");
  const narrow = window.matchMedia("(max-width: 46rem)");
  const short = window.matchMedia("(max-height: 450px)");
  const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
  const unit = (n) => clamp(n, 0, 1);
  const number = (n) => Number(n.toFixed(5));
  const mix = (a, b, t) => a + (b - a) * t;
  const smooth = (t) => t * t * (3 - 2 * t);
  const rgb = (hex) => hex.match(/../g).map((pair) => Number.parseInt(pair, 16));
  const colors = ["2044ec", "ff704b", "7c49f2", "103bdf", "f9a43c", "d9fa42", "7750f1"].map(rgb);
  // x, y, scale and opacity for meaningful artifacts. The code survives
  // a review and physically joins the note before they become the handoff.
  const keyframes = [
    { prompt: [0, 0, 1, 1], plan: [0, 85, .83, 0] },
    { prompt: [-45, -90, .75, 0], plan: [0, 0, 1, 1], editor: [0, 90, .75, 0] },
    { plan: [-45, -115, .75, 0], editor: [0, 0, 1, 1], review: [25, 102, .9, 0] },
    { editor: [0, -98, .84, 1], review: [0, 0, 1, 1], report: [0, 70, .8, 0] },
    { editor: [55, -65, .60, 0], review: [-30, -85, .65, 0], report: [0, 0, 1, 1], receipts: [0, 100, .78, 0] },
    { report: [-50, -70, .72, 0], receipts: [0, 0, 1, 1], finished: [0, 65, .82, 0] },
    { receipts: [15, -75, .64, 0], finished: [0, 0, 1, 1] },
  ];
  const hidden = [0, 0, .8, 0];
  let queued = false;
  let anchor = -1;
  let lastMode = "";
  const initialHash = location.hash;
  const initialChapter = chapters.find((item) => `#${item.id}` === initialHash);
  // Preserve native Back/Forward scroll restoration, including BFCache.
  const navigationType = performance.getEntriesByType("navigation")[0]?.type;
  let initial = Boolean(initialChapter) && navigationType !== "back_forward";
  let alignmentStarted = false;

  function paint(index, fraction) {
    const next = Math.min(index + 1, chapters.length - 1);
    const t = smooth(fraction);
    // A crisp color reveal moves upward with the reader. Artwork is
    // clipped on the same boundary, so two translucent scenes never overlap.
    // The persistent editor ignores the reveal while it physically moves
    // out of the way of the review note.
    const reveal = smooth(unit((fraction - .13) / .74));
    const cut = number(560 * (1 - reveal));
    const oldColor = `rgb(${colors[index].join(", ")})`;
    const newColor = `rgb(${colors[next].join(", ")})`;
    field.setAttribute("fill", oldColor);
    nextField.setAttribute("fill", newColor);
    nextField.setAttribute("y", String(cut));
    nextField.setAttribute("height", String(number(560 - cut)));
    outgoingClip.setAttribute("height", String(cut));
    incomingClip.setAttribute("y", String(cut));
    incomingClip.setAttribute("height", String(number(560 - cut)));
    const bounds = art.getBoundingClientRect();
    const scale = Math.min(bounds.width / 680, bounds.height / 560);
    const seam = number((bounds.height - 560 * scale) / 2 + cut * scale);
    board.style.background = reveal === 0 ? oldColor : reveal === 1 ? newColor
      : `linear-gradient(to bottom, ${oldColor} ${seam}px, ${newColor} ${seam}px)`;
    for (const [name, element] of parts) {
      const start = keyframes[index][name] ?? hidden;
      const end = keyframes[next][name] ?? start;
      const [x, y, size] = start.slice(0, 3).map((value, i) => mix(value, end[i], t));
      const persist = start[3] && end[3];
      const leaves = start[3] && !end[3];
      const arrives = !start[3] && end[3];
      element.setAttribute("opacity", persist || (leaves && reveal < 1) || (arrives && reveal > 0) ? "1" : "0");
      if (leaves || arrives) element.setAttribute("clip-path", leaves ? "url(#story-out)" : "url(#story-in)");
      else element.removeAttribute("clip-path");
      element.querySelector("[data-story-motion]").setAttribute("transform", `translate(${number(340 + x)} ${number(280 + y)}) scale(${number(size)}) translate(-340 -280)`);
    }
    const progress = index + fraction;
    const duplicate = smooth(unit((progress - 4.35) / .65));
    receipt.setAttribute("transform", `translate(${number(mix(54, 390, duplicate))} 99)`);
    const approach = smooth(unit((progress - 5.4) / .6));
    pointer.setAttribute("transform", `translate(${number(mix(356, 290, approach))} ${number(mix(451, 407, approach))})`);
    section.dataset.activeStage = chapters[index].dataset.factoryStage;
    section.dataset.progress = String(number(unit(progress / (chapters.length - 1))));
  }

  function staticPose(reduced) {
    section.dataset.motion = reduced ? "reduced" : "static";
    section.style.removeProperty("--line-anchor");
    anchor = -1;
    paint(0, 0);
  }

  function measureAnchor() {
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
    }
    measureAnchor();
    const scroll = window.scrollY || document.documentElement.scrollTop || 0;
    const stops = chapters.map((chapter) => chapter.getBoundingClientRect().top + scroll - anchor);
    let index = 0;
    while (index < stops.length - 1 && scroll >= stops[index + 1] - 1) index++;
    let fraction = 0;
    if (index < stops.length - 1 && scroll > stops[index] + 1) {
      // Keep the current illustration while a long chapter (such as the
      // open research notes) fills the reading area below the sticky board.
      const end = stops[index + 1];
      const travel = Math.max(1, Math.min(end - stops[index], window.innerHeight - anchor));
      fraction = unit(1 - (end - scroll) / travel);
    }
    paint(index, fraction);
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

// Keep commands selectable even when clipboard access is unavailable.
// An older clipboard promise must not replace the reader’s latest feedback or selection.
let latestCopy = 0;
for (const option of document.querySelectorAll("#install .install-option, [data-copy]")) {
  const command = option.querySelector(".install-command code, pre code, blockquote");
  const button = option.querySelector("button");
  const status = option.querySelector('[role="status"]');
  const noun = option.dataset.copy ?? "Command";
  if (option.dataset.versionedInstall) {
    command.textContent = `npx skills add ${location.origin}${option.dataset.versionedInstall}`;
    option.querySelector(".install-command").hidden = false;
  }
  button.addEventListener("click", async () => {
    const attempt = ++latestCopy;
    for (const message of document.querySelectorAll('#install [role="status"], [data-copy] [role="status"]')) {
      message.textContent = "";
    }
    try {
      await navigator.clipboard.writeText(command.textContent);
      if (attempt === latestCopy) status.textContent = "Copied.";
    } catch {
      if (attempt !== latestCopy) return;
      const selection = window.getSelection();
      selection?.selectAllChildren(command);
      status.textContent = selection?.toString() === command.textContent
        ? `${noun} selected. Copy it manually.`
        : `Select and copy the ${noun.toLowerCase()} manually.`;
    }
  });
  button.hidden = false;
}

function revealDisclosure(hash) {
  const target = hash.length > 1 ? document.getElementById(hash.slice(1)) : null;
  const disclosure = target?.closest("details");
  if (disclosure) disclosure.open = true;
  return disclosure;
}
for (const link of document.querySelectorAll('a[href^="#"]')) {
  link.addEventListener("click", (event) => {
    // Let alternate navigation leave this page's disclosure state untouched.
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    revealDisclosure(link.hash);
  });
}
window.addEventListener("hashchange", () => revealDisclosure(location.hash));
revealDisclosure(location.hash);
