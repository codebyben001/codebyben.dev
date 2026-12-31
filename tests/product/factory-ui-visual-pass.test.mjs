import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (file) =>
  readFileSync(new URL(`../../product/factory/skills/${file}`, import.meta.url), "utf8");
const main = read("codebyben-factory/SKILL.md");
const change = read("codebyben-factory/references/change.md");
const ledger = read("codebyben-checkpoint/references/ledger.md");
const reconcile = read("codebyben-checkpoint/references/reconcile.md");
const step = (body, number) => body.match(new RegExp(`^${number}\\. \\*\\*.+$`, "m"))?.[0];
function visualSection() {
  const section = change.split(/^## /m).filter((part) => part.startsWith("Visual pass\n"));
  assert.equal(section.length, 1, "required visual guide is missing or duplicated");
  return section[0];
}

// Source contract only. This is not a recorded render, model compliance test or
// implementation of a UI review engine.
test("Factory routes changed UI through a required baseline and final visual pass", () => {
  assert.match(
    step(main, 2),
    /created or changed user-facing interfaces.*Visual pass.*before edits/,
  );
  assert.match(
    step(main, 5),
    /stable combined result.*required Visual pass.*before independent review/,
  );
  assert.match(
    step(main, 5),
    /Missing visual proof holds release, not unaffected independent review/,
  );
  assert.match(
    step(main, 5),
    /Repeat the affected Visual pass after reviewer-found visual corrections/,
  );
  assert.match(step(main, 6), /Visual pass.*HOLD.*human decision/);
  const visual = visualSection();
  assert.match(visual, /Required for created or changed user-facing interfaces.*non-UI work/);
  assert.match(visual, /existing UI.*before the first affected edit.*new UI.*first usable draft/);
  assert.match(visual, /Read-only review.*no edits.*do not invent a baseline/);
  assert.match(visual, /affected flow.*design system.*information and behavior to preserve/);
});

test("plan-only handoff carries applicable visual proof and the human release gate before stopping", () => {
  const plan = step(main, 3);
  assert.match(plan, /Plan-only ends here after listing required proof still pending/);
  assert.match(
    plan,
    /For a UI plan, carry applicable Visual pass rows into acceptance \(actual before-and-after screenshots to capture and inspect\)/,
  );
  assert.match(
    plan,
    /If required proof is missing, mark it unverified and use Release HOLD; a human decides release/,
  );
});

test("visual proof requires actual rendered pixels, proportionate states and preservation", () => {
  const visual = visualSection();
  assert.match(visual, /real .*entry point.*authorized safe data/);
  assert.match(visual, /desktop and mobile.*when applicable.*supported themes.*relevant states/);
  assert.match(visual, /Inspect rendered pixels.*spacing.*alignment.*radii.*borders/);
  assert.match(visual, /navigation hierarchy.*icons.*contrast.*typography/);
  assert.match(visual, /information.*values.*units.*controls.*actions/);
  assert.match(visual, /keyboard.*focus.*accessible names.*contrast checks/);
  assert.match(visual, /preserve the existing design system.*no gratuitous redesign/i);
  assert.match(visual, /mockup.*DOM.*test output.*not visual proof/);
  assert.match(visual, /authorized tools.*no .*install.*spend.*worker/);
  assert.match(visual, /before and after.*viewport.*theme.*state.*snapshot.*artifact/);
  assert.match(visual, /after the last affected edit.*rerender.*retest/i);
  assert.match(visual, /Repeat affected checks after reviewer-found visual corrections/);
  assert.match(
    visual,
    /screenshots only in authorized storage.*never share private screenshots outside approved scope/,
  );
  assert.match(visual, /when blocked continue independent work and unaffected authorized review/);
});

test("missing, stale or failed visual evidence cannot advance an affected release", () => {
  const visual = visualSection();
  assert.match(visual, /missing.*stale.*reported-only.*unverified/i);
  assert.match(visual, /failure.*repair.*when authorized/);
  assert.match(visual, /human decides release/);

  // Replay the guide's decision table with synthetic evidence conditions.
  // All scenarios are offline policy fixtures, not claimed browser outcomes.
  const table = visual
    .split("\n")
    .filter((line) => line.startsWith("|"))
    .map((line) =>
      line
        .split("|")
        .slice(1, -1)
        .map((cell) => cell.trim()),
    )
    .slice(2);
  function next({ affected, before, final, current, inspected, preserved, accessible, observed }) {
    const required = affected ? "UI" : "Non-UI";
    const proof =
      preserved === false || accessible === false
        ? "failed"
        : before &&
            final &&
            current &&
            inspected &&
            observed &&
            preserved === true &&
            accessible === true
          ? "passed"
          : "missing";
    const row = table.find((r) => [required, proof].every((v, i) => r[i] === v || r[i] === "any"));
    assert.ok(row);
    return row[2];
  }
  const done = {
    affected: true,
    before: true,
    final: true,
    current: true,
    inspected: true,
    preserved: true,
    accessible: true,
    observed: true,
  };
  assert.equal(next(done), "Continue remaining gates");
  for (const gap of ["before", "final", "current", "inspected", "observed"]) {
    assert.equal(next({ ...done, [gap]: false }), "HOLD; run missing checks", gap);
  }
  assert.equal(next({ ...done, preserved: false }), "HOLD; repair and recheck");
  assert.equal(next({ ...done, accessible: false }), "HOLD; repair and recheck");
  assert.equal(next({ ...done, preserved: undefined }), "HOLD; run missing checks");
  assert.equal(next({ ...done, accessible: undefined }), "HOLD; run missing checks");
  assert.equal(next({ affected: false }), "Not applicable");
  assert.equal(next({ affected: true }), "HOLD; run missing checks");
});

test("visual receipts survive checkpoint and resume without new ledger schema or stale proof", () => {
  assert.match(ledger, /visual pass.*before and after.*separate evidence rows/);
  assert.match(ledger, /snapshot.*viewport.*theme.*state.*artifact.*findings/);
  assert.match(ledger, /visual proof.*gaps.*next.*integration open/);
  assert.match(reconcile, /required visual pass.*current snapshot.*conditions.*state/);
  assert.match(reconcile, /Missing, stale or reported-only visual proof.*reopens/);
  assert.match(reconcile, /Retain the baseline.*not reuse.*after.*current/);
});

test("affected-state matrix keeps unavailable render evidence open and scopes every visual claim", () => {
  const visual = visualSection();
  assert.match(visual, /Before baseline.*matrix.*applicable viewport.*theme.*affected state/);
  assert.match(visual, /explain.*inapplicable.*unavailable.*not inapplicable/);
  assert.match(visual, /Capture and inspect each applicable row before and after/);
  assert.match(visual, /If scope expands.*reopen.*affected rows/);
  assert.match(visual, /Claim only directly verified viewport.*theme.*state/);
  assert.match(visual, /Measure applicable contrast.*ratio.*unmeasured.*unverified/);
  assert.match(visual, /after-action.*observed after that action/);
});

test("observed visual gaps and absent save cannot become a completed release handoff", () => {
  const handoff = main.split(/^## Final handoff$/m)[1];
  assert.match(
    handoff,
    /Use `State verified generation` only after an observed verified checkpoint save/,
  );
  assert.match(handoff, /Without a save use `State chat only`/);
  assert.match(handoff, /failed write.*`unsaved`.*last verified generation separately/);
  assert.match(
    handoff,
    /missing, stale or failed required proof.*`Release HOLD — <specific gap>; human decides`/,
  );
  assert.match(handoff, /Only after all required proof.*`Release human decision`/);
  assert.match(handoff, /Release <HOLD — specific gap; human decides, or human decision>/);

  // Offline replay of the sanitized actual .15 Kimi pattern: owner screenshots
  // before/after, empty and member renders missing, post-action and contrast
  // claims unsupported at handoff, no observed checkpoint save. This tests the
  // source policy, not whether a model obeys it.
  function handoffFor({
    rows,
    scope,
    sameSnapshot,
    measuredContrast,
    contrastPassed,
    afterAction,
    saved,
    failedWrite,
  }) {
    const gap = rows.find(
      (r) =>
        (r.applicable || r.unavailable || !r.rationale) &&
        (r.failed || !r.before || !r.after || !r.current),
    );
    const reason =
      (gap && (gap.failed ? "failed " : "missing ") + gap.state + " render") ||
      (!scope && "scope preservation unverified") ||
      (!sameSnapshot && "current proof missing") ||
      (!measuredContrast && "contrast unverified") ||
      (!contrastPassed && "contrast failed") ||
      (!afterAction && "post-action proof missing");
    return {
      release: reason ? "Release HOLD — " + reason + "; human decides" : "Release human decision",
      state: failedWrite
        ? "State unsaved"
        : saved
          ? "State verified generation"
          : "State chat only",
    };
  }
  const owner = { state: "owner", applicable: true, before: true, after: true, current: true };
  const full = {
    rows: [owner],
    scope: true,
    sameSnapshot: true,
    measuredContrast: true,
    contrastPassed: true,
    afterAction: true,
    saved: false,
    failedWrite: false,
  };
  const observed = {
    ...full,
    rows: [
      owner,
      { state: "empty", applicable: true, before: false, after: false },
      { state: "member", applicable: true, before: false, after: false },
    ],
    measuredContrast: false,
    afterAction: false,
  };
  assert.deepEqual(handoffFor(observed), {
    release: "Release HOLD — missing empty render; human decides",
    state: "State chat only",
  });
  assert.equal(
    handoffFor({ ...full, rows: [owner, { ...owner, state: "member", current: false }] }).release,
    "Release HOLD — missing member render; human decides",
  );
  assert.equal(
    handoffFor({
      ...full,
      rows: [
        owner,
        { state: "empty", applicable: false, unavailable: true, rationale: "renderer unavailable" },
      ],
    }).release,
    "Release HOLD — missing empty render; human decides",
  );
  assert.equal(
    handoffFor({ ...full, scope: false }).release,
    "Release HOLD — scope preservation unverified; human decides",
  );
  assert.equal(
    handoffFor({ ...full, sameSnapshot: false }).release,
    "Release HOLD — current proof missing; human decides",
  );
  assert.equal(
    handoffFor({ ...full, measuredContrast: false }).release,
    "Release HOLD — contrast unverified; human decides",
  );
  assert.equal(
    handoffFor({ ...full, contrastPassed: false }).release,
    "Release HOLD — contrast failed; human decides",
  );
  assert.equal(
    handoffFor({ ...full, rows: [owner, { ...owner, state: "empty", failed: true }] }).release,
    "Release HOLD — failed empty render; human decides",
  );
  assert.equal(
    handoffFor({ ...full, afterAction: false }).release,
    "Release HOLD — post-action proof missing; human decides",
  );
  assert.deepEqual(
    handoffFor({
      ...full,
      rows: [owner, { state: "unsupported theme", applicable: false, rationale: "light-only app" }],
    }),
    { release: "Release human decision", state: "State chat only" },
  );
  assert.equal(handoffFor({ ...full, saved: true }).state, "State verified generation");
  assert.equal(handoffFor({ ...full, saved: true, failedWrite: true }).state, "State unsaved");
});
