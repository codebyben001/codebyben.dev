import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const tools = [
  "ctxpack",
  "runcard",
  "baton",
  "foundry",
  "agentscope",
  "tracecanvas",
  "casequay",
  "hold",
  "evalbench",
  "plugkit",
  "redline",
];

describe("catalog release path", () => {
  it("names every tool and the blocked decision", () => {
    const page = readFileSync("catalog/public/path.html", "utf8");
    expect(page).toContain("Decision: block");
    expect(page).toContain("No live model was scored.");
    expect(page).toContain("Did the checkpoint actually finish?");
    for (const tool of tools) {
      expect(page).toContain(`href="/${tool}"`);
    }
  });

  it("links the path from the homepage and the sitemap", () => {
    const home = readFileSync("catalog/public/index.html", "utf8");
    const sitemap = readFileSync("catalog/public/sitemap-0.xml", "utf8");
    expect(home).toContain('href="/path"');
    expect(home).toContain('id="flow"');
    expect(home).toContain('class="rail"');
    expect(home).toContain("Should this change ship?");
    expect(home).toContain("legacy database column");
    expect(sitemap).toContain("https://codebyben.dev/path");
    expect(sitemap).toContain("https://codebyben.dev/alternatives");
    expect(sitemap).toContain("https://codebyben.dev/plugin");
  });

  it("publishes the element list, the skills pack, and the TraceCanvas app", () => {
    const elements = readFileSync("catalog/public/elements.txt", "utf8");
    const skill = readFileSync("catalog/public/skills/release-path/SKILL.md", "utf8");
    const plugin = readFileSync("catalog/public/skills/plugin.json", "utf8");
    const canvas = readFileSync("catalog/public/tracecanvas.html", "utf8");
    expect(elements).toContain("station");
    expect(elements).toContain("rail");
    expect(skill).toContain("Decision BLOCK");
    expect(plugin).toContain("release-path");
    expect(canvas).toContain("/tracecanvas-assets/app.mjs");
    expect(canvas).toContain('id="scene"');
    for (const tool of tools) {
      expect(readFileSync(`catalog/public/skills/${tool}/SKILL.md`, "utf8")).toContain("## Stop");
    }
  });
});
