import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  linkSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, test } from "node:test";
import { acquireSessionBinary, buildAiSlopLint } from "../scripts/build-ai-slop-lint.mjs";
import { runProseCheck } from "../scripts/prose-check.mjs";
import {
  MAX_PROSE_BYTES,
  MAX_TOOL_OUTPUT_BYTES,
  assertNoSymlinkComponents,
  assertNoUntrustedCargoConfig,
  computeGitTree,
  createIsolatedBuildDirs,
  lineColAt,
  parseToolJson,
  pathsFor,
  removeIsolatedBuildDirs,
  resolveAgainstSnapshot,
  isolatedBuildEnv,
  makeExcerpt,
  resolvePublicProse,
  resolveRust,
  summarizeReport,
  verifyVendor,
  writeExclusiveAtomic,
} from "../scripts/ai-slop-lint-lib.mjs";
import { cpSync } from "node:fs";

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
  const session = acquireSessionBinary();
  assert.ok(session?.binaryPath, "pinned binary is missing");
  return spawnSync(session.binaryPath, [...args, "--no-config", "--limit", "0"], {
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
  return acquireSessionBinary();
}

function withEnv(vars, fn) {
  const previous = {};
  for (const [key, value] of Object.entries(vars)) {
    previous[key] = Object.hasOwn(process.env, key) ? process.env[key] : undefined;
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  try {
    return fn();
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

function rustcVersionText(rustc) {
  const ran = spawnSync(rustc, ["--version"], { encoding: "utf8" });
  assert.equal(ran.status, 0);
  return ran.stdout;
}

function runRevision(nextPath, prevPath) {
  const session = acquireSessionBinary();
  const ran = spawnSync(
    session.binaryPath,
    [
      "check",
      nextPath,
      "--against",
      prevPath,
      "--profile",
      "readme",
      "--fail-on",
      "advise",
      "--limit",
      "0",
      "--json",
      "--no-config",
    ],
    { encoding: "utf8" },
  );
  const report = parseToolJson(ran.stdout, {
    mode: "revision",
    expectedPath: nextPath,
    expectedProfile: "readme",
    exitStatus: ran.status,
    source: readFileSync(nextPath),
  });
  return { ran, report, summary: summarizeReport(report, "README.md") };
}

function assertNoRawRevisionProse(text, snippets) {
  for (const snippet of snippets) {
    assert.equal(text.includes(snippet), false);
  }
  assert.equal(text.includes("verify polarity"), false);
  assert.equal(/"excerpt"\s*:/.test(text), false);
}

function writeFakeRustc(dir, version) {
  mkdirSync(dir, { recursive: true });
  writeFakeBin(
    dir,
    "rustc",
    `const args = process.argv.slice(2);
if (args.includes("--version")) {
  process.stdout.write("rustc ${version} (fake)\\n");
  process.exit(0);
}
if (args.includes("--print") && args.includes("sysroot")) {
  process.stdout.write(${JSON.stringify(dir)} + "\\n");
  process.exit(0);
}
process.exit(1);`,
  );
  writeFakeBin(
    dir,
    "cargo",
    `if (process.argv.includes("--version")) {
  process.stdout.write("cargo ${version} (fake)\\n");
  process.exit(0);
}
process.exit(1);`,
  );
}

function makeFakeRustupHome(options) {
  const root = mkdtempSync(join(tmpdir(), "ai-slop-lint-fake-rustup-"));
  const logPath = join(root, "invocations.jsonl");
  const installed = options.installed;
  const active = options.active;
  writeFileSync(logPath, "");
  for (const channel of installed) {
    writeFakeRustc(join(root, channel), channel);
  }
  writeFakeRustc(root, options.pathVersion ?? "1.83.0");
  writeFakeBin(
    root,
    "rustup",
    `const { appendFileSync } = require("node:fs");
const logPath = ${JSON.stringify(logPath)};
const installed = ${JSON.stringify(installed)};
const active = ${JSON.stringify(active)};
const toolchainDirs = ${JSON.stringify(Object.fromEntries(installed.map((channel) => [channel, join(root, channel)])))};
const args = process.argv.slice(2);
appendFileSync(logPath, JSON.stringify({ args, autoInstall: process.env.RUSTUP_AUTO_INSTALL ?? null }) + "\\n");
if (process.env.RUSTUP_AUTO_INSTALL !== "0") process.exit(99);
if (args.includes("install") || args[0] === "install" || (args[0] === "toolchain" && args[1] === "install")) {
  process.exit(98);
}
const matches = (requested) => installed.some((name) => name === requested || name.startsWith(requested + "-") || requested.startsWith(name + "-"));
if (args[0] === "toolchain" && args[1] === "list") {
  process.stdout.write(installed.map((name) => name + "-x86_64-unknown-linux-gnu").join("\\n") + "\\n");
  process.exit(0);
}
if (args[0] === "show" && args[1] === "active-toolchain") {
  process.stdout.write(active + "-x86_64-unknown-linux-gnu (default)\\n");
  process.exit(0);
}
if (args[0] === "which") {
  const toolchainFlag = args.indexOf("--toolchain");
  const requested = toolchainFlag >= 0 ? args[toolchainFlag + 1] : active;
  const command = args[args.length - 1];
  if (!matches(requested)) {
    appendFileSync(logPath, JSON.stringify({ installAttempt: requested, args }) + "\\n");
    process.exit(1);
  }
  const channel = installed.find((name) => name === requested || name.startsWith(requested + "-") || requested.startsWith(name + "-"));
  process.stdout.write(toolchainDirs[channel] + "/" + command + "\\n");
  process.exit(0);
}
process.exit(1);`,
  );
  return { root, logPath };
}

function readFakeRustupLog(logPath) {
  return readFileSync(logPath, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

function assertNoRustupInstall(logPath) {
  const entries = readFakeRustupLog(logPath);
  assert.equal(entries.length > 0, true);
  for (const entry of entries) {
    if (entry.installAttempt) {
      assert.fail("rustup auto-install was attempted");
    }
    assert.equal(entry.autoInstall, "0");
    assert.equal((entry.args ?? []).includes("install"), false);
  }
  return entries;
}

function makeDisposableRepo(prefix) {
  const root = mkdtempSync(join(tmpdir(), prefix));
  mkdirSync(join(root, "scripts"), { recursive: true });
  cpSync(
    join(repoRoot, "scripts", "ai-slop-lint.pin.json"),
    join(root, "scripts", "ai-slop-lint.pin.json"),
  );
  cpSync(
    join(repoRoot, "scripts", "ai-slop-lint.sha256"),
    join(root, "scripts", "ai-slop-lint.sha256"),
  );
  cpSync(join(repoRoot, "vendor", "ai-slop-lint"), join(root, "vendor", "ai-slop-lint"), {
    recursive: true,
  });
  writeFileSync(join(root, "README.md"), "Safe draft.\n");
  return root;
}

function callerSnapshot() {
  const entries = [];
  function walk(current) {
    if (!existsSync(current)) return;
    const stat = lstatSync(current);
    entries.push({
      path: current,
      mode: stat.mode,
      nlink: stat.nlink,
      size: stat.size,
      mtimeMs: stat.mtimeMs,
      symlink: stat.isSymbolicLink(),
    });
    if (stat.isDirectory() && !stat.isSymbolicLink()) {
      for (const name of readdirSyncSafe(current)) walk(join(current, name));
    }
  }
  walk(join(repoRoot, ".cache"));
  walk(join(repoRoot, ".cargo"));
  walk(join(repoRoot, "vendor", "ai-slop-lint", "README.md"));
  return entries;
}

function readdirSyncSafe(current) {
  return existsSync(current) ? readdirSync(current) : [];
}

function denseText(bytes, pattern = "Now delve into. ") {
  const buf = Buffer.alloc(bytes, 0x61);
  const pat = Buffer.from(pattern, "utf8");
  for (let offset = 0; offset + pat.length <= bytes; offset += pat.length) {
    pat.copy(buf, offset);
  }
  return buf.toString("utf8");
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
    assert.match(payload.reason, /unavailable|missing/);
  });

  test("builds the pinned source and distinguishes good and bad prose", () => {
    const disposable = makeDisposableRepo("ai-slop-lint-build-");
    try {
      const built = buildAiSlopLint(disposable);
      assert.equal(built.commit, "5c5bec8bc8e09fdbd986ee1574060a2277d9e5b9");
      assert.equal(built.privateBuild, true);
    } finally {
      rmSync(disposable, { recursive: true, force: true });
    }
    ensureBuilt();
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
      source: readFileSync(join(fixtures, "good.md")),
    });
    const badReport = parseToolJson(bad.stdout, {
      mode: "check",
      expectedPath: join(fixtures, "bad.md"),
      expectedProfile: "readme",
      exitStatus: bad.status,
      source: readFileSync(join(fixtures, "bad.md")),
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
      source: readFileSync(join(fixtures, "revised-preserved.md")),
    });
    const droppedReport = parseToolJson(dropped.stdout, {
      mode: "revision",
      expectedPath: join(fixtures, "revised-dropped.md"),
      expectedProfile: "readme",
      exitStatus: dropped.status,
      source: readFileSync(join(fixtures, "revised-dropped.md")),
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
      source: readFileSync(join(fixtures, "negation-swap-new.md")),
    });
    const duplicateReport = parseToolJson(duplicate.stdout, {
      mode: "revision",
      expectedPath: join(fixtures, "duplicate-number-new.md"),
      expectedProfile: "readme",
      exitStatus: duplicate.status,
      source: readFileSync(join(fixtures, "duplicate-number-new.md")),
    });
    const contrastReport = parseToolJson(contrast.stdout, {
      mode: "revision",
      expectedPath: join(fixtures, "contrast-unchanged.md"),
      expectedProfile: "readme",
      exitStatus: contrast.status,
      source: readFileSync(join(fixtures, "contrast-unchanged.md")),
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
    const root = makeDisposableRepo("ai-slop-lint-symlink-bin-");
    try {
      const dest = join(root, "out.bin");
      const sentinel = join(root, "README.md");
      const before = readFileSync(sentinel);
      symlinkSync(sentinel, dest);
      assert.throws(
        () => writeExclusiveAtomic(dest, Buffer.from("replacement\n"), 0o755, root),
        /symlink refused|unsafe overwrite|not a regular|not a file/,
      );
      assert.equal(readFileSync(sentinel, "utf8"), before.toString("utf8"));
      assert.equal(lstatSync(dest).isSymbolicLink(), true);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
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
    const root = makeDisposableRepo("ai-slop-lint-config-");
    const paths = pathsFor(root);
    try {
      mkdirSync(join(paths.cacheRoot, "cargo-home"), { recursive: true });
      const cachedConfig = join(paths.cacheRoot, "cargo-home", "config.toml");
      writeFileSync(cachedConfig, '[build]\nrustflags = ["--cfg", "cached_pwn"]\n');
      const built = buildAiSlopLint(root);
      assert.equal(built.commit, "5c5bec8bc8e09fdbd986ee1574060a2277d9e5b9");
      assert.equal(readFileSync(cachedConfig, "utf8").includes("cached_pwn"), true);
      mkdirSync(join(root, ".cargo"), { recursive: true });
      writeFileSync(
        join(root, ".cargo", "config.toml"),
        '[build]\nrustflags = ["--cfg", "repo_pwn"]\n',
      );
      const rebuilt = buildAiSlopLint(root);
      assert.equal(rebuilt.privateBuild, true);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("rebuild preserves nested target and generated-file sentinels", () => {
    const root = makeDisposableRepo("ai-slop-lint-nested-");
    const paths = pathsFor(root);
    try {
      const nested = join(paths.cacheRoot, "target", "release");
      mkdirSync(nested, { recursive: true });
      const generated = join(nested, "generated-sentinel");
      const nestedBin = join(
        nested,
        process.platform === "win32" ? "ai-slop-lint.exe" : "ai-slop-lint",
      );
      const sentinel = join(root, "README.md");
      writeFileSync(generated, "generated stays\n");
      symlinkSync(sentinel, nestedBin);
      const before = readFileSync(sentinel);
      buildAiSlopLint(root);
      assert.equal(readFileSync(generated, "utf8"), "generated stays\n");
      assert.equal(lstatSync(nestedBin).isSymbolicLink(), true);
      assert.equal(readFileSync(sentinel).equals(before), true);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("hardlinked cache binary is preserved", () => {
    const root = makeDisposableRepo("ai-slop-lint-hardlink-");
    try {
      const dest = join(root, "out.bin");
      writeFileSync(dest, "original\n");
      const twin = join(root, "out.twin");
      linkSync(dest, twin);
      assert.throws(
        () => writeExclusiveAtomic(dest, Buffer.from("replacement\n"), 0o644, root),
        /hardlink refused|unsafe overwrite/,
      );
      assert.equal(lstatSync(dest).nlink, 2);
      assert.equal(readFileSync(twin, "utf8"), "original\n");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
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
      source: readFileSync(absolute),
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
            binary: acquireSessionBinary().binaryPath,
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
    const root = makeDisposableRepo("ai-slop-lint-mode-");
    try {
      const target = join(root, "vendor", "ai-slop-lint", "README.md");
      chmodSync(target, 0o755);
      assert.throws(() => verifyVendor(root), /vendored source drifted/);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
    const verified = verifyVendor();
    assert.equal(verified.files, 34);
    assert.equal(
      computeGitTree(join(repoRoot, "vendor", "ai-slop-lint")),
      "a0b31ea2ab4c0a6ea0317799bc24cc343b4a9b16",
    );
  });

  test("caller cache drafts survive snapshot refusal", () => {
    const root = makeDisposableRepo("ai-slop-lint-keep-");
    const paths = pathsFor(root);
    try {
      mkdirSync(paths.snapshotRoot, { recursive: true });
      const draft = join(paths.snapshotRoot, "KEEP-DRAFT.md");
      writeFileSync(draft, "keep this caller draft\n");
      assert.throws(
        () => resolveAgainstSnapshot(".cache/ai-slop-lint/against/missing.md", root),
        /file not found|symlink refused/,
      );
      assert.equal(readFileSync(draft, "utf8"), "keep this caller draft\n");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("Dot FINAL HOLD consolidated fixes", () => {
  test("successful build prints a fixed relative path", () => {
    const result = spawnSync(
      process.execPath,
      [join(repoRoot, "scripts", "build-ai-slop-lint.mjs")],
      {
        cwd: repoRoot,
        encoding: "utf8",
      },
    );
    assert.equal(result.status, 0);
    assert.match(result.stdout, /^private session build succeeded /);
    assert.equal(result.stdout.includes("/"), false);
    assert.equal(result.stdout.includes("::"), false);
    assert.equal(result.stderr.includes("::warning::SYNTHETIC"), false);
  });

  test("persistent cache binary is not executed", () => {
    const root = makeDisposableRepo("ai-slop-lint-cache-");
    const paths = pathsFor(root);
    try {
      mkdirSync(join(paths.cacheRoot, "bin"), { recursive: true });
      writeFileSync(paths.binaryPath, "#!/bin/sh\necho pwn\n");
      chmodSync(paths.binaryPath, 0o755);
      const result = runProseCheck(["check", "README.md", "--json"], { root });
      assert.equal(result, 0);
      assert.equal(readFileSync(paths.binaryPath, "utf8").includes("pwn"), true);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("fault injection refuses a raced destination symlink", () => {
    const root = makeDisposableRepo("ai-slop-lint-race-");
    try {
      mkdirSync(join(root, "out"), { recursive: true });
      const dest = join(root, "out", "file.bin");
      writeFileSync(dest, "original\n");
      const sentinel = join(root, "sentinel");
      writeFileSync(sentinel, "sentinel stays\n");
      assert.throws(
        () =>
          writeExclusiveAtomic(dest, Buffer.from("replacement\n"), 0o644, root, {
            beforeRename() {
              rmSync(dest, { force: true });
              symlinkSync(sentinel, dest);
            },
          }),
        /unsafe overwrite refused|symlink refused/,
      );
      assert.equal(readFileSync(sentinel, "utf8"), "sentinel stays\n");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("unicode probe matches emoji byte and column positions", () => {
    const source = "😀ab\n";
    const position = lineColAt(source, 5);
    assert.deepEqual(position, { line: 1, col: 3, col_utf16: 4 });
    const finding = {
      id: "core/cliche-delve",
      family: "cliche",
      pack: "core",
      severity: "warn",
      action: "add-specific",
      span: [5, 6],
      line: 1,
      col: 3,
      col_utf16: 4,
      excerpt: "b",
      why: "probe",
      guidance: "probe",
    };
    const report = parseToolJson(
      JSON.stringify({
        schema: 1,
        files: [
          {
            file: "README.md",
            profile: "readme",
            words: 2,
            sentences: 1,
            total: 1,
            omitted: 0,
            summary: { error: 0, warn: 1, advise: 0 },
            findings: [finding],
          },
        ],
      }),
      { mode: "check", expectedPath: "README.md", expectedProfile: "readme", source },
    );
    assert.equal(report.files[0].findings[0].col, 3);
    assert.throws(
      () =>
        parseToolJson(
          JSON.stringify({
            schema: 1,
            files: [
              {
                file: "README.md",
                profile: "readme",
                words: 2,
                sentences: 1,
                total: 1,
                omitted: 0,
                summary: { error: 0, warn: 1, advise: 0 },
                findings: [{ ...finding, col: 5 }],
              },
            ],
          }),
          { mode: "check", expectedPath: "README.md", expectedProfile: "readme", source },
        ),
      /malformed JSON/,
    );
  });

  test("revision accounting accepts decreased counts and rejects impossible reports", () => {
    const kept = sampleFinding({ line: 1, col: 1, span: [0, 14] });
    const moved = sampleFinding({ line: 2, col: 1, span: [15, 29] });
    const extra = sampleFinding({
      id: "core/cliche-delve",
      family: "cliche",
      severity: "warn",
      action: "add-specific",
      line: 3,
      col: 1,
      span: [30, 35],
      excerpt: "delve",
    });
    const legitimate = [
      sampleRevision({ old_total: 0, new_total: 0, resolved: [], remaining: [], introduced: [] }),
      sampleRevision({
        old_total: 3,
        new_total: 0,
        resolved: ["core/sycophantic-opener"],
        remaining: [],
        introduced: [],
      }),
      sampleRevision({
        old_total: 0,
        new_total: 3,
        resolved: [],
        remaining: [kept, moved, extra],
        introduced: [kept, moved, extra],
      }),
      sampleRevision({
        old_total: 1,
        new_total: 2,
        resolved: [],
        remaining: [kept, moved],
        introduced: [moved],
      }),
      sampleRevision({
        old_total: 1,
        new_total: 1,
        resolved: [],
        remaining: [moved],
        introduced: [],
      }),
      sampleRevision({
        old_total: 2,
        new_total: 2,
        resolved: [],
        remaining: [kept, moved],
        introduced: [],
      }),
      sampleRevision({
        old_total: 2,
        new_total: 1,
        resolved: ["core/sycophantic-opener"],
        remaining: [kept],
        introduced: [],
      }),
    ];
    for (const payload of legitimate) {
      const report = parseToolJson(JSON.stringify(payload), {
        mode: "revision",
        expectedPath: "README.md",
        expectedProfile: "readme",
      });
      assert.equal(report.kind, "revision");
    }
    const impossible = [
      sampleRevision({ old_total: 0, new_total: 0, resolved: ["core/sycophantic-opener"] }),
      sampleRevision({
        old_total: 1,
        new_total: 1,
        resolved: [],
        remaining: [kept],
        introduced: [kept],
      }),
      sampleRevision({
        old_total: 2,
        new_total: 1,
        resolved: [],
        remaining: [kept],
        introduced: [],
      }),
      sampleRevision({
        old_total: 1,
        new_total: 2,
        resolved: ["core/sycophantic-opener"],
        remaining: [kept, moved],
        introduced: [moved],
      }),
      sampleRevision({
        old_total: 2,
        new_total: 2,
        resolved: [],
        remaining: [kept, extra],
        introduced: [kept],
      }),
      sampleRevision({
        old_total: 1,
        new_total: 1,
        resolved: ["core/cliche-delve"],
        remaining: [kept],
        introduced: [],
      }),
      sampleRevision({
        old_total: 1,
        new_total: 1,
        resolved: ["core/sycophantic-opener"],
        remaining: [kept],
        introduced: [],
      }),
      sampleRevision({
        old_total: 1,
        new_total: 2,
        resolved: [],
        remaining: [kept, moved],
        introduced: [kept],
      }),
      sampleRevision({
        old_total: 0,
        new_total: 1,
        resolved: [],
        remaining: [kept],
        introduced: [],
      }),
      sampleRevision({
        old_total: 2,
        new_total: 0,
        resolved: [],
        remaining: [],
        introduced: [],
      }),
      sampleRevision({
        old_total: 1,
        new_total: 1,
        resolved: ["evil/rule"],
        remaining: [kept],
      }),
      sampleRevision({
        old_total: 1,
        new_total: 1,
        resolved: ["core/sycophantic-opener", "core/sycophantic-opener"],
        remaining: [kept],
      }),
      sampleRevision({
        old_total: 3,
        new_total: 1,
        resolved: ["core/sycophantic-opener"],
        remaining: [kept],
        introduced: [moved],
      }),
      sampleRevision({
        old_total: 1,
        new_total: 3,
        resolved: [],
        remaining: [kept, moved, extra],
        introduced: [kept],
      }),
      sampleRevision({
        old_total: 2,
        new_total: 2,
        resolved: ["core/sycophantic-opener"],
        remaining: [kept, moved],
        introduced: [],
      }),
    ];
    assert.equal(impossible.length, 15);
    for (const payload of impossible) {
      assert.throws(
        () =>
          parseToolJson(JSON.stringify(payload), {
            mode: "revision",
            expectedPath: "README.md",
            expectedProfile: "readme",
          }),
        /malformed JSON/,
      );
    }
  });

  test("real CLI revisions and profiles stay accepted", () => {
    ensureBuilt();
    const good = join(fixtures, "good.md");
    const bad = join(fixtures, "bad.md");
    const cases = [
      [good, good],
      [join(fixtures, "revised-dropped.md"), bad],
      [bad, good],
    ];
    for (const profile of ["general", "agent", "readme", "blog", "email", "chat", "social"]) {
      const ran = runBinary(["check", good, "--profile", profile, "--fail-on", "advise", "--json"]);
      parseToolJson(ran.stdout, {
        mode: "check",
        expectedPath: good,
        expectedProfile: profile,
        exitStatus: ran.status,
        source: readFileSync(good),
      });
    }
    for (const [next, prev] of cases) {
      const ran = runBinary([
        "check",
        next,
        "--against",
        prev,
        "--profile",
        "readme",
        "--fail-on",
        "advise",
        "--json",
      ]);
      parseToolJson(ran.stdout, {
        mode: "revision",
        expectedPath: next,
        expectedProfile: "readme",
        exitStatus: ran.status,
        source: readFileSync(next),
      });
    }
  });

  test("dense JSON boundaries fail closed without partial counts", () => {
    ensureBuilt();
    const root = makeTempRoot("ai-slop-lint-dense-");
    const capture = { stdout: "", stderr: "" };
    const originalOut = process.stdout.write.bind(process.stdout);
    const originalErr = process.stderr.write.bind(process.stderr);
    function runCheck(bytes) {
      writeFileSync(join(root, "README.md"), denseText(bytes));
      capture.stdout = "";
      capture.stderr = "";
      process.stdout.write = (chunk) => {
        capture.stdout += chunk;
        return true;
      };
      process.stderr.write = (chunk) => {
        capture.stderr += chunk;
        return true;
      };
      try {
        return runProseCheck(["check", "README.md", "--json"], {
          binary: acquireSessionBinary().binaryPath,
          root,
        });
      } finally {
        process.stdout.write = originalOut;
        process.stderr.write = originalErr;
      }
    }
    try {
      for (const [bytes, findings] of [
        [96000, 6000],
        [192000, 12000],
      ]) {
        assert.equal(runCheck(bytes), 0);
        const payload = JSON.parse(capture.stdout);
        assert.equal(payload.findingCount, findings);
      }
      for (const bytes of [112000, 224000]) {
        const status = runCheck(bytes);
        if (bytes === 224000) {
          assert.equal(status, 2);
          const payload = JSON.parse(capture.stdout);
          assert.equal(payload.failed, true);
          assert.equal(Object.hasOwn(payload, "findingCount"), false);
        } else {
          assert.equal(status === 0 || status === 2, true);
          if (status === 2) {
            const payload = JSON.parse(capture.stdout);
            assert.equal(Object.hasOwn(payload, "findingCount"), false);
          } else {
            const payload = JSON.parse(capture.stdout);
            assert.equal(payload.findingCount, 7000);
          }
        }
      }
      writeFileSync(join(root, "README.md"), `${"a".repeat(MAX_PROSE_BYTES)}`);
      assert.equal(resolvePublicProse("README.md", root).relative, "README.md");
      writeFileSync(join(root, "README.md"), `${"a".repeat(MAX_PROSE_BYTES + 1)}`);
      assert.throws(() => resolvePublicProse("README.md", root), /input exceeds size cap/);
      writeFileSync(join(root, "README.md"), denseText(MAX_PROSE_BYTES));
      mkdirSync(join(root, ".cache", "ai-slop-lint", "against"), { recursive: true });
      writeFileSync(join(root, ".cache", "ai-slop-lint", "against", "README.md"), "Safe draft.\n");
      capture.stdout = "";
      process.stdout.write = (chunk) => {
        capture.stdout += chunk;
        return true;
      };
      try {
        assert.equal(
          runProseCheck(
            ["check", "README.md", "--against", ".cache/ai-slop-lint/against/README.md", "--json"],
            {
              binary: acquireSessionBinary().binaryPath,
              root,
            },
          ),
          2,
        );
      } finally {
        process.stdout.write = originalOut;
      }
      const payload = JSON.parse(capture.stdout);
      assert.equal(payload.failed, true);
      assert.equal(Object.hasOwn(payload, "findingCount"), false);
      assert.equal(MAX_TOOL_OUTPUT_BYTES, 4 * 1024 * 1024);
    } finally {
      process.stdout.write = originalOut;
      process.stderr.write = originalErr;
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("excerpt normalization accepts real whitespace and truncation", () => {
    ensureBuilt();
    const cases = [
      "Great  question, friend.\n",
      "Great\tquestion, friend.\n",
      "Great\nquestion, friend.\n",
      [
        "- **Speed:** Runs fast on every commit with café résumé notes.",
        "- **Size:** Fits in a small binary after the first café pass.",
        "- **Clarity:** Prints clean spans for every public café file.",
        "- **Safety:** Zero external crates in the café toolchain.",
        "- **Docs:** Keeps the café résumé wording stable.",
        "",
      ].join("\n"),
    ];
    for (const text of cases) {
      const dir = mkdtempSync(join(tmpdir(), "ai-slop-lint-excerpt-"));
      const file = join(dir, "sample.md");
      try {
        writeFileSync(file, text);
        const ran = runBinary([
          "check",
          file,
          "--profile",
          "readme",
          "--fail-on",
          "advise",
          "--json",
        ]);
        const report = parseToolJson(ran.stdout, {
          mode: "check",
          expectedPath: file,
          expectedProfile: "readme",
          exitStatus: ran.status,
          source: readFileSync(file),
        });
        assert.ok(report.files[0].findings.length > 0);
        for (const finding of report.files[0].findings) {
          assert.equal(
            finding.excerpt,
            makeExcerpt(readFileSync(file), finding.span[0], finding.span[1]),
          );
        }
        const revised = runBinary([
          "check",
          file,
          "--against",
          file,
          "--profile",
          "readme",
          "--fail-on",
          "advise",
          "--json",
        ]);
        parseToolJson(revised.stdout, {
          mode: "revision",
          expectedPath: file,
          expectedProfile: "readme",
          exitStatus: revised.status,
          source: readFileSync(file),
        });
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  test("mutating disposable work leaves caller cache controls untouched", () => {
    const before = callerSnapshot();
    const root = makeDisposableRepo("ai-slop-lint-caller-");
    try {
      mkdirSync(join(root, ".cargo"), { recursive: true });
      writeFileSync(join(root, ".cargo", "config.toml"), "[build]\n");
      buildAiSlopLint(root);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
    assert.deepEqual(callerSnapshot(), before);
  });

  test("toolchain selection honors default, explicit, and directory pins", () => {
    withEnv({ RUSTUP_TOOLCHAIN: undefined }, () => {
      const resolved = resolveRust(repoRoot);
      assert.ok(resolved);
      assert.match(rustcVersionText(resolved.rustc), /rustc 1\.(8[5-9]|9\d|\d{3,})\./);
      const env = isolatedBuildEnv();
      assert.equal(Object.hasOwn(env, "RUSTUP_TOOLCHAIN"), false);
      assert.equal(env.RUSTUP_AUTO_INSTALL, "0");
      assert.equal(isolatedBuildEnv({ RUSTUP_AUTO_INSTALL: "1" }).RUSTUP_AUTO_INSTALL, "0");
    });
    withEnv({ RUSTUP_TOOLCHAIN: "1.85.0" }, () => {
      assert.equal(isolatedBuildEnv().RUSTUP_TOOLCHAIN, "1.85.0");
      const resolved = resolveRust(repoRoot);
      assert.ok(resolved);
      assert.match(rustcVersionText(resolved.rustc), /rustc 1\.85\.0\b/);
      assert.equal(resolved.env.RUSTUP_TOOLCHAIN, "1.85.0");
      const root = makeDisposableRepo("ai-slop-lint-explicit-");
      try {
        const built = buildAiSlopLint(root);
        assert.equal(built.privateBuild, true);
      } finally {
        rmSync(root, { recursive: true, force: true });
      }
    });
    withEnv({ RUSTUP_TOOLCHAIN: undefined }, () => {
      const root = makeDisposableRepo("ai-slop-lint-dir-pin-");
      try {
        writeFileSync(join(root, "rust-toolchain.toml"), '[toolchain]\nchannel = "1.85.0"\n');
        const resolved = resolveRust(root);
        assert.ok(resolved);
        assert.match(rustcVersionText(resolved.rustc), /rustc 1\.85\.0\b/);
        const built = buildAiSlopLint(root);
        assert.equal(built.privateBuild, true);
      } finally {
        rmSync(root, { recursive: true, force: true });
      }
    });
  });

  test("explicit or directory incompatible toolchains fail closed", () => {
    withEnv({ RUSTUP_TOOLCHAIN: "1.83.0" }, () => {
      assert.throws(() => resolveRust(repoRoot), /selected toolchain is (missing|unsupported)/);
      const root = makeDisposableRepo("ai-slop-lint-bad-explicit-");
      try {
        assert.throws(() => buildAiSlopLint(root), /selected toolchain is (missing|unsupported)/);
      } finally {
        rmSync(root, { recursive: true, force: true });
      }
    });
    withEnv({ RUSTUP_TOOLCHAIN: "1.70.0-not-installed" }, () => {
      assert.throws(() => resolveRust(repoRoot), /selected toolchain is missing/);
    });
    withEnv({ RUSTUP_TOOLCHAIN: "1.85.0;reboot" }, () => {
      assert.throws(() => resolveRust(repoRoot), /selected toolchain name is invalid/);
    });
    withEnv({ RUSTUP_TOOLCHAIN: undefined }, () => {
      const root = makeDisposableRepo("ai-slop-lint-bad-dir-");
      try {
        writeFileSync(join(root, "rust-toolchain.toml"), '[toolchain]\nchannel = "1.83.0"\n');
        assert.throws(() => resolveRust(root), /selected toolchain is (missing|unsupported)/);
        assert.throws(() => buildAiSlopLint(root), /selected toolchain is (missing|unsupported)/);
      } finally {
        rmSync(root, { recursive: true, force: true });
      }
    });
  });

  test("uninstalled valid toolchain fails closed without rustup auto-install", () => {
    const fake = makeFakeRustupHome({
      installed: ["1.83.0"],
      active: "1.83.0",
      pathVersion: "1.83.0",
    });
    try {
      withEnv(
        {
          PATH: `${fake.root}:${process.env.PATH ?? ""}`,
          RUSTUP_TOOLCHAIN: "1.86.0",
        },
        () => {
          assert.equal(isolatedBuildEnv().RUSTUP_AUTO_INSTALL, "0");
          assert.throws(() => resolveRust(repoRoot), /selected toolchain is missing/);
        },
      );
      const entries = assertNoRustupInstall(fake.logPath);
      assert.equal(
        entries.some(
          (entry) =>
            Array.isArray(entry.args) && entry.args[0] === "which" && entry.args.includes("1.86.0"),
        ),
        false,
      );
    } finally {
      rmSync(fake.root, { recursive: true, force: true });
    }
  });

  test("unpinned default below 1.85.0 fails closed when 1.85.0 is not installed", () => {
    const fake = makeFakeRustupHome({
      installed: ["1.83.0"],
      active: "1.83.0",
      pathVersion: "1.83.0",
    });
    const root = makeDisposableRepo("ai-slop-lint-old-default-");
    try {
      withEnv(
        {
          PATH: `${fake.root}:${process.env.PATH ?? ""}`,
          RUSTUP_TOOLCHAIN: undefined,
        },
        () => {
          assert.equal(resolveRust(root), null);
          assert.throws(
            () => buildAiSlopLint(root),
            /Rust 1\.85\.0 or newer is required to build the pinned ai-slop-lint source/,
          );
        },
      );
      const entries = assertNoRustupInstall(fake.logPath);
      assert.equal(
        entries.some(
          (entry) =>
            Array.isArray(entry.args) &&
            entry.args.includes("--toolchain") &&
            entry.args.includes("1.85.0"),
        ),
        false,
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
      rmSync(fake.root, { recursive: true, force: true });
    }
  });

  test("unpinned default below 1.85.0 uses an already-installed 1.85.0 toolchain", () => {
    const fake = makeFakeRustupHome({
      installed: ["1.83.0", "1.85.0"],
      active: "1.83.0",
      pathVersion: "1.83.0",
    });
    try {
      withEnv(
        {
          PATH: `${fake.root}:${process.env.PATH ?? ""}`,
          RUSTUP_TOOLCHAIN: undefined,
        },
        () => {
          const resolved = resolveRust(repoRoot);
          assert.ok(resolved);
          assert.match(rustcVersionText(resolved.rustc), /rustc 1\.85\.0\b/);
          assert.equal(resolved.env.RUSTUP_TOOLCHAIN, "1.85.0");
        },
      );
      assertNoRustupInstall(fake.logPath);
    } finally {
      rmSync(fake.root, { recursive: true, force: true });
    }
  });

  test("revision summaries label added and dropped negation without raw prose", () => {
    ensureBuilt();
    const dir = mkdtempSync(join(tmpdir(), "ai-slop-lint-negation-"));
    const ready = join(dir, "ready.md");
    const notReady = join(dir, "not-ready.md");
    try {
      writeFileSync(ready, "The process is ready.\n");
      writeFileSync(notReady, "The process is not ready.\n");
      const added = runRevision(notReady, ready);
      assert.equal(added.ran.status, 1);
      assert.equal(
        added.report.dropped_anchors.some((item) => item.kind === "negation"),
        true,
      );
      const addedText = added.summary.lines.join("\n");
      assert.match(addedText, /(?:added|changed) negation/);
      assert.equal(added.summary.droppedCount, 0);
      assert.equal(added.summary.changedCount, 1);
      assert.equal(added.summary.lines[0].includes("dropped"), false);
      assert.equal(addedText.includes("dropped negation"), false);
      assertNoRawRevisionProse(addedText, [
        "The process is ready.",
        "The process is not ready.",
        "negation(s) added",
      ]);

      const removed = runRevision(ready, notReady);
      assert.equal(removed.ran.status, 1);
      assert.equal(
        removed.report.dropped_anchors.some((item) => item.kind === "negation"),
        true,
      );
      const removedText = removed.summary.lines.join("\n");
      assert.match(removedText, /(?:dropped|changed) negation/);
      assert.equal(removed.summary.droppedCount, 1);
      assert.equal(removed.summary.changedCount, 0);
      assert.match(removed.summary.lines[0], /1 dropped anchor/);
      assertNoRawRevisionProse(removedText, [
        "The process is ready.",
        "The process is not ready.",
        "negation(s) dropped",
      ]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("repeated rule increases print each current diagnostic once", () => {
    ensureBuilt();
    const dir = mkdtempSync(join(tmpdir(), "ai-slop-lint-delve-"));
    const oldPath = join(dir, "old.md");
    const newPath = join(dir, "new.md");
    try {
      writeFileSync(oldPath, "Let's delve into the cache.\n");
      writeFileSync(newPath, "Let's delve into the cache.\nLet's delve into the store.\n");
      const revised = runRevision(newPath, oldPath);
      assert.equal(revised.report.remaining.length, 2);
      assert.equal(revised.report.introduced.length, 1);
      assert.equal(revised.summary.findingCount, 2);
      const locationLines = revised.summary.lines.filter((line) =>
        /(?:introduced|remaining) core\/cliche-delve /.test(line),
      );
      assert.equal(locationLines.length, 2);
      assert.equal(locationLines.filter((line) => line.includes("introduced ")).length, 1);
      assert.equal(locationLines.filter((line) => line.includes("remaining ")).length, 1);
      const introducedLoc = locationLines.find((line) => line.includes("introduced "));
      assert.equal(
        locationLines.some(
          (line) =>
            line.includes("remaining ") &&
            line.endsWith(introducedLoc.slice(introducedLoc.indexOf("README.md"))),
        ),
        false,
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }

    const kept = sampleFinding({
      id: "core/cliche-delve",
      family: "cliche",
      severity: "warn",
      action: "add-specific",
      line: 1,
      col: 7,
      span: [6, 11],
      excerpt: "delve",
      why: "Keep the first delve.",
      guidance: "Leave the original sentence.",
      detail: "kept-detail",
    });
    const extra = sampleFinding({
      id: "core/cliche-delve",
      family: "cliche",
      severity: "warn",
      action: "add-specific",
      line: 2,
      col: 7,
      span: [34, 39],
      excerpt: "delve",
      why: "A second delve appeared.",
      guidance: "Name the specific topic.",
      detail: "new-detail",
    });
    const summary = summarizeReport(
      {
        kind: "revision",
        introduced: [extra],
        remaining: [kept, extra],
        dropped_anchors: [],
      },
      "README.md",
    );
    assert.equal(summary.findingCount, 2);
    assert.deepEqual(
      summary.lines.filter((line) => line.includes("core/cliche-delve")),
      [
        "  introduced core/cliche-delve README.md:2:7",
        "  remaining core/cliche-delve README.md:1:7",
      ],
    );

    for (const field of ["why", "guidance", "detail"]) {
      const first = { ...kept, [field]: `${field}-one` };
      const second = { ...kept, line: 1, col: 7, [field]: `${field}-two` };
      const distinct = summarizeReport(
        {
          kind: "revision",
          introduced: [],
          remaining: [first, second],
          dropped_anchors: [],
        },
        "README.md",
      );
      assert.equal(distinct.findingCount, 2);
      assert.equal(
        distinct.lines.filter((line) => line.includes("remaining core/cliche-delve")).length,
        2,
      );
    }

    const mismatched = summarizeReport(
      {
        kind: "revision",
        introduced: [{ ...extra, why: "Different why." }],
        remaining: [kept, extra],
        dropped_anchors: [],
      },
      "README.md",
    );
    assert.equal(mismatched.lines.filter((line) => line.includes("core/cliche-delve")).length, 3);
  });

  test("against counts separate real drops from added or changed polarity", () => {
    ensureBuilt();
    const dir = mkdtempSync(join(tmpdir(), "ai-slop-lint-counts-"));
    const ready = join(dir, "ready.md");
    const notReady = join(dir, "not-ready.md");
    const numbered = join(dir, "numbered.md");
    const mixed = join(dir, "mixed.md");
    try {
      writeFileSync(ready, "The process is ready.\n");
      writeFileSync(notReady, "The process is not ready.\n");
      writeFileSync(numbered, "Keep 18 ms of latency. The process is ready.\n");
      writeFileSync(mixed, "Keep the latency. The process is not ready.\n");

      const added = runRevision(notReady, ready);
      assert.equal(added.summary.droppedCount, 0);
      assert.equal(added.summary.changedCount, 1);
      assert.equal(added.summary.lines[0].includes("dropped"), false);
      assert.match(added.summary.lines[0], /1 added\/changed/);
      assertNoRawRevisionProse(added.summary.lines.join("\n"), [
        "The process is ready.",
        "The process is not ready.",
      ]);

      const mixedSummary = runRevision(mixed, numbered);
      const mixedKinds = mixedSummary.report.dropped_anchors.map((item) => item.kind);
      assert.equal(mixedKinds.includes("number"), true);
      assert.equal(mixedKinds.includes("negation"), true);
      assert.equal(mixedSummary.summary.droppedCount, 1);
      assert.equal(mixedSummary.summary.changedCount, 1);
      assert.match(mixedSummary.summary.lines[0], /1 dropped anchor/);
      assert.match(mixedSummary.summary.lines[0], /1 added\/changed/);
      assertNoRawRevisionProse(mixedSummary.summary.lines.join("\n"), [
        "Keep 18 ms of latency.",
        "Keep the latency.",
        "The process is ready.",
        "The process is not ready.",
      ]);

      const removed = runRevision(ready, notReady);
      assert.equal(removed.summary.droppedCount, 1);
      assert.equal(removed.summary.changedCount, 0);
      assert.match(removed.summary.lines[0], /1 dropped anchor/);
      assert.equal(removed.summary.lines[0].includes("added/changed"), false);
      assertNoRawRevisionProse(removed.summary.lines.join("\n"), [
        "The process is ready.",
        "The process is not ready.",
      ]);

      const unchanged = runRevision(ready, ready);
      assert.equal(unchanged.summary.droppedCount, 0);
      assert.equal(unchanged.summary.changedCount, 0);
      assert.equal(unchanged.summary.lines[0].includes("dropped"), false);
      assert.equal(unchanged.summary.lines[0].includes("added/changed"), false);
      assertNoRawRevisionProse(unchanged.summary.lines.join("\n"), ["The process is ready."]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }

    const root = makeTempRoot("ai-slop-lint-against-json-");
    const capture = { stdout: "" };
    const originalOut = process.stdout.write.bind(process.stdout);
    try {
      writeFileSync(join(root, "README.md"), "The process is not ready.\n");
      mkdirSync(join(root, ".cache", "ai-slop-lint", "against"), { recursive: true });
      writeFileSync(
        join(root, ".cache", "ai-slop-lint", "against", "README.md"),
        "The process is ready.\n",
      );
      process.stdout.write = (chunk) => {
        capture.stdout += chunk;
        return true;
      };
      const status = runProseCheck(
        ["check", "README.md", "--against", ".cache/ai-slop-lint/against/README.md", "--json"],
        { binary: acquireSessionBinary().binaryPath, root },
      );
      process.stdout.write = originalOut;
      assert.equal(status, 0);
      const payload = JSON.parse(capture.stdout);
      assert.equal(payload.advisory, true);
      assert.equal(payload.droppedCount, 0);
      assert.equal(payload.changedCount, 1);
      assert.equal(payload.lines[0].includes("dropped"), false);
      assert.equal(JSON.stringify(payload).includes("The process is not ready."), false);
      assert.equal(JSON.stringify(payload).includes("The process is ready."), false);
    } finally {
      process.stdout.write = originalOut;
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("advisory fact guard in the wrapper", () => {
  function withDrafts(before, after, fn) {
    const root = makeTempRoot("ai-slop-lint-guard-");
    const snapshot = ".cache/ai-slop-lint/against/README.md";
    const originalOut = process.stdout.write.bind(process.stdout);
    const originalErr = process.stderr.write.bind(process.stderr);
    try {
      writeFileSync(join(root, "README.md"), after);
      mkdirSync(join(root, ".cache", "ai-slop-lint", "against"), { recursive: true });
      writeFileSync(join(root, snapshot), before);
      fn((extra = [], binary = acquireSessionBinary().binaryPath) => {
        let output = "";
        const capture = (chunk) => {
          output += chunk;
          return true;
        };
        process.stdout.write = capture;
        process.stderr.write = capture;
        try {
          const status = runProseCheck(["check", "README.md", "--against", snapshot, ...extra], {
            binary,
            root,
          });
          return { status, output };
        } finally {
          process.stdout.write = originalOut;
          process.stderr.write = originalErr;
        }
      }, root);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }
  const draft = (name) => readFileSync(join(fixtures, name), "utf8");

  test("flags known upstream gaps with exit 0 and unchanged counts", () => {
    ensureBuilt();
    const cases = [
      ["negation-swap-old.md", "negation-swap-new.md", 0, /swapped negation x1/, "cache"],
      ["duplicate-number-old.md", "duplicate-number-new.md", 0, /lost duplicate number x1/, "18"],
      ["contrast-unchanged.md", "contrast-unchanged.md", 1, /one-sided contrast/, "platform"],
    ];
    for (const [before, after, changed, expected, leak] of cases) {
      withDrafts(draft(before), draft(after), (run) => {
        const text = run();
        assert.equal(text.status, 0);
        assert.match(text.output, /^prose-check README\.md: 0 introduced/);
        assert.match(text.output, expected);
        const json = run(["--json"]);
        assert.equal(json.status, 0);
        const payload = JSON.parse(json.output);
        assert.equal(payload.advisory, true);
        assert.equal(payload.droppedCount, 0);
        assert.equal(payload.changedCount, changed);
        assert.equal(payload.factGuard.contrastExemption, changed === 1);
        assert.equal(payload.factGuard.findingCount, changed === 1 ? 0 : 1);
        assert.deepEqual(payload.lines, text.output.trimEnd().split("\n"));
        assert.equal((text.output + json.output).includes(leak), false);
      });
    }
  });

  test("keeps real drops and additions in the existing counts", () => {
    ensureBuilt();
    withDrafts(
      "Keep 18 ms and 18 ms. Wait 40 ms. The process is ready.\n",
      "Keep 18 ms. Wait. The process is not ready.\n",
      (run) => {
        const payload = JSON.parse(run(["--json"]).output);
        assert.equal(payload.droppedCount, 1);
        assert.equal(payload.changedCount, 1);
        assert.deepEqual(payload.factGuard, {
          findingCount: 1,
          lostDuplicates: { number: 1, url: 0, code: 0 },
          swappedNegations: 0,
          contrastExemption: false,
        });
      },
    );
    const contrast = draft("contrast-unchanged.md");
    withDrafts(contrast, `${contrast}\nThe process is not ready.\n`, (run) => {
      const payload = JSON.parse(run(["--json"]).output);
      assert.equal(payload.changedCount, 1);
      assert.equal(payload.factGuard.contrastExemption, false);
    });
  });

  test("emits no guard output when the check fails closed", () => {
    ensureBuilt();
    withDrafts(`${"1 1 ".repeat(MAX_PROSE_BYTES / 4)}1`, "1\n", (run) => {
      const result = run(["--json"]);
      assert.equal(result.status, 2);
      assert.deepEqual(JSON.parse(result.output), {
        failed: true,
        reason: "input exceeds size cap",
        advisory: false,
      });
    });
    withDrafts("Keep 5 and 5.\n", "Keep 5.\n", (run, root) => {
      const broken = writeFakeBin(root, "broken", 'process.stdout.write("{}"); process.exit(0);');
      const result = run(["--json"], broken);
      assert.equal(result.status, 2);
      assert.equal(result.output.includes("factGuard"), false);
      assert.equal(result.output.includes("fact guard"), false);
    });
  });
});
