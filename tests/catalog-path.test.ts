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
    expect(page).toContain("Migration approval");
    expect(page).toContain("Continue when");
    expect(page).toContain("Stop when");
    for (const tool of tools) {
      expect(page).toContain(`href="/${tool}"`);
    }
  });

  it("links the path from the homepage and the sitemap", () => {
    const home = readFileSync("catalog/public/index.html", "utf8");
    const sitemap = readFileSync("catalog/public/sitemap-0.xml", "utf8");
    expect(home).toContain('href="/path"');
    expect(home).toContain("Review the change in front of you.");
    expect(home).toContain("Give your agent a change, a spec or saved results.");
    expect(home).toContain(
      "Use CodeByBen to review this change visually. Show me what could break.",
    );
    expect(home).toContain("Invented example");
    expect(home).toContain(
      "+  return Boolean(event.id) &amp;&amp; (event.schemaVersion === 1 || event.schemaVersion === 2)",
    );
    expect(home).toContain("A person decides production.");
    expect(home).toContain('href="/plugin"');
    expect(home).toContain("json-pointer");
    expect(home).toContain("semver-compare");
    expect(home).toContain("FIXME(foundry)");
    expect(home).toContain("force_write");
    expect(home).toContain("tsc is unavailable");
    expect(home).not.toContain("git clone --depth 1 https://github.com/codebyben001/factory.git");
    expect(home).not.toContain("runcard@codebyben-runcard");
    expect(home).not.toContain("npx skills@latest add");
    expect(sitemap).toContain("https://codebyben.dev/path");
    expect(sitemap).toContain("https://codebyben.dev/alternatives");
    expect(sitemap).toContain("https://codebyben.dev/plugin");
    expect(sitemap).toContain("https://codebyben.dev/definition");
    expect(sitemap).toContain("https://codebyben.dev/learnings");
    expect(sitemap).toContain("https://codebyben.dev/guide");
    expect(sitemap).toContain("https://codebyben.dev/steps");
    expect(sitemap).toContain("https://codebyben.dev/benchmarks");
    expect(sitemap).toContain("https://codebyben.dev/docket");
    expect(sitemap).toContain("https://codebyben.dev/hitch");
  });

  it("keeps the catalog 404 page out of search indexes", () => {
    const page = readFileSync("catalog/public/404.html", "utf8");
    expect(page).toContain('name="robots" content="noindex, follow"');
    expect(page).not.toContain('name="robots" content="index, follow"');
  });

  it("publishes the shared definition and the factory learnings", () => {
    const definition = readFileSync("catalog/public/definition.html", "utf8");
    const yaml = readFileSync("catalog/public/definition.yaml", "utf8");
    const learnings = readFileSync("catalog/public/learnings.html", "utf8");
    expect(definition).toContain("One file for the release checks.");
    expect(yaml).toContain("gate: human");
    expect(yaml).toContain("No live model was scored.");
    expect(learnings).toContain("https://x.com/BHolmesDev/status/2134333098964004961");
    expect(learnings).toContain("does not score a live model");
    expect(learnings).toContain("not a hosted software factory");
  });

  it("publishes the element list, the skills stack, and the TraceCanvas app", () => {
    const elements = readFileSync("catalog/public/elements.txt", "utf8");
    const skill = readFileSync("catalog/public/skills/release-path/SKILL.md", "utf8");
    const plugin = readFileSync("catalog/public/skills/plugin.json", "utf8");
    const canvas = readFileSync("catalog/public/tracecanvas.html", "utf8");
    expect(elements).toContain("definition");
    expect(elements).toContain("stage");
    expect(elements).toContain("rail");
    expect(skill).toContain("Decision BLOCK");
    expect(plugin).toContain("release-path");
    expect(plugin).toContain("codebyben-skills");
    expect(plugin).toContain("/skills/start/SKILL.md");
    expect(plugin).toContain("/skills/setup/SKILL.md");
    const start = readFileSync("catalog/public/skills/start/SKILL.md", "utf8");
    const next = readFileSync("catalog/public/skills/next/SKILL.md", "utf8");
    const pluginPage = readFileSync("catalog/public/plugin.html", "utf8");
    const skillsIndex = readFileSync("catalog/public/skills/index.html", "utf8");
    const plugkit = readFileSync("catalog/public/docs/plugkit.html", "utf8");
    const evalbench = readFileSync("catalog/public/evalbench.html", "utf8");
    const runcard = readFileSync("catalog/public/runcard.html", "utf8");
    const runcardSkill = readFileSync("catalog/public/skills/runcard/SKILL.md", "utf8");
    const batonSkill = readFileSync("catalog/public/skills/baton/SKILL.md", "utf8");
    const benchmarks = readFileSync("catalog/public/benchmarks.html", "utf8");
    expect(start).toContain("name: start");
    expect(start).toContain("CODEBYBEN_REPOS");
    expect(start).not.toContain("disable-model-invocation");
    const nextBody = next.replace(/^---\n[\s\S]*?\n---\n/, "");
    expect(nextBody).toContain("Recommend one action.");
    expect(nextBody).toContain("checkpoint that includes the late write");
    expect(nextBody).toContain("A person still decides whether to proceed.");
    expect(nextBody).not.toContain("one next build");
    expect(next).toMatch(/^---\nname: next\ndescription: .*Name one next build/);
    expect(pluginPage).toContain("claude plugin marketplace add codebyben001/codebyben.dev");
    expect(pluginPage).toContain("claude plugin install codebyben-skills@codebyben");
    expect(pluginPage).toContain("codex plugin marketplace add codebyben001/codebyben.dev");
    expect(pluginPage).toContain("codex plugin add codebyben-skills@codebyben");
    expect(pluginPage).toContain('href="/codebyben.zip"');
    expect(readFileSync("catalog/public/codebyben.zip").subarray(0, 2).toString()).toBe("PK");
    expect(pluginPage).toContain("2.0.0");
    expect(pluginPage).toContain("still install the live remote");
    expect(pluginPage).toContain("pasted-diff fallback");
    expect(pluginPage).not.toContain("npx skills@latest add codebyben001/codebyben.dev");
    expect(pluginPage).not.toContain("npx skills@latest add codebyben001/factory");
    expect(pluginPage).not.toContain(
      "git clone --depth 1 https://github.com/codebyben001/factory.git",
    );
    expect(pluginPage).not.toContain("curl -fsSL https://codebyben.dev/install.sh");
    expect(pluginPage).not.toContain("npx --yes github:codebyben001/factory init");
    expect(pluginPage).not.toContain("copilot plugin marketplace add codebyben001/codebyben.dev");
    expect(pluginPage).not.toContain(
      "gemini skills install https://github.com/codebyben001/codebyben.dev.git --path skills",
    );
    expect(pluginPage).not.toContain("Claude Code, Codex, GitHub Copilot, and Gemini CLI");
    expect(pluginPage).not.toContain("skip the prompt");
    expect(readFileSync("catalog/public/index.html", "utf8")).not.toContain(
      "Claude Code, Codex, GitHub Copilot, and Gemini CLI",
    );
    expect(readFileSync("catalog/public/guide.html", "utf8")).not.toContain(
      "Claude Code, Codex, GitHub Copilot, and Gemini CLI",
    );
    expect(readFileSync("README.md", "utf8")).not.toContain(
      "Claude Code, Codex, GitHub Copilot, and Gemini CLI",
    );
    expect(pluginPage).not.toContain("CODEBYBEN_REPOS");
    expect(pluginPage).not.toContain("https://codebyben.dev/setup-checkouts.sh");
    expect(pluginPage).not.toContain("git clone https://github.com/codebyben001/ctxpack.git");
    expect(pluginPage).not.toContain("runcard@codebyben-runcard");
    expect(pluginPage).not.toContain("ramble");
    expect(readFileSync("catalog/public/index.html", "utf8")).toContain(">Install</a>");
    expect(readFileSync("catalog/public/agents/runcard.html", "utf8")).toContain("Walkthrough");
    expect(readFileSync("catalog/public/agents/runcard.html", "utf8")).toContain(
      "Do not merge or deploy.",
    );
    expect(readFileSync("catalog/public/skills/tracecanvas/SKILL.md", "utf8")).toContain(
      "https://codebyben.dev/tracecanvas",
    );
    expect(readFileSync("catalog/public/skills/tracecanvas/SKILL.md", "utf8")).toMatch(
      /Open https:\/\/codebyben.dev\/tracecanvas[\s\S]*```\ngit clone/,
    );
    expect(readFileSync("catalog/public/skills/tracecanvas/SKILL.md", "utf8")).not.toMatch(
      /```[\s\S]*Open https:\/\/codebyben.dev\/tracecanvas/,
    );
    expect(readFileSync("catalog/public/skills/setup/SKILL.md", "utf8")).toContain(
      "start skill is loaded",
    );
    expect(readFileSync("catalog/public/skills/setup/SKILL.md", "utf8")).toContain(
      "codebyben001/codebyben.dev",
    );
    expect(readFileSync("catalog/public/skills/setup/SKILL.md", "utf8")).not.toContain(
      "npx skills@latest add codebyben001/factory",
    );
    expect(readFileSync("catalog/public/skills/factory/SKILL.md", "utf8")).toContain(
      "name: factory",
    );
    expect(readFileSync("catalog/public/skills/docket/SKILL.md", "utf8")).toContain("name: docket");
    expect(readFileSync("catalog/public/skills/hitch/SKILL.md", "utf8")).toContain("name: hitch");
    expect(readFileSync("catalog/public/index.html", "utf8")).not.toContain(
      "npx skills@latest add codebyben001/codebyben.dev",
    );
    expect(readFileSync("catalog/public/index.html", "utf8")).not.toContain(
      "npx --yes github:codebyben001/factory init",
    );
    const home = readFileSync("catalog/public/index.html", "utf8");
    const guide = readFileSync("catalog/public/guide.html", "utf8");
    expect(home).toContain("Copy request");
    expect(home).not.toContain("If staging exists or can be created, Factory deploys staging only");
    expect(guide).toContain("Choose the local JSON file");
    expect(guide).toContain("Permission denial");
    expect(guide).toContain("Host model privacy");
    expect(guide).toContain("Customization");
    expect(guide).toContain("Private mirrors");
    expect(guide).toContain("Manual upgrade");
    expect(guide).toContain("checkpoint is stale");
    expect(guide).not.toContain("Staging deploys only when a staging target exists.");
    expect(readFileSync("catalog/public/plugin.html", "utf8")).toContain(
      "A person decides production.",
    );
    expect(readFileSync("catalog/public/llms.txt", "utf8")).toContain(
      "Report missing checks as incomplete.",
    );
    expect(readFileSync("catalog/public/llms.txt", "utf8")).toContain(
      "The published samples are invented and scripted. No live model was scored.",
    );
    expect(readFileSync("catalog/public/index.html", "utf8")).not.toContain(
      "https://codebyben.dev/setup-checkouts.sh",
    );
    expect(skillsIndex).toContain("/skills/setup/SKILL.md");
    expect(skillsIndex).toContain("/skills/factory/SKILL.md");
    expect(skillsIndex).toContain("/skills/docket/SKILL.md");
    expect(skillsIndex).toContain("/skills/hitch/SKILL.md");
    expect(skillsIndex).toContain("Six jobs in one skill.");
    expect(skillsIndex).toContain("Review this change visually. Show me what could break.");
    expect(skillsIndex).not.toContain("npx skills@latest add codebyben001/codebyben.dev");
    expect(skillsIndex).not.toContain("npx skills@latest add codebyben001/factory");
    expect(readFileSync("catalog/public/plugin.html", "utf8")).not.toContain(
      "https://codebyben.dev/setup-checkouts.sh",
    );
    expect(readFileSync("catalog/public/guide.html", "utf8")).not.toContain(
      "https://codebyben.dev/setup-checkouts.sh",
    );
    expect(readFileSync("catalog/README.md", "utf8")).toContain(
      "https://codebyben.dev/setup-checkouts.sh",
    );
    expect(readFileSync("README.md", "utf8")).toContain("https://codebyben.dev/plugin");
    expect(readFileSync("README.md", "utf8")).not.toContain(
      "git clone --depth 1 https://github.com/codebyben001/factory.git",
    );
    expect(start).toContain("https://codebyben.dev/llms.txt");
    expect(start).toContain("decision BLOCK");
    expect(start).toContain("not a live model score");
    expect(readFileSync("catalog/public/skills/release-path/SKILL.md", "utf8")).toContain(
      "curl -fsSL https://codebyben.dev/setup-checkouts.sh -o /tmp/codebyben-setup.sh && . /tmp/codebyben-setup.sh",
    );
    expect(readFileSync("catalog/public/skills/redline/SKILL.md", "utf8")).toContain(
      "pnpm redline scan",
    );
    expect(readFileSync("catalog/public/skills/redline/SKILL.md", "utf8")).not.toContain(
      "npx redline",
    );
    expect(readFileSync("catalog/public/llms.txt", "utf8")).toContain(
      "npx skills@latest add codebyben001/codebyben.dev",
    );
    expect(readFileSync("catalog/public/llms.txt", "utf8")).not.toContain(
      "npx skills@latest add codebyben001/factory",
    );
    expect(readFileSync("catalog/public/llms.txt", "utf8")).toContain(
      "https://codebyben.dev/definition.yaml",
    );
    expect(readFileSync("catalog/public/llms.txt", "utf8")).toContain("No live model was scored.");
    expect(readFileSync("catalog/public/llms.txt", "utf8")).toContain(
      "https://codebyben.dev/docket",
    );
    expect(readFileSync("catalog/public/llms.txt", "utf8")).toContain(
      "https://codebyben.dev/hitch",
    );
    expect(readFileSync("catalog/public/docket.html", "utf8")).toContain("Add-on · optional");
    expect(readFileSync("catalog/public/docket.html", "utf8")).toContain(
      "git clone https://github.com/codebyben001/docket.git",
    );
    expect(readFileSync("catalog/public/docket.html", "utf8")).not.toContain("addons/docket");
    expect(readFileSync("catalog/public/hitch.html", "utf8")).toContain("Add-on · optional");
    expect(readFileSync("catalog/public/hitch.html", "utf8")).toContain(
      "https://github.com/codebyben001/hitch",
    );
    expect(readFileSync("catalog/public/hitch.html", "utf8")).toContain("node hitch.mjs demo");
    expect(readFileSync("catalog/public/hitch.html", "utf8")).not.toContain("addons/hitch");
    expect(readFileSync("catalog/public/docs/index.html", "utf8")).toContain('href="/docket"');
    expect(readFileSync("catalog/public/docs/index.html", "utf8")).toContain('href="/hitch"');
    expect(readFileSync("catalog/public/path.html", "utf8")).not.toContain('href="/docket"');
    expect(readFileSync("catalog/public/path.html", "utf8")).not.toContain('href="/hitch"');
    expect(readFileSync("catalog/public/setup-checkouts.sh", "utf8")).toBe(
      readFileSync("catalog/setup-checkouts.sh", "utf8"),
    );
    expect(readFileSync("catalog/setup-checkouts.sh", "utf8")).toContain("--all");
    expect(readFileSync(".github/workflows/release-path.yml", "utf8")).not.toContain("factory");
    expect(readFileSync(".github/workflows/release-path.yml", "utf8")).not.toContain("docket");
    expect(readFileSync(".github/workflows/release-path.yml", "utf8")).not.toContain("hitch");
    expect(readFileSync("catalog/prepare-release-path.sh", "utf8")).not.toContain("factory");
    expect(readFileSync("catalog/prepare-release-path.sh", "utf8")).not.toContain("docket");
    expect(readFileSync("catalog/prepare-release-path.sh", "utf8")).not.toContain("hitch");
    expect(readFileSync("catalog/wrangler.jsonc", "utf8")).toContain('"previews": {}');
    expect(readFileSync("catalog/wrangler.jsonc", "utf8")).toContain('"workers_dev": false');
    expect(readFileSync("catalog/wrangler.jsonc", "utf8")).toContain('"preview_urls": true');
    for (const name of [
      "start",
      "setup",
      "next",
      "release-path",
      "factory",
      ...tools,
      "docket",
      "hitch",
    ]) {
      expect(readFileSync(`catalog/public/skills/${name}/SKILL.md`, "utf8").length).toBeGreaterThan(
        0,
      );
    }
    expect(plugkit).toContain("Security check · 06 / 11");
    expect(evalbench).toContain('href="/comparison"');
    expect(runcard).toContain("--attempt 2");
    expect(runcard).toContain("examples/checkpoint");
    expect(runcardSkill).toContain("--attempt 2");
    expect(runcardSkill).toContain("cd runcard");
    expect(runcardSkill).toContain('test "$rc" -eq 2');
    expect(runcardSkill).toContain("stale attempt 2 stops with exit 2");
    expect(runcardSkill).toContain("fresh fixture exits 0 for human review");
    expect(readFileSync("catalog/public/skills/agentscope/SKILL.md", "utf8")).toContain(
      "pnpm install --frozen-lockfile",
    );
    expect(readFileSync("catalog/public/skills/agentscope/SKILL.md", "utf8")).toContain(
      "status error",
    );
    expect(readFileSync("catalog/public/agentscope.html", "utf8")).toContain(
      "pnpm install --frozen-lockfile",
    );
    expect(readFileSync("catalog/public/agents/agentscope.html", "utf8")).toContain(
      "pnpm install --frozen-lockfile",
    );
    expect(readFileSync("catalog/public/skills/redline/SKILL.md", "utf8")).toContain(
      'test "$rc" -eq 1',
    );
    expect(readFileSync("catalog/public/skills/redline/SKILL.md", "utf8")).toContain(
      "vulnerable scan exits 1 with two findings",
    );
    expect(readFileSync("catalog/public/skills/redline/SKILL.md", "utf8")).toContain(
      "hardened scan exits 0 with none",
    );
    expect(readFileSync("catalog/public/skills/redline/SKILL.md", "utf8")).toContain(
      "Scan only the two bundled demos.",
    );
    expect(readFileSync("catalog/public/skills/foundry/SKILL.md", "utf8")).toContain(
      "validator exits 0",
    );
    expect(readFileSync("catalog/public/skills/foundry/SKILL.md", "utf8")).toContain(
      "mock review run exits 1",
    );
    expect(readFileSync("catalog/public/skills/foundry/SKILL.md", "utf8")).toContain(
      'test "$rc" -eq 1',
    );
    expect(readFileSync("catalog/public/skills/tracecanvas/SKILL.md", "utf8")).toContain(
      "offline/TraceCanvas.html",
    );
    expect(readFileSync("catalog/public/skills/tracecanvas/SKILL.md", "utf8")).toContain(
      "The synthetic review runs no tests.",
    );
    expect(readFileSync("catalog/public/docs/tracecanvas.html", "utf8")).toContain(
      "offline/TraceCanvas.html",
    );
    expect(readFileSync("catalog/public/skills/casequay/SKILL.md", "utf8")).toContain(
      "cat out/report.md",
    );
    const pairs = [
      "ctxpack",
      "runcard",
      "baton",
      "foundry",
      "agentscope",
      "plugkit",
      "redline",
      "tracecanvas",
      "casequay",
      "hold",
      "evalbench",
      "docket",
      "hitch",
    ];
    for (const id of pairs) {
      const skill = readFileSync(`catalog/public/skills/${id}/SKILL.md`, "utf8");
      const agent = readFileSync(`catalog/public/agents/${id}.html`, "utf8");
      const command = skill.split("```")[1]?.trim();
      expect(command).toBeTruthy();
      const escaped = command!.replaceAll('"', "&quot;");
      expect(agent).toContain(escaped.split("\n")[0]);
      if (id !== "docket" && id !== "hitch" && id !== "tracecanvas") {
        expect(readFileSync(`catalog/public/${id}.html`, "utf8")).toContain(escaped);
      }
    }
    expect(batonSkill.match(/Do not merge or deploy\./g)?.length).toBe(1);
    expect(benchmarks).toContain("No live model was scored.");
    expect(benchmarks).toContain("11 of 11");
    expect(readFileSync(".claude-plugin/marketplace.json", "utf8")).toContain("codebyben-skills");
    expect(canvas).toContain("/tracecanvas-assets/app.mjs");
    expect(canvas).toContain('id="scene"');
    for (const tool of tools) {
      expect(readFileSync(`catalog/public/skills/${tool}/SKILL.md`, "utf8")).toContain("## Stop");
    }
  });
});
