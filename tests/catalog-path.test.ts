import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

function sha256(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function zipBytesMatch(left: Buffer, right: Buffer): boolean {
  return left.equals(right) && sha256(left) === sha256(right);
}

function exportCanonicalZip(parent: string): Buffer {
  const destination = join(parent, "export");
  execFileSync(process.execPath, ["scripts/export-skill.mjs", "--out", destination]);
  return readFileSync(join(destination, "codebyben.zip"));
}

function zipWithExtraMember(source: Buffer, destination: string): Buffer {
  writeFileSync(destination, source);
  execFileSync("python3", [
    "-c",
    "import sys, zipfile\nwith zipfile.ZipFile(sys.argv[1], 'a') as archive:\n    archive.writestr('codebyben/stale.txt', 'stale')\n",
    destination,
  ]);
  return readFileSync(destination);
}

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
    expect(page).toContain(
      "The checkpoint is stale. The migration stays blocked until a person reviews fresh evidence.",
    );
    expect(page).toContain("Compare saved baseline and candidate results for the same tasks.");
    expect(page).toContain("The migration stopped at the gate, so staging QA was skipped.");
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
    expect(home).toContain("Example · Migration handoff");
    expect(home).toContain(
      "+  return Boolean(event.id) &amp;&amp; (event.schemaVersion === 1 || event.schemaVersion === 2)",
    );
    expect(home).toContain(
      "A person reviews the evidence and decides whether to release the change.",
    );
    expect(home).toContain('href="/plugin"');
    expect(home).toContain("json-pointer");
    expect(home).toContain("semver-compare");
    expect(home).toContain("FIXME(foundry)");
    expect(home).toContain("force_write");
    expect(home).toContain("tsc is unavailable");
    expect(home).toContain(
      "Expand is still running. Backfill stopped because the checkpoint missed a late write.",
    );
    expect(home).toContain("The migration stays blocked because its checkpoint is stale.");
    expect(home).not.toContain("blocks backfill");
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
    expect(learnings).toContain("Comparing saved results against a baseline reveals regressions.");
    expect(learnings).toContain("informed this offline checklist.");
    expect(learnings).toContain(
      "The migration stops at the human gate because the checkpoint missed a late write.",
    );
  });

  it("keeps editorial pages concise while preserving the original definition and benchmark evidence", () => {
    for (const page of [
      "index",
      "plugin",
      "skills/index",
      "guide",
      "path",
      "steps",
      "learnings",
      "alternatives",
      "benchmarks",
      "docs/index",
      "definition",
    ]) {
      const html = readFileSync(`catalog/public/${page}.html`, "utf8");
      const prose = html.replace(/<pre\b[^>]*>[\s\S]*?<\/pre>/g, "");
      expect(prose, page).not.toMatch(
        /scripted|sample only|invented|test data|no live model was scored|do(?:es)? not install a CLI|cannot merge/i,
      );
    }
    const results = JSON.parse(readFileSync("catalog/public/benchmarks.json", "utf8"));
    expect(results).toMatchObject({ invented: true, liveModelScored: false, decision: "BLOCK" });
    const page = readFileSync("catalog/public/benchmarks.html", "utf8");
    expect(page).toContain(
      `caught ${results.pathStoppedFailures} of ${results.failureCases} and let all ${results.controlsHeld} of ${results.controlCases} controls through`,
    );
    expect(page.match(/excludes live model evaluation/g)).toHaveLength(1);
    const yaml = readFileSync("catalog/public/definition.yaml", "utf8");
    expect(readFileSync("catalog/public/definition.html", "utf8")).toContain(
      yaml
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;"),
    );
  });

  it("publishes the element list, the skills stack, and the TraceCanvas app", () => {
    const elements = readFileSync("catalog/public/elements.txt", "utf8");
    const skill = readFileSync("catalog/public/skills/release-path/SKILL.md", "utf8");
    const plugin = readFileSync("catalog/public/skills/plugin.json", "utf8");
    const canvas = readFileSync("catalog/public/tracecanvas.html", "utf8");
    expect(elements).toContain("definition");
    expect(elements).toContain("stage");
    expect(elements).toContain("rail");
    expect(elements).toContain("The agent instructions for the six CodeByBen jobs.");
    expect(elements).toContain(
      "The installable package that adds one CodeByBen skill with six jobs.",
    );
    expect(elements).not.toContain("release-path skill");
    expect(skill).toContain("Job: Verify");
    expect(plugin).toContain("codebyben-skills");
    expect(plugin).toContain("/skills/codebyben/SKILL.md");
    expect(plugin).not.toContain("/skills/start/SKILL.md");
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
    expect(start).toContain("Legacy migration pointer: start");
    expect(start).toContain("Job: entry and permissions");
    expect(start).not.toContain("disable-model-invocation");
    expect(next).toContain("Legacy migration pointer: next");
    expect(next).toContain("Job: entry and permissions");
    expect(next).not.toMatch(/^---/);
    expect(pluginPage).toContain("claude plugin marketplace add codebyben001/codebyben.dev");
    expect(pluginPage).toContain("claude plugin install codebyben-skills@codebyben");
    expect(pluginPage).toContain("codex plugin marketplace add codebyben001/codebyben.dev");
    expect(pluginPage).toContain("codex plugin add codebyben-skills@codebyben");
    expect(pluginPage).toContain('href="/codebyben.zip"');
    expect(readFileSync("catalog/public/codebyben.zip").subarray(0, 2).toString()).toBe("PK");
    expect(pluginPage).toContain("With Node.js 22.20+, install Review 2.0.0 in your project:");
    const stableInstall =
      "npx skills add https://codebyben.dev/review/versions/2.0.0 --skill codebyben";
    const previewInstall =
      "npx skills add https://codebyben.dev/review/versions/2.1.0-preview.3 --skill codebyben";
    expect(pluginPage).toContain(stableInstall);
    expect(pluginPage).toContain(
      "Use the full Review URL. The bare domain installs Factory instead.",
    );
    expect(pluginPage).toContain("Or opt into Review 2.1.0-preview.3 in your project:");
    expect(pluginPage.indexOf(stableInstall)).toBeLessThan(pluginPage.indexOf(previewInstall));
    expect(pluginPage).toContain(
      "npx skills add https://codebyben.dev/review/versions/2.1.0-preview.3 --skill codebyben",
    );
    expect(pluginPage).toContain(
      "Each Inspect event must cite evidence. Verify passes require linked evidence; Compare labels must match paired verdicts, and regressions must block. Older records may need correction.",
    );
    expect(pluginPage).toContain(
      '<details class="more"><summary>Earlier pinned installs</summary>',
    );
    for (const version of ["2.0.1", "2.1.0-preview.1", "2.1.0-preview.2"]) {
      expect(pluginPage).toContain(
        `npx skills add https://codebyben.dev/review/versions/${version} --skill codebyben`,
      );
    }
    expect(pluginPage).toContain('href="https://factory.codebyben.dev/"');
    expect(pluginPage).not.toContain("npx skills add codebyben.dev");
    expect(pluginPage).not.toContain("New installs use CodeByBen 2.0.0.");
    expect(pluginPage).toContain(
      "Marketplace and portable installs remain on 2.0.0. Start a fresh session with one enabled Review skill; save local edits before disabling an older copy.",
    );
    expect(pluginPage).toContain("Paste a diff only when workspace reads are denied.");
    expect(pluginPage).not.toContain("still install the live remote");
    expect(pluginPage).not.toContain("install v1");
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
      "Job: Review",
    );
    expect(readFileSync("catalog/public/skills/setup/SKILL.md", "utf8")).toContain(
      "Job: entry and permissions",
    );
    expect(readFileSync("catalog/public/skills/setup/SKILL.md", "utf8")).not.toContain(
      "npx skills@latest add codebyben001/factory",
    );
    expect(readFileSync("catalog/public/skills/factory/SKILL.md", "utf8")).toContain(
      "Legacy migration pointer: factory",
    );
    expect(readFileSync("catalog/public/skills/docket/SKILL.md", "utf8")).toContain(
      "Legacy migration pointer: docket",
    );
    expect(readFileSync("catalog/public/skills/hitch/SKILL.md", "utf8")).toContain(
      "Legacy migration pointer: hitch",
    );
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
    expect(guide).toContain(
      "Open review.html in the private output folder. Choose review.json from the same folder. If the viewer is unavailable, read the answer in chat.",
    );
    expect(guide).not.toContain("Choose the local JSON file");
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
      "The invented migration stays BLOCK because its checkpoint is stale.",
    );
    expect(readFileSync("catalog/public/llms.txt", "utf8")).toContain(
      "The published samples are invented and scripted. No live model was scored.",
    );
    expect(readFileSync("catalog/public/index.html", "utf8")).not.toContain(
      "https://codebyben.dev/setup-checkouts.sh",
    );
    expect(skillsIndex).toContain("/skills/codebyben/SKILL.md");
    expect(skillsIndex).not.toContain("/skills/setup/SKILL.md");
    expect(skillsIndex).not.toContain("/skills/factory/SKILL.md");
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
    expect(start).toContain("https://codebyben.dev/skills/codebyben/SKILL.md");
    expect(start).toContain("stays BLOCK because its checkpoint is stale");
    expect(start).toContain("No live model was scored");
    expect(readFileSync("catalog/public/skills/release-path/SKILL.md", "utf8")).toContain(
      "Job: Verify",
    );
    expect(readFileSync("catalog/public/skills/redline/SKILL.md", "utf8")).toContain(
      "Job: Inspect",
    );
    expect(readFileSync("catalog/public/skills/redline/SKILL.md", "utf8")).not.toContain(
      "npx redline",
    );
    expect(readFileSync("catalog/public/llms.txt", "utf8")).toContain(
      "https://codebyben.dev/skills/codebyben/SKILL.md",
    );
    expect(readFileSync("catalog/public/llms.txt", "utf8")).not.toContain(
      "npx skills@latest add codebyben001/factory",
    );
    expect(readFileSync("catalog/public/llms.txt", "utf8")).not.toContain("git clone ");
    expect(readFileSync("catalog/public/llms.txt", "utf8")).not.toContain(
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
    expect(readFileSync("catalog/public/agents/docket.html", "utf8")).toContain(
      "For new work, use Resume in CodeByBen. This page documents the historical example.",
    );
    expect(readFileSync("catalog/public/agents/hitch.html", "utf8")).toContain(
      "For new work, use Resume in CodeByBen. This page documents the historical example.",
    );
    expect(readFileSync("catalog/public/agents/docket.html", "utf8")).not.toContain(
      "The stack includes this skill.",
    );
    expect(readFileSync("catalog/public/agents/hitch.html", "utf8")).not.toContain(
      "The stack includes this skill.",
    );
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
    expect(runcard).toContain('<p class="kicker">Example</p>');
    expect(runcardSkill).toContain("Job: Verify");
    expect(runcardSkill).not.toContain("git clone");
    expect(readFileSync("catalog/public/skills/agentscope/SKILL.md", "utf8")).toContain(
      "Job: Inspect",
    );
    expect(readFileSync("catalog/public/agentscope.html", "utf8")).toContain(
      "pnpm install --frozen-lockfile",
    );
    expect(readFileSync("catalog/public/agents/agentscope.html", "utf8")).toContain("Routing note");
    expect(readFileSync("catalog/public/agents/agentscope.html", "utf8")).not.toContain(
      "git clone",
    );
    expect(readFileSync("catalog/public/skills/redline/SKILL.md", "utf8")).toContain(
      "Job: Inspect",
    );
    expect(readFileSync("catalog/public/skills/foundry/SKILL.md", "utf8")).toContain("Job: Plan");
    expect(readFileSync("catalog/public/skills/tracecanvas/SKILL.md", "utf8")).toContain(
      "Job: Review",
    );
    expect(readFileSync("catalog/public/docs/tracecanvas.html", "utf8")).toContain(
      "offline/TraceCanvas.html",
    );
    expect(readFileSync("catalog/public/docs/tracecanvas.html", "utf8")).toContain(
      '<p class="kicker">Example</p>',
    );
    expect(readFileSync("catalog/public/skills/casequay/SKILL.md", "utf8")).toContain(
      "Job: Compare",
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
      const pointer = readFileSync(`catalog/public/skills/${id}/SKILL.md`, "utf8");
      const agent = readFileSync(`catalog/public/agents/${id}.html`, "utf8");
      expect(pointer).toContain("Legacy migration pointer");
      expect(agent).toContain("Routing note");
      expect(agent).toContain("Do not merge or deploy.");
      expect(agent).toContain("A person decides production.");
      expect(agent).not.toContain("No live model was scored.");
      expect(agent).not.toContain("git clone");
    }
    expect(batonSkill).toContain("A person decides production.");
    expect(benchmarks).toContain(
      "This offline benchmark measures how the release rules handle fixed examples.",
    );
    expect(benchmarks).toContain("11 of 11");
    expect(readFileSync(".claude-plugin/marketplace.json", "utf8")).toContain("codebyben-skills");
    expect(canvas).toContain("/tracecanvas-assets/app.mjs");
    expect(canvas).toContain('id="scene"');
    for (const tool of tools) {
      expect(readFileSync(`catalog/public/skills/${tool}/SKILL.md`, "utf8")).toContain(
        "A person decides production.",
      );
    }
  });

  it("matches the tracked catalog zip to a canonical export", () => {
    const trackedPath = "catalog/public/codebyben.zip";
    const trackedBefore = readFileSync(trackedPath);
    const dir = mkdtempSync(join(tmpdir(), "codebyben-catalog-zip-"));
    try {
      const exported = exportCanonicalZip(dir);
      expect(zipBytesMatch(exported, trackedBefore)).toBe(true);
      expect(readFileSync(trackedPath).equals(trackedBefore)).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("fails the zip comparison when bytes drift or a stale member appears", () => {
    const trackedPath = "catalog/public/codebyben.zip";
    const trackedBefore = readFileSync(trackedPath);
    const dir = mkdtempSync(join(tmpdir(), "codebyben-catalog-zip-drift-"));
    try {
      const exported = exportCanonicalZip(dir);
      const mutated = Buffer.from(trackedBefore);
      mutated[mutated.length - 1] ^= 0xff;
      const extra = zipWithExtraMember(trackedBefore, join(dir, "extra.zip"));
      expect(zipBytesMatch(exported, mutated)).toBe(false);
      expect(zipBytesMatch(exported, extra)).toBe(false);
      expect(zipBytesMatch(exported, trackedBefore)).toBe(true);
      expect(readFileSync(trackedPath).equals(trackedBefore)).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
