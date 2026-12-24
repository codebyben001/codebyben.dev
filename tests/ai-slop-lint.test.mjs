import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, test } from "node:test";
import { buildAiSlopLint } from "../scripts/build-ai-slop-lint.mjs";
import { runProseCheck } from "../scripts/prose-check.mjs";
import {
  assertNoSymlinkComponents,
  binaryPath,
  cacheRoot,
  parseToolJson,
  resolveBinary,
  snapshotRoot,
  summarizeReport,
  verifyVendor,
} from "../scripts/ai-slop-lint-lib.mjs";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const fixtures = join(repoRoot, "tests", "fixtures", "prose-check");
const wrapper = join(repoRoot, "scripts", "prose-check.mjs");

function runWrapper(args, env = {}, script = wrapper) {
  return spawnSync(process.execPath, [script, ...args], {
    cwd: repoRoot,
    encoding: "utf8",
    env: { ...process.env, ...env },
  });
}

function runBinary(args) {
  const binary = resolveBinary();
  assert.ok(binary, "pinned binary is missing");
  return spawnSync(binary, [...args, "--no-config", "--limit", "0"], {
    cwd: repoRoot,
    encoding: "utf8",
  });
}

function assertNoExcerptLeak(text) {
  assert.equal(text.includes("Great question"), false);
  assert.equal(text.includes("comprehensive breakdown"), false);
  assert.equal(/"excerpt"\s*:/.test(text), false);
  assert.equal(text.includes("$schema"), false);
}

