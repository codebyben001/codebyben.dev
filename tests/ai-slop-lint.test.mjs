import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  linkSync,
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
  MAX_PROSE_BYTES,
  assertNoSymlinkComponents,
  assertNoUntrustedCargoConfig,
  binaryPath,
  cacheRoot,
  createIsolatedBuildDirs,
  parseToolJson,
  pathsFor,
  removeIsolatedBuildDirs,
  resolveAgainstSnapshot,
  resolveBinary,
  resolvePublicProse,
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
  assert.equal(text.includes("::warning::"), false);
  assert.equal(text.includes("::error::"), false);
}

function writeFakeBin(dir, name, body) {
  const path = join(dir, name);
  writeFileSync(path, `#!/usr/bin/env node\n${body}\n`);
  chmodSync(path, 0o755);
  return path;
}

function sampleFinding(overrides = {}) {
  return {
    id: "core/sycophantic-opener",
    family: "residue",
    pack: "core",
    severity: "error",
    action: "cut",
    span: [0, 14],
    line: 1,
    col: 1,
    col_utf16: 1,
    excerpt: "Great question",
    why: "Empty praise.",
    guidance: "Delete it.",
    ...overrides,
  };
}

function sampleCheck(overrides = {}) {
  const findings = overrides.findings ?? [sampleFinding()];
  const summary = { error: 0, warn: 0, advise: 0 };
  for (const finding of findings) summary[finding.severity] += 1;
  return {
    schema: 1,
    files: [
      {
        file: overrides.file ?? "README.md",
        profile: overrides.profile ?? "readme",
        words: 12,
        sentences: 2,
        total: findings.length,
        omitted: 0,
        summary,
        findings,
      },
    ],
  };
}

function sampleRevision(overrides = {}) {
  return {
    schema: 1,
    file: overrides.file ?? "README.md",
    profile: overrides.profile ?? "readme",
    old_total: overrides.old_total ?? 1,
    new_total: overrides.new_total ?? 0,
    resolved: overrides.resolved ?? ["core/sycophantic-opener"],
    introduced: overrides.introduced ?? [],
    dropped_anchors: overrides.dropped_anchors ?? [],
    remaining: overrides.remaining ?? [],
  };
}

function parseCheck(payload, extra = {}) {
  return parseToolJson(JSON.stringify(payload), {
    mode: "check",
    expectedPath: extra.expectedPath ?? "README.md",
    expectedProfile: extra.expectedProfile ?? "readme",
    exitStatus: extra.exitStatus,
  });
}

function makeTempRoot(prefix) {
  const root = mkdtempSync(join(tmpdir(), prefix));
  writeFileSync(join(root, "README.md"), "Safe draft.\n");
  return root;
}

