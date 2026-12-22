import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  INVENTORY_SKILLS,
  ORIGINAL_SITEMAP_PATHS,
  OWNER_REPOS,
  PROTOCOL_ENDPOINTS,
  SITEMAP_PATHS,
  checkInventory,
} from "../catalog/inventory.mjs";
import { STACK_SKILLS } from "../catalog/stack.mjs";

function load() {
  return {
    docsHtml: readFileSync("catalog/public/docs/index.html", "utf8"),
    sitemap: readFileSync("catalog/public/sitemap-0.xml", "utf8"),
    llms: readFileSync("catalog/public/llms.txt", "utf8"),
    skillsHtml: readFileSync("catalog/public/skills/index.html", "utf8"),
  };
}

describe("catalog inventory", () => {
  it("keeps the stack skills and the original sitemap pages", () => {
    expect(INVENTORY_SKILLS).toEqual(STACK_SKILLS);
    expect(ORIGINAL_SITEMAP_PATHS).toHaveLength(51);
    expect(SITEMAP_PATHS).toHaveLength(52);
    expect(OWNER_REPOS).toHaveLength(15);
    expect(checkInventory(load())).toEqual([]);
  });

  it("lists every skill file, repo, host limit, and protocol endpoint", () => {
    const page = load().docsHtml;
    for (const name of STACK_SKILLS) {
      expect(page).toContain(`/skills/${name}/SKILL.md`);
      expect(readFileSync(`catalog/public/skills/${name}/SKILL.md`, "utf8").length).toBeGreaterThan(
        0,
      );
    }
    for (const repo of OWNER_REPOS) {
      expect(page).toContain(repo.href);
      expect(page).toContain(repo.readme);
    }
    expect(page).toContain("Precomputed only.");
    expect(page).toContain("Mock, without test execution.");
    expect(page).toContain("Synthetic, with mock model-step replay only.");
    expect(page).toContain("Read-only, with a keyword classifier.");
    expect(page).toContain("Bundled demo agents only.");
    expect(page).toContain("Runs no tests.");
    expect(page).not.toContain("/docs does not exist on the live site");
    expect(page).toContain('href="/guide"');
    expect(page).toContain('href="/skills"');
    expect(page).toContain("The board shows mock runs.");
    for (const endpoint of PROTOCOL_ENDPOINTS) {
      expect(page).toContain(endpoint.href);
    }
    expect(page).toContain('href="/docs/tracecanvas">TraceCanvas walkthrough<');
    expect(page).toContain('href="/tracecanvas">TraceCanvas canvas<');
  });

  it("fails when a page is omitted, TraceCanvas links reverse, or a host is invented", () => {
    const current = load();
    expect(
      checkInventory({
        ...current,
        docsHtml: current.docsHtml.replace('href="/method"', 'href="/missing-method"'),
      }).some((item) => item.includes("omitted /method")),
    ).toBe(true);
    expect(
      checkInventory({
        ...current,
        docsHtml: current.docsHtml
          .replace(
            'href="/docs/tracecanvas">TraceCanvas walkthrough<',
            'href="/tracecanvas">TraceCanvas walkthrough<',
          )
          .replace(
            'href="/tracecanvas">TraceCanvas canvas<',
            'href="/docs/tracecanvas">TraceCanvas canvas<',
          ),
      }).some((item) => item.includes("TraceCanvas")),
    ).toBe(true);
    expect(
      checkInventory({
        ...current,
        docsHtml: `${current.docsHtml}<a href="https://runcard.codebyben.dev">runcard host</a>`,
      }).some((item) => item.includes("invented host")),
    ).toBe(true);
    expect(
      checkInventory({
        ...current,
        docsHtml: `${current.docsHtml}/docs does not exist on the live site until a later authorized release.`,
      }).some((item) => item.includes("stale preview language")),
    ).toBe(true);
  });
});