function writeFakeBin(dir, name, body) {
  const path = join(dir, name);
  writeFileSync(path, `#!/usr/bin/env node\n${body}\n`);
  chmodSync(path, 0o755);
  return path;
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
    const capture = { stdout: "" };
    const originalOut = process.stdout.write.bind(process.stdout);
    process.stdout.write = (chunk) => {
      capture.stdout += chunk;
      return true;
    };
    try {
      assert.equal(runProseCheck(["check", "README.md", "--json"], { binary: null }), 0);
    } finally {
      process.stdout.write = originalOut;
    }
    const payload = JSON.parse(capture.stdout);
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
    const goodReport = parseToolJson(good.stdout, {
      mode: "check",
      expectedPath: join(fixtures, "good.md"),
    });
    const badReport = parseToolJson(bad.stdout, {
      mode: "check",
      expectedPath: join(fixtures, "bad.md"),
    });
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
    const preservedReport = parseToolJson(preserved.stdout, {
      mode: "revision",
      expectedPath: join(fixtures, "revised-preserved.md"),
    });
    const droppedReport = parseToolJson(dropped.stdout, {
      mode: "revision",
      expectedPath: join(fixtures, "revised-dropped.md"),
    });
    assert.equal(preservedReport.dropped_anchors.length, 0);
    const kinds = new Set(droppedReport.dropped_anchors.map((item) => item.kind));
    assert.equal(kinds.has("number"), true);
    assert.equal(kinds.has("code"), true);
    assert.equal(kinds.has("url"), true);
    assert.equal(kinds.has("negation"), true);
    const summary = summarizeReport(droppedReport, "README.md");
    assert.equal(summary.findingCount, droppedReport.remaining.length);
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
    const swappedReport = parseToolJson(swapped.stdout, { mode: "revision" });
    const duplicateReport = parseToolJson(duplicate.stdout, { mode: "revision" });
    const contrastReport = parseToolJson(contrast.stdout, { mode: "revision" });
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

    const installed = runWrapper(["check", "skills/codebyben/SKILL.md"]);
    assert.equal(installed.status, 2);

    const config = runWrapper(["check", "README.md", "--config", "ai-slop-lint.toml"]);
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
    const dir = mkdtempSync(join(tmpdir(), "ai-slop-lint-fake-"));
    try {
      const malformedBin = writeFakeBin(
        dir,
        "malformed",
        'process.stdout.write("not-json\\n"); process.exit(1);',
      );
      const exit2Bin = writeFakeBin(
        dir,
        "exit2",
        'process.stderr.write("usage error\\n"); process.exit(2);',
      );
      const briefFail = writeFakeBin(
        dir,
        "brief-fail",
        'process.stdout.write("LEAKED BRIEF OUTPUT\\n"); process.exit(1);',
      );
      const capture = { stdout: "", stderr: "" };
      const originalOut = process.stdout.write.bind(process.stdout);
      const originalErr = process.stderr.write.bind(process.stderr);
      process.stdout.write = (chunk) => {
        capture.stdout += chunk;
        return true;
      };
      process.stderr.write = (chunk) => {
        capture.stderr += chunk;
        return true;
      };
      try {
        assert.equal(
          runProseCheck(["check", "README.md", "--json"], { testBinary: malformedBin }),
          2,
        );
        assert.equal(runProseCheck(["check", "README.md", "--json"], { testBinary: exit2Bin }), 2);
        assert.equal(runProseCheck(["brief", "--profile", "readme"], { testBinary: briefFail }), 2);
      } finally {
        process.stdout.write = originalOut;
        process.stderr.write = originalErr;
      }
      assert.match(capture.stdout, /malformed JSON/);
      assert.equal(capture.stdout.includes("LEAKED BRIEF OUTPUT"), false);
      assert.equal(capture.stderr.includes("LEAKED BRIEF OUTPUT"), false);
      assert.equal(lstatSync(join(fixtures, "fake-malformed.mjs")).mode & 0o111, 0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("wrapper source does not send prose over the network", () => {
    const source = readFileSync(wrapper, "utf8");
    assert.equal(/\bfetch\(|https?:\/\/|net\.|http\.request/.test(source), false);
    assert.equal(source.includes("--pack"), true);
    assert.equal(source.includes("init"), true);
    assert.equal(source.includes("AI_SLOP_LINT_BIN"), false);
  });
});

describe("HOLD regressions", () => {
  test("path allowlist rejects every symlink component", () => {
    const dir = mkdtempSync(join(tmpdir(), "ai-slop-lint-links-"));
    try {
      mkdirSync(join(dir, "real"));
      writeFileSync(join(dir, "real", "README.md"), "Safe draft.\n");
      symlinkSync(join(dir, "real"), join(dir, "mid"));
      assert.throws(
        () => assertNoSymlinkComponents(dir, join(dir, "mid", "README.md")),
        /symlink refused/,
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("path allowlist rejects intermediate and snapshot symlinks", () => {
    mkdirSync(cacheRoot, { recursive: true });
    rmSync(snapshotRoot, { recursive: true, force: true });
    const realAgainst = join(cacheRoot, "against-real");
    mkdirSync(realAgainst, { recursive: true });
    writeFileSync(join(realAgainst, "README.md"), "Earlier draft.\n");
    symlinkSync(realAgainst, snapshotRoot);
    try {
      const viaRoot = runWrapper([
        "check",
        "README.md",
        "--against",
        ".cache/ai-slop-lint/against/README.md",
      ]);
      assert.equal(viaRoot.status, 2);
    } finally {
      rmSync(snapshotRoot, { force: true });
      mkdirSync(snapshotRoot, { recursive: true });
    }
    const link = join(snapshotRoot, "README.md");
    symlinkSync(join(repoRoot, "README.md"), link);
    try {
      const viaLink = runWrapper(["check", "README.md", "--against", link]);
      assert.equal(viaLink.status, 2);
    } finally {
      rmSync(link, { force: true });
      rmSync(realAgainst, { recursive: true, force: true });
    }
  });

  test("build refuses a symlinked cache binary and keeps an exclusive file", () => {
    buildAiSlopLint();
    const backup = readFileSync(binaryPath);
    rmSync(binaryPath, { force: true });
    symlinkSync(join(repoRoot, "README.md"), binaryPath);
    try {
      assert.throws(() => buildAiSlopLint(), /symlink refused|unsafe overwrite|not a regular/);
    } finally {
      rmSync(binaryPath, { force: true });
      writeFileSync(binaryPath, backup);
    }
    const rebuilt = buildAiSlopLint();
    const stat = lstatSync(rebuilt.binaryPath);
    assert.equal(stat.isSymbolicLink(), false);
    assert.equal(stat.nlink, 1);
  });

  test("strict JSON rejects injection, unknown rules, and production env bypass", () => {
    assert.throws(
      () =>
        parseToolJson(
          JSON.stringify({
            schema: 1,
            files: [
              {
                file: "README.md",
                total: 1,
                omitted: 0,
                findings: [
                  {
                    id: "core/sycophantic-opener\n::error::pwn",
                    severity: "error",
                    line: 1,
                    col: 1,
                  },
                ],
              },
            ],
          }),
          { mode: "check", expectedPath: "README.md" },
        ),
      /safe log token|built-in rule/,
    );
    assert.throws(
      () =>
        parseToolJson(
          JSON.stringify({
            schema: 1,
            files: [
              {
                file: "README.md",
                total: 1,
                omitted: 0,
                findings: [{ id: "evil/rule", severity: "error", line: 1, col: 1 }],
              },
            ],
          }),
          { mode: "check", expectedPath: "README.md" },
        ),
      /built-in rule/,
    );
    buildAiSlopLint();
    const dir = mkdtempSync(join(tmpdir(), "ai-slop-lint-bypass-"));
    try {
      const fake = writeFakeBin(
        dir,
        "bypass",
        'process.stdout.write("not-json\\n"); process.exit(1);',
      );
      const bypass = runWrapper(["check", "README.md", "--json"], { AI_SLOP_LINT_BIN: fake });
      assert.equal(bypass.status, 0);
      assert.equal(bypass.stdout.includes("malformed JSON"), false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("tracked fake fixtures stay non-executable", () => {
    assert.equal(lstatSync(join(fixtures, "fake-malformed.mjs")).isFile(), true);
    assert.equal(lstatSync(join(fixtures, "fake-malformed.mjs")).mode & 0o111, 0);
    assert.equal(lstatSync(join(fixtures, "fake-exit2.mjs")).mode & 0o111, 0);
  });

  test("CLI entry runs through a symlinked absolute path", () => {
    buildAiSlopLint();
    const dir = mkdtempSync(join(tmpdir(), "ai-slop-lint-entry-"));
    const link = join(dir, "prose-check.mjs");
    try {
      symlinkSync(wrapper, link);
      const result = runWrapper(["check", "README.md"], {}, link);
      assert.equal(result.status, 0);
      assert.match(result.stdout, /prose-check README\.md:/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