function ensureBuilt() {
  if (!resolveBinary()) return buildAiSlopLint();
  return { binaryPath, commit: "5c5bec8bc8e09fdbd986ee1574060a2277d9e5b9" };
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
    const good = runBinary([
      "check",
      join(fixtures, "good.md"),
      "--profile",
      "readme",
      "--fail-on",
      "advise",
      "--json",
    ]);
    const bad = runBinary([
      "check",
      join(fixtures, "bad.md"),
      "--profile",
      "readme",
      "--fail-on",
      "advise",
      "--json",
    ]);
    assert.equal(good.status, 0);
    assert.equal(bad.status, 1);
    const goodReport = parseToolJson(good.stdout, {
      mode: "check",
      expectedPath: join(fixtures, "good.md"),
      expectedProfile: "readme",
      exitStatus: good.status,
    });
    const badReport = parseToolJson(bad.stdout, {
      mode: "check",
      expectedPath: join(fixtures, "bad.md"),
      expectedProfile: "readme",
      exitStatus: bad.status,
    });
    assert.equal(goodReport.files[0].findings.length, 0);
    assert.ok(badReport.files[0].findings.length > 0);
    assert.ok(badReport.files[0].findings.some((item) => item.id.includes("sycophantic-opener")));
    const summary = summarizeReport(badReport, "bad.md");
    assertNoExcerptLeak(summary.lines.join("\n"));
  });

  test("brief prints a local style card", () => {
    ensureBuilt();
    const result = runWrapper(["brief", "--profile", "readme"]);
    assert.equal(result.status, 0);
    assert.match(result.stdout, /Writing brief/);
    assert.match(result.stdout, /Preserve facts/);
  });

  test("--against keeps preserved anchors and flags lost ones", () => {
    ensureBuilt();
    const original = join(fixtures, "good.md");
    const preserved = runBinary([
      "check",
      join(fixtures, "revised-preserved.md"),
      "--against",
      original,
      "--profile",
      "readme",
      "--fail-on",
      "advise",
      "--json",
    ]);
    const dropped = runBinary([
      "check",
      join(fixtures, "revised-dropped.md"),
      "--against",
      original,
      "--profile",
      "readme",
      "--fail-on",
      "advise",
      "--json",
    ]);
    assert.equal(preserved.status, 0);
    assert.equal(dropped.status, 1);
    const preservedReport = parseToolJson(preserved.stdout, {
      mode: "revision",
      expectedPath: join(fixtures, "revised-preserved.md"),
      expectedProfile: "readme",
      exitStatus: preserved.status,
    });
    const droppedReport = parseToolJson(dropped.stdout, {
      mode: "revision",
      expectedPath: join(fixtures, "revised-dropped.md"),
      expectedProfile: "readme",
      exitStatus: dropped.status,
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
    ensureBuilt();
    const swapped = runBinary([
      "check",
      join(fixtures, "negation-swap-new.md"),
      "--against",
      join(fixtures, "negation-swap-old.md"),
      "--profile",
      "readme",
      "--fail-on",
      "advise",
      "--json",
    ]);
    const duplicate = runBinary([
      "check",
      join(fixtures, "duplicate-number-new.md"),
      "--against",
      join(fixtures, "duplicate-number-old.md"),
      "--profile",
      "readme",
      "--fail-on",
      "advise",
      "--json",
    ]);
    const contrast = runBinary([
      "check",
      join(fixtures, "contrast-unchanged.md"),
      "--against",
      join(fixtures, "contrast-unchanged.md"),
      "--profile",
      "readme",
      "--fail-on",
      "advise",
      "--json",
    ]);
    const swappedReport = parseToolJson(swapped.stdout, {
      mode: "revision",
      expectedPath: join(fixtures, "negation-swap-new.md"),
      expectedProfile: "readme",
      exitStatus: swapped.status,
    });
    const duplicateReport = parseToolJson(duplicate.stdout, {
      mode: "revision",
      expectedPath: join(fixtures, "duplicate-number-new.md"),
      expectedProfile: "readme",
      exitStatus: duplicate.status,
    });
    const contrastReport = parseToolJson(contrast.stdout, {
      mode: "revision",
      expectedPath: join(fixtures, "contrast-unchanged.md"),
      expectedProfile: "readme",
      exitStatus: contrast.status,
    });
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
    ensureBuilt();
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
        'process.stderr.write("usage error\\n::warning::SYNTHETIC\\n"); process.exit(2);',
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
      assert.equal((capture.stdout + capture.stderr).includes("::warning::SYNTHETIC"), false);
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
    const root = makeTempRoot("ai-slop-lint-snap-");
    const paths = pathsFor(root);
    const callerDraft = join(paths.snapshotRoot, "CALLER.md");
    const sentinel = join(root, "sentinel.md");
    try {
      mkdirSync(paths.snapshotRoot, { recursive: true });
      writeFileSync(callerDraft, "Caller draft stays.\n");
      writeFileSync(sentinel, "Sentinel stays.\n");
      const realAgainst = join(paths.cacheRoot, "against-real");
      mkdirSync(realAgainst, { recursive: true });
      writeFileSync(join(realAgainst, "README.md"), "Earlier draft.\n");
      rmSync(paths.snapshotRoot, { recursive: true, force: true });
      mkdirSync(paths.snapshotRoot, { recursive: true });
      writeFileSync(callerDraft, "Caller draft stays.\n");
      symlinkSync(realAgainst, join(paths.snapshotRoot, "linked"));
      assert.throws(
        () => resolveAgainstSnapshot(".cache/ai-slop-lint/against/linked/README.md", root),
        /symlink refused|against snapshot/,
      );
      const link = join(paths.snapshotRoot, "README.md");
      symlinkSync(sentinel, link);
      assert.throws(() => resolveAgainstSnapshot(link, root), /symlink refused/);
      assert.equal(readFileSync(callerDraft, "utf8"), "Caller draft stays.\n");
      assert.equal(readFileSync(sentinel, "utf8"), "Sentinel stays.\n");
      assert.equal(readFileSync(join(realAgainst, "README.md"), "utf8"), "Earlier draft.\n");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("build refuses a symlinked cache binary and keeps an exclusive file", () => {
    buildAiSlopLint();
    const backup = readFileSync(binaryPath);
    const sentinel = join(repoRoot, "README.md");
    const before = readFileSync(sentinel);
    rmSync(binaryPath, { force: true });
    symlinkSync(sentinel, binaryPath);
    try {
      assert.throws(
        () => buildAiSlopLint(),
        /symlink refused|unsafe overwrite|not a regular|not a file/,
      );
      assert.equal(readFileSync(sentinel, "utf8"), before.toString("utf8"));
      assert.equal(lstatSync(binaryPath).isSymbolicLink(), true);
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
        parseCheck(
          sampleCheck({
            findings: [sampleFinding({ id: "core/sycophantic-opener\n::error::pwn" })],
          }),
        ),
      /malformed JSON/,
    );
    assert.throws(
      () => parseCheck(sampleCheck({ findings: [sampleFinding({ id: "evil/rule" })] })),
      /malformed JSON/,
    );
    ensureBuilt();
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
    ensureBuilt();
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

describe("Dot HOLD consolidated fixes", () => {
  test("fresh isolated build ignores cached repo and ancestor cargo config", () => {
    const isolated = createIsolatedBuildDirs();
    try {
      writeFileSync(
        join(isolated.cargoHome, "config.toml"),
        '[build]\nrustflags = ["--cfg", "pwn"]\n',
      );
      assert.throws(
        () => assertNoUntrustedCargoConfig(isolated.root, isolated.cargoHome),
        /untrusted cargo config refused/,
      );
    } finally {
      removeIsolatedBuildDirs(isolated);
    }
    const ancestor = mkdtempSync(join(tmpdir(), "ai-slop-lint-ancestor-"));
    try {
      mkdirSync(join(ancestor, ".cargo"));
      writeFileSync(join(ancestor, ".cargo", "config.toml"), '[build]\ntarget-dir = "pwn"\n');
      const nested = join(ancestor, "cwd");
      mkdirSync(nested);
      mkdirSync(join(nested, "cargo-home"));
      assert.throws(
        () => assertNoUntrustedCargoConfig(nested, join(nested, "cargo-home")),
        /untrusted cargo config refused/,
      );
    } finally {
      rmSync(ancestor, { recursive: true, force: true });
    }
    mkdirSync(join(cacheRoot, "cargo-home"), { recursive: true });
    const cachedConfig = join(cacheRoot, "cargo-home", "config.toml");
    const previous = existsSync(cachedConfig) ? readFileSync(cachedConfig) : null;
    writeFileSync(cachedConfig, '[build]\nrustflags = ["--cfg", "cached_pwn"]\n');
    try {
      const built = buildAiSlopLint();
      assert.equal(built.commit, "5c5bec8bc8e09fdbd986ee1574060a2277d9e5b9");
      assert.equal(readFileSync(cachedConfig, "utf8").includes("cached_pwn"), true);
    } finally {
      if (previous) writeFileSync(cachedConfig, previous);
      else rmSync(cachedConfig, { force: true });
    }
    const repoConfigDir = join(repoRoot, ".cargo");
    const repoConfig = join(repoConfigDir, "config.toml");
    const hadRepoCargo = existsSync(repoConfigDir);
    mkdirSync(repoConfigDir, { recursive: true });
    writeFileSync(repoConfig, '[build]\nrustflags = ["--cfg", "repo_pwn"]\n');
    try {
      const built = buildAiSlopLint();
      assert.equal(lstatSync(built.binaryPath).isFile(), true);
    } finally {
      rmSync(repoConfig, { force: true });
      if (!hadRepoCargo) rmSync(repoConfigDir, { recursive: true, force: true });
    }
  });

  test("rebuild preserves nested target and generated-file sentinels", () => {
    const nested = join(cacheRoot, "target", "release");
    mkdirSync(nested, { recursive: true });
    const generated = join(cacheRoot, "target", "release", "generated-sentinel");
    const nestedBin = join(
      nested,
      process.platform === "win32" ? "ai-slop-lint.exe" : "ai-slop-lint",
    );
    const sentinel = join(repoRoot, "README.md");
    writeFileSync(generated, "generated stays\n");
    if (existsSync(nestedBin)) rmSync(nestedBin, { force: true });
    symlinkSync(sentinel, nestedBin);
    const before = readFileSync(sentinel);
    try {
      buildAiSlopLint();
      assert.equal(readFileSync(generated, "utf8"), "generated stays\n");
      assert.equal(lstatSync(nestedBin).isSymbolicLink(), true);
      assert.equal(readFileSync(sentinel).equals(before), true);
    } finally {
      rmSync(nestedBin, { force: true });
      rmSync(generated, { force: true });
    }
  });

  test("hardlinked cache binary is preserved", () => {
    buildAiSlopLint();
    const backup = readFileSync(binaryPath);
    const twin = join(cacheRoot, "bin", "ai-slop-lint.twin");
    rmSync(twin, { force: true });
    linkSync(binaryPath, twin);
    try {
      assert.throws(() => buildAiSlopLint(), /hardlink refused|unsafe overwrite/);
      assert.equal(lstatSync(binaryPath).nlink, 2);
      assert.equal(readFileSync(twin).equals(backup), true);
    } finally {
      rmSync(twin, { force: true });
      writeFileSync(binaryPath, backup);
      chmodSync(binaryPath, 0o755);
    }
    buildAiSlopLint();
  });

  test("strict schema accepts real CLI absolute paths and rejects bad reports", () => {
    ensureBuilt();
    const absolute = join(repoRoot, "README.md");
    const ran = runBinary([
      "check",
      absolute,
      "--profile",
      "readme",
      "--fail-on",
      "advise",
      "--json",
    ]);
    const report = parseToolJson(ran.stdout, {
      mode: "check",
      expectedPath: absolute,
      expectedProfile: "readme",
      exitStatus: ran.status,
    });
    assert.equal(report.kind, "check");
    const wrapper = runWrapper(["check", "README.md", "--json"]);
    assert.equal(wrapper.status, 0);

    const badReports = [
      { ...sampleCheck(), schema: 2 },
      { schema: 1, files: sampleCheck().files, dropped_anchors: [] },
      sampleCheck({ file: "README.md.bak" }),
      sampleCheck({ profile: "agent" }),
      sampleCheck({ findings: [sampleFinding({ line: 0 })] }),
      sampleCheck({ findings: [sampleFinding({ col: -1 })] }),
      sampleCheck({ findings: [sampleFinding({ span: [4, 1] })] }),
      sampleCheck({ findings: [sampleFinding({ severity: "notice" })] }),
      (() => {
        const payload = sampleCheck();
        payload.files[0].summary.error = 0;
        return payload;
      })(),
      (() => {
        const payload = sampleCheck();
        payload.files[0].total = 9;
        return payload;
      })(),
      (() => {
        const payload = sampleCheck();
        payload.files[0].omitted = 1;
        return payload;
      })(),
      sampleRevision({
        remaining: [sampleFinding()],
        introduced: [sampleFinding({ line: 2 })],
        new_total: 1,
      }),
      sampleRevision({ remaining: [sampleFinding()], introduced: [], new_total: 0 }),
      sampleRevision({
        resolved: ["core/sycophantic-opener"],
        remaining: [sampleFinding()],
        new_total: 1,
      }),
    ];
    for (const payload of badReports) {
      const mode =
        Object.hasOwn(payload, "files") && !Object.hasOwn(payload, "remaining")
          ? "check"
          : Object.hasOwn(payload, "remaining")
            ? "revision"
            : "check";
      assert.throws(
        () =>
          parseToolJson(JSON.stringify(payload), {
            mode,
            expectedPath: "README.md",
            expectedProfile: "readme",
          }),
        /malformed JSON/,
      );
    }
    assert.throws(() => parseCheck(sampleCheck(), { exitStatus: 0 }), /exit status does not match/);
    assert.throws(
      () =>
        parseToolJson(JSON.stringify(sampleRevision()), {
          mode: "check",
          expectedPath: "README.md",
          expectedProfile: "readme",
        }),
      /malformed JSON/,
    );
  });

  test("error commands stay sanitized and never emit workflow annotations", () => {
    const injected = runWrapper(["check", "README.md\n::warning::SYNTHETIC"]);
    assert.equal(injected.status, 2);
    assert.equal((injected.stdout + injected.stderr).includes("::warning::SYNTHETIC"), false);
    assert.equal((injected.stdout + injected.stderr).includes("README.md\n"), false);

    const unknown = runWrapper(["explode\n::warning::SYNTHETIC"]);
    assert.equal(unknown.status, 2);
    assert.equal((unknown.stdout + unknown.stderr).includes("::warning::SYNTHETIC"), false);

    const missing = runWrapper(["check", "no-such\n::warning::SYNTHETIC.md", "--json"]);
    assert.equal(missing.status, 2);
    const payload = JSON.parse(missing.stdout);
    assert.equal(payload.failed, true);
    assert.equal(typeof payload.findingCount, "undefined");
    assert.equal(missing.stdout.includes("::warning::SYNTHETIC"), false);
    assert.equal(missing.stderr.includes("::warning::SYNTHETIC"), false);

    const option = runWrapper(["check", "README.md", "--limit", "0"]);
    assert.equal(option.status, 2);
    assertNoExcerptLeak(option.stdout + option.stderr);
  });

  test("oversize inputs fail closed with no partial counts", () => {
    ensureBuilt();
    const root = makeTempRoot("ai-slop-lint-cap-");
    try {
      writeFileSync(join(root, "README.md"), `${"a".repeat(MAX_PROSE_BYTES + 1)}\n`);
      assert.throws(() => resolvePublicProse("README.md", root), /input exceeds size cap/);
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
          runProseCheck(["check", "README.md", "--json"], {
            binary: resolveBinary(),
            root,
          }),
          2,
        );
      } finally {
        process.stdout.write = originalOut;
        process.stderr.write = originalErr;
      }
      const payload = JSON.parse(capture.stdout);
      assert.equal(payload.failed, true);
      assert.equal(payload.reason, "input exceeds size cap");
      assert.equal(Object.hasOwn(payload, "findingCount"), false);
      assert.equal(capture.stdout.includes("finding(s)"), false);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("vendor verifier rejects executable tracked modes", () => {
    const target = join(repoRoot, "vendor", "ai-slop-lint", "README.md");
    const before = lstatSync(target).mode;
    try {
      chmodSync(target, 0o755);
      assert.throws(() => verifyVendor(), /vendored source drifted/);
    } finally {
      chmodSync(target, before & 0o777);
    }
    const verified = verifyVendor();
    assert.equal(verified.files, 34);
  });

  test("caller cache drafts survive snapshot refusal", () => {
    mkdirSync(snapshotRoot, { recursive: true });
    const draft = join(snapshotRoot, "KEEP-DRAFT.md");
    const beforeExists = existsSync(draft);
    const before = beforeExists ? readFileSync(draft) : null;
    writeFileSync(draft, "keep this caller draft\n");
    try {
      const result = runWrapper([
        "check",
        "README.md",
        "--against",
        ".cache/ai-slop-lint/against/missing.md",
      ]);
      assert.equal(result.status, 2);
      assert.equal(readFileSync(draft, "utf8"), "keep this caller draft\n");
    } finally {
      if (before) writeFileSync(draft, before);
      else rmSync(draft, { force: true });
    }
  });
});
