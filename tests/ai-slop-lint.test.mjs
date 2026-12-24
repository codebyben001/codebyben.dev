import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, test } from "node:test";
import { buildAiSlopLint } from "../scripts/build-ai-slop-lint.mjs";
import {
  parseToolJson,
  resolveBinary,
  summarizeReport,
  verifyVendor,
} from "../scripts/ai-slop-lint-lib.mjs";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const fixtures = join(repoRoot, "tests", "fixtures", "prose-check");
const wrapper = join(repoRoot, "scripts", "prose-check.mjs");

function runWrapper(args, env = {}) {
  return spawnSync(process.execPath, [wrapper, ...args], {
    cwd: repoRoot,
    encoding: "utf8",
    env: { ...process.env, ...env },
  });
}

function runBinary(args) {
  const binary = resolveBinary();
  assert.ok(binary, "pinned binary is missing");
  return spawnSync(binary, [...args, "--no-config"], { cwd: repoRoot, encoding: "utf8" });
}

function assertNoExcerptLeak(text) {
  assert.equal(text.includes("Great question"), false);
  assert.equal(text.includes("comprehensive breakdown"), false);
  assert.equal(/"excerpt"\s*:/.test(text), false);
  assert.equal(text.includes("$schema"), false);
}

describe("ai-slop-lint pin and advisory wrapper", () => {
  test("vendored source matches the reviewed pin", () => {
    const verified = verifyVendor();
    assert.equal(verified.pin.commit, "5c5bec8bc8e09fdbd986ee1574060a2277d9e5b9");
    assert.equal(verified.pin.tree, "a0b31ea2ab4c0a6ea0317799bc24cc343b4a9b16");
    assert.equal(verified.files, 34);
    assert.equal(
      readFileSync(join(repoRoot, "vendor", "ai-slop-lint", "LICENSE-MIT"), "utf8").includes(
        "MIT License",
      ),
      true,
    );
    assert.equal(
      readFileSync(join(repoRoot, "vendor", "ai-slop-lint", "LICENSE-APACHE"), "utf8").includes(
        "Apache License",
      ),
      true,
    );
  });

  test("missing binary is a graceful skip", () => {
    const result = runWrapper(["check", "README.md", "--json"], {
      AI_SLOP_LINT_BIN: join(tmpdir(), "missing-ai-slop-lint-binary"),
    });
    assert.equal(result.status, 0);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.skipped, true);
    assert.equal(payload.advisory, true);
    assert.match(payload.reason, /missing/);
  });

  test("builds the pinned source and distinguishes good and bad prose", () => {
    const built = buildAiSlopLint();
    assert.equal(built.commit, "5c5bec8bc8e09fdbd986ee1574060a2277d9e5b9");
    const good = runBinary(["check", join(fixtures, "good.md"), "--profile", "readme", "--json"]);
    const bad = runBinary(["check", join(fixtures, "bad.md"), "--profile", "readme", "--json"]);
    assert.equal(good.status, 0);
    assert.equal(bad.status, 1);
    const goodReport = parseToolJson(good.stdout);
    const badReport = parseToolJson(bad.stdout);
    assert.equal(goodReport.files[0].findings.length, 0);
    assert.ok(badReport.files[0].findings.length > 0);
    assert.ok(badReport.files[0].findings.some((item) => item.id.includes("sycophantic-opener")));
    const summary = summarizeReport(badReport, "bad.md");
    assertNoExcerptLeak(summary.lines.join("\n"));
  });

  test("brief prints a local style card", () => {
    buildAiSlopLint();
    const result = runWrapper(["brief", "--profile", "readme"]);
    assert.equal(result.status, 0);
    assert.match(result.stdout, /Writing brief/);
    assert.match(result.stdout, /Preserve facts/);
  });

  test("--against keeps preserved anchors and flags lost ones", () => {
    buildAiSlopLint();
    const original = join(fixtures, "good.md");
    const preserved = runBinary([
      "check",
      join(fixtures, "revised-preserved.md"),
      "--against",
      original,
      "--profile",
      "readme",
      "--json",
    ]);
    const dropped = runBinary([
      "check",
      join(fixtures, "revised-dropped.md"),
      "--against",
      original,
      "--profile",
      "readme",
      "--json",
    ]);
    assert.equal(preserved.status, 0);
    assert.equal(dropped.status, 1);
    const preservedReport = parseToolJson(preserved.stdout);
    const droppedReport = parseToolJson(dropped.stdout);
    assert.equal(preservedReport.dropped_anchors.length, 0);
    const kinds = new Set(droppedReport.dropped_anchors.map((item) => item.kind));
    assert.equal(kinds.has("number"), true);
    assert.equal(kinds.has("code"), true);
    assert.equal(kinds.has("url"), true);
    assert.equal(kinds.has("negation"), true);
  });

  test("known --against limitations stay advisory, not proof", () => {
    buildAiSlopLint();
    const swapped = runBinary([
      "check",
      join(fixtures, "negation-swap-new.md"),
      "--against",
      join(fixtures, "negation-swap-old.md"),
      "--json",
    ]);
    const duplicate = runBinary([
      "check",
      join(fixtures, "duplicate-number-new.md"),
      "--against",
      join(fixtures, "duplicate-number-old.md"),
      "--json",
    ]);
    const contrast = runBinary([
      "check",
      join(fixtures, "contrast-unchanged.md"),
      "--against",
      join(fixtures, "contrast-unchanged.md"),
      "--json",
    ]);
    const swappedReport = parseToolJson(swapped.stdout);
    const duplicateReport = parseToolJson(duplicate.stdout);
    const contrastReport = parseToolJson(contrast.stdout);
    assert.equal(
      swappedReport.dropped_anchors.some((item) => item.kind === "negation"),
      false,
    );
    assert.equal(
      duplicateReport.dropped_anchors.some((item) => item.kind === "number"),
      false,
    );
    assert.equal(
      contrastReport.dropped_anchors.some((item) => item.kind === "negation"),
      true,
    );
  });

  test("wrapper stays advisory, refuses unsafe inputs, and sanitizes logs", () => {
    buildAiSlopLint();
    const readme = runWrapper(["check", "README.md", "--json"]);
    assert.equal(readme.status, 0);
    const payload = JSON.parse(readme.stdout);
    assert.equal(payload.advisory, true);
    assertNoExcerptLeak(readme.stdout + readme.stderr);

    const fixture = runWrapper(["check", join(fixtures, "bad.md")]);
    assert.equal(fixture.status, 2);

    const generated = runWrapper(["check", "catalog/public/skills/codebyben/SKILL.md"]);
    assert.equal(generated.status, 2);

    const html = runWrapper(["check", "catalog/public/plugin.html"]);
    assert.equal(html.status, 2);

    const config = runWrapper(["check", "README.md", "--config", join(fixtures, "scoped.toml")]);
    assert.equal(config.status, 2);

    const pack = runWrapper([
      "check",
      "README.md",
      "--pack",
      "vendor/ai-slop-lint/crates/core/packs/core.toml",
    ]);
    assert.equal(pack.status, 2);
  });

  test("malformed JSON and exit 2 are tool failures", () => {
    const malformed = join(fixtures, "fake-malformed.mjs");
    const exit2 = join(fixtures, "fake-exit2.mjs");
    chmodSync(malformed, 0o755);
    const malformedBin = join(tmpdir(), "ai-slop-lint-malformed");
    const exit2Bin = join(tmpdir(), "ai-slop-lint-exit2");
    writeFileSync(malformedBin, `#!/usr/bin/env node\nimport ${JSON.stringify(malformed)};\n`);
    writeFileSync(exit2Bin, `#!/usr/bin/env node\nimport ${JSON.stringify(exit2)};\n`);
    chmodSync(malformedBin, 0o755);
    chmodSync(exit2Bin, 0o755);
    const badJson = runWrapper(["check", "README.md", "--json"], {
      AI_SLOP_LINT_BIN: malformedBin,
    });
    const usage = runWrapper(["check", "README.md", "--json"], { AI_SLOP_LINT_BIN: exit2Bin });
    assert.equal(badJson.status, 2);
    assert.equal(usage.status, 2);
    assert.match(badJson.stdout, /malformed JSON/);
  });

  test("wrapper source does not send prose over the network", () => {
    const source = readFileSync(wrapper, "utf8");
    assert.equal(/\bfetch\(|https?:\/\/|net\.|http\.request/.test(source), false);
    assert.equal(source.includes("--pack"), true);
    assert.equal(source.includes("init"), true);
  });
});
