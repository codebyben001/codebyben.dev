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
    for (const tool of tools) {
      expect(page).toContain(`href="/${tool}"`);
    }
  });

  it("links the path from the homepage and the sitemap", () => {
    const home = readFileSync("catalog/public/index.html", "utf8");
    const sitemap = readFileSync("catalog/public/sitemap-0.xml", "utf8");
    expect(home).toContain('href="/path"');
    expect(sitemap).toContain("https://codebyben.dev/path");
  });
});
