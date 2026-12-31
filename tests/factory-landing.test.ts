import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("factory landing", () => {
  const home = readFileSync("catalog/public/index.html", "utf8");
  const script = readFileSync("catalog/public/first-visit.js", "utf8");
  const css = readFileSync("catalog/public/factory.css", "utf8");

  it("identifies each example and explains the release decision once", () => {
    expect(home).toContain("Review the change in front of you.");
    expect(home).toContain('href="/plugin"');
    expect(home).toContain("Copy request");
    expect(home).toContain(
      "Use CodeByBen to review this change visually. Show me what could break.",
    );
    expect(home.match(/<p class="caption">Example · [^<]+<\/p>/g)).toHaveLength(6);
    expect(
      home.match(/A person reviews the evidence and decides whether to release the change\./g),
    ).toHaveLength(1);
    expect(home.match(/Interactive walkthrough/g)).toHaveLength(1);
    expect(home).toContain("Run walkthrough");
    expect(home + script).not.toMatch(
      /scripted|sample only|invented|no live model|does not start parallel agents|cannot merge|lift the hold/i,
    );
    expect(home).toContain("FIXME(foundry)");
    expect(home).toContain("json-pointer");
    expect(home).toContain("force_write");
    expect(home).toContain("tsc is unavailable");
    expect(home).not.toContain("npx skills@latest add");
    expect(home).not.toContain("git clone");
  });

  it("keeps the contact fragment unique and the marble shadow linked", () => {
    const ids = [...home.matchAll(/\sid="([^"]+)"/g)].map(([, id]) => id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(home).toContain('<footer id="contact"');
    expect(home).toContain(
      '<div id="inspect-anchor"><article class="job-preview" id="job-inspect"',
    );
    expect(home).toContain('<radialGradient id="marble-shadow"');
    expect(home).toContain('fill="url(#marble-shadow)"');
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
      "gate-bar",
      "replay-sample",
    ]) {
      expect(home).toContain(`id="${id}"`);
    }
    expect(home).toContain("The loop passes on retry.");
    expect(home).toContain("The separate check below still needs the TypeScript compiler.");
    expect(home).toContain('id="factory-track"');
    expect(home).toContain('id="inspect-heading"');
    expect(home).toContain('id="finale-progress"');
    expect(home).toContain("Example · Missing tool");
    expect(home).toContain("Bring the evidence, checks, saved results and trace into one plan.");
    expect(home).toContain("/factory.css");
    for (const link of ["/path", "/docs", "/skills", "/guide", "/plugin"]) {
      expect(home).toContain(`href="${link}"`);
    }
    const examples = [...home.matchAll(/data-job-panel="(\w+)"[\s\S]*?Status: (\w+)/g)];
    expect(examples.map(([, job, status]) => [job, status])).toEqual([
      ["plan", "BLOCK"],
      ["review", "REPORTED"],
      ["verify", "INCOMPLETE"],
      ["compare", "BLOCK"],
      ["inspect", "BLOCK"],
      ["resume", "BLOCK"],
    ]);
    expect(home.match(/id="factory-marble"/g)).toHaveLength(1);
    expect(home.match(/data-overview="\w+"/g)).toHaveLength(7);
  });

  it("uses the saved field change, regressions, and attempted write in the evidence", () => {
    expect(home).toContain("src/user.ts\n-  email?: string;\n+  email: string;");
    expect(home).toContain("src/create-user.ts");
    for (const name of ["json-pointer", "semver-compare"]) {
      expect(home).toContain(`<dt>${name}</dt><dd>Passed → Failed</dd>`);
    }
    expect(home).toContain("<dt>Planned</dt><dd>write_if_version</dd>");
    expect(home).toContain("<dt>Called</dt><dd>force_write</dd>");
    expect(home).toContain(
      "The trace shows an attempted violation. The effect on data is unknown.",
    );
    expect(home).toContain("The migration stays blocked because its checkpoint is stale.");
  });

  it("builds the overview from contiguous portions of the actual finale rail", () => {
    const ids = [...home.matchAll(/data-overview="(\w+)"/g)].map(([, id]) => id);
    const stops = [...home.matchAll(/data-map-stop="(\w+)"/g)].map(([, id]) => id);
    const rails = [...home.matchAll(/data-map-rail="(\w+)" d="([^"]+)"/g)];
    expect(stops).toEqual(ids);
    expect(rails.map(([, id]) => id)).toEqual(ids);
    const finale = home.match(/id="rail-finale" data-end="7" d="([^"]+)"/)![1];
    let remaining = finale;
    for (const [, id, d] of rails) {
      expect(remaining.startsWith(d), id).toBe(true);
      remaining = "M" + d.split(" ").slice(-2).join(" ") + remaining.slice(d.length);
    }
    expect(remaining.endsWith("L260 150")).toBe(true);
  });

  it("joins every drawn guide end to end and uses the same geometry for the moving trail", () => {
    const legs = [...home.matchAll(/<path id="rail-(\w+)" data-end="([\d.]+)" d="([^"]+)"/g)];
    const points = (d: string) => d.match(/-?[\d.]+/g)!.map(Number);
    let at = [54, 68];
    let last = 0;
    for (const [, name, position, d] of legs) {
      const xy = points(d);
      expect(xy.slice(0, 2), name).toEqual(at);
      expect(+position).toBeGreaterThan(last);
      expect(home).toContain(`<use href="#rail-${name}" class="trail"`);
      at = xy.slice(-2);
      last = +position;
    }
    expect(last).toBe(7);
    expect(at).toEqual([260, 150]);
    expect(legs.map(([, id]) => id)).toEqual([
      "launch",
      "plan",
      "review",
      "fail",
      "retry",
      "pass",
      "verified",
      "compare",
      "inspect",
      "joined",
      "gate",
      "exit",
      "finale",
    ]);
    const branches = [...home.matchAll(/data-plan-branch="(\w+)">\s*<path d="([^"]+)"/g)];
    expect(branches.map(([, id]) => id)).toEqual(["review", "verify", "compare", "inspect"]);
    const start = points(branches[0][2]).slice(0, 2);
    const end = points(branches[0][2]).slice(-2);
    expect(start[0] - end[0]).toBeGreaterThan(260);
    for (const [, id, d] of branches) {
      expect(points(d).slice(0, 2), id).toEqual(start);
      expect(points(d).slice(-2), id).toEqual(end);
    }
    expect(legs[1][3]).toContain(`${start.join(" ")} L${end.join(" ")}`);
  });

  it("keeps the scroll-driven illustration, reduced motion and replay local", () => {
    expect(css).toContain("prefers-reduced-motion: reduce");
    expect(script).toContain("prefers-reduced-motion: reduce");
    expect(home).toContain("Run it again");
    expect(script).toContain("resetSample");
    expect(script).toContain("getPointAtLength");
    expect(script).toContain("cancelAnimationFrame");
    expect(script).not.toContain("setInterval");
    expect(script).not.toContain("panel.hidden");
    expect(home + script).not.toMatch(/lift-gate|state\.open|data-open/);
    expect(script).toContain('gateBar.setAttribute("transform"');
    expect(script).toContain("play(state.pausedTarget ?? ends.finale)");
    expect(script).not.toContain("limit()");
    expect(script).not.toMatch(/fetch\(|\.preventDefault\(|new Audio\(/);
    expect(home).not.toMatch(/(?:src|href)="https?:\/\/[^"]+\.(?:png|webp|gif|js|css)"/);
  });

  it("loads the same navigation shell and scheme on every main tab", () => {
    const shared = readFileSync("catalog/public/catalog.css", "utf8");
    expect(shared).toContain("prefers-color-scheme: dark");
    expect(shared).toContain("nav a:focus");
    expect(shared).toContain(".skip:focus");
    expect(shared).toContain("main .install");
    expect(css).toContain(".instrument button:focus-visible");
    const nav = (html: string) =>
      html.match(/<nav aria-label="Main">.*?<\/nav>/)![0].replace(' aria-current="page"', "");
    for (const route of ["index", "skills/index", "plugin", "docs/index", "guide", "path"]) {
      const html = readFileSync(`catalog/public/${route}.html`, "utf8");
      expect(html).toContain('href="/catalog.css"');
      expect(nav(html)).toBe(nav(home));
    }
  });
});
