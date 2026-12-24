import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("factory landing", () => {
  const home = readFileSync("catalog/public/index.html", "utf8");
  const script = readFileSync("catalog/public/first-visit.js", "utf8");
  const css = readFileSync("catalog/public/factory.css", "utf8");

  it("keeps the public CTAs and scripted job evidence on the root page", () => {
    expect(home).toContain("Review the change in front of you.");
    expect(home).toContain('href="/plugin"');
    expect(home).toContain("Copy request");
    expect(home).toContain(
      "Use CodeByBen to review this change visually. Show me what could break.",
    );
    expect(home).toContain("Invented example");
    expect(home).toContain("A person decides production.");
    expect(home).toContain("FIXME(foundry)");
    expect(home).toContain("json-pointer");
    expect(home).toContain("force_write");
    expect(home).toContain("tsc is unavailable");
    expect(home).not.toContain("npx skills@latest add");
    expect(home).not.toContain("git clone");
  });

  it("maps the marble track onto the six jobs and the human gate", () => {
    for (const id of [
      "chapter-launch",
      "chapter-plan",
      "chapter-review",
      "chapter-verify",
      "chapter-compare",
      "chapter-gate",
      "chapter-finale",
      "factory-marble",
      "run-sample",
      "run-verify",
      "lift-gate",
      "replay-sample",
    ]) {
      expect(home).toContain(`id="${id}"`);
    }
    expect(home).toContain("Scripted sample. No live model was scored.");
    expect(home).toContain("Pass 1 hits a fail mark");
    expect(home).toContain("twin-rail");
    expect(home).toContain("launch-cradle");
    expect(home).toContain("track-schematic");
    expect(home).toContain("compare-fork");
    expect(home).toContain("gate-stage");
    expect(home).toContain("plan-stops");
    expect(home).toContain("plan-fan");
    expect(home).toContain("figure-8");
    expect(home).toContain('id="factory-track"');
    expect(home).toContain('id="marble-path"');
    expect(home).toContain('data-track-stage="launch"');
    expect(home).toContain('id="inspect-heading"');
    expect(home).toContain('id="finale-progress"');
    expect(home).toContain("missing-tool fixture");
    expect(home).toContain("/factory.css");
    expect(home).toContain('href="/path"');
    expect(home).toContain('href="/docs"');
    expect(home).toContain('href="/skills"');
  });

  it("keeps motion optional and the sample resettable", () => {
    expect(css).toContain("prefers-reduced-motion: reduce");
    expect(script).toContain("prefers-reduced-motion: reduce");
    expect(home).toContain("Run it again");
    expect(script).toContain("resetSample");
    expect(script).toContain("cancelRuns");
    expect(script).toContain("runId");
    expect(script).toContain("getPointAtLength");
    expect(script).toContain("getScreenCTM");
    expect(script).toContain("inspect-heading");
    expect(script).not.toContain("panel.hidden");
    expect(script).not.toContain("offsetWithin");
  });

  it("keeps chapter kickers on high-contrast cream or ink", () => {
    expect(css).toContain(".chapter-review .kicker");
    expect(css).toContain("#fff6e8");
    expect(css).toContain("#f7edd8");
    expect(css).not.toContain(".factory-rail");
    expect(css).not.toContain("clip: rect(0 0 0 0)");
  });

  it("gives CTAs and the skip link explicit light and dark colors", () => {
    expect(css).toContain("prefers-color-scheme: dark");
    expect(css).toContain("body:has(.factory) .skip:focus-visible");
    expect(css).toContain(".chapter-launch #copy-request");
    expect(css).toContain(".chapter-launch .install:focus-visible");
    expect(css).toContain("body:has(.factory) nav a:focus-visible");
    expect(css).toContain("outline: 2px solid #1a1612");
    expect(script).toContain("whenMechanismInView");
    expect(script).toContain("mechanismInView");
    expect(script).toContain("beatBounds");
    expect(script).toContain("marbleRadius");
    expect(script).toContain("finishMotion");
    expect(script).toContain("resetDownstream");
    expect(css).toContain("overflow-wrap: normal");
    expect(home).toContain("plan-fan");
    expect(home).toContain("does not start parallel agents");
    expect(css).toContain('aria-current="page"]:focus-visible');
    expect(script).toContain("unfinished");
    expect(script).toContain("finaleCaption");
    expect(script).toContain('stage !== "finale"');
    expect(css).toContain("background: transparent");
    expect(css).toContain(".track-schematic");
    expect(css).toContain("height: 480px");
    expect(css).toContain(".schematic-gate");
    expect(script).toContain("compactGeo");
    expect(script).toContain("paintSchematic");
    expect(css).not.toContain("max-height: 560px");
    expect(css).toContain(".chapter-finale .replay-sample:hover");
  });
});
