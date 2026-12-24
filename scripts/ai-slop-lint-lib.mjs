import { createHash, randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import {
  closeSync,
  constants,
  existsSync,
  fstatSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  unlinkSync,
  writeSync,
} from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

export const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
export const pinPath = join(repoRoot, "scripts", "ai-slop-lint.pin.json");
export const checksumPath = join(repoRoot, "scripts", "ai-slop-lint.sha256");
export const vendorRoot = join(repoRoot, "vendor", "ai-slop-lint");
export const cacheRoot = join(repoRoot, ".cache", "ai-slop-lint");
export const snapshotRoot = join(cacheRoot, "against");
export const binaryPath = join(
  cacheRoot,
  "bin",
  process.platform === "win32" ? "ai-slop-lint.exe" : "ai-slop-lint",
);

export const PINNED_COMMIT = "5c5bec8bc8e09fdbd986ee1574060a2277d9e5b9";
export const PINNED_TREE = "a0b31ea2ab4c0a6ea0317799bc24cc343b4a9b16";
export const MAX_PROSE_BYTES = 256 * 1024;

export const PUBLIC_PROSE_FILES = [
  "README.md",
  "AGENTS.md",
  "catalog/README.md",
  "product/ACCEPTANCE.md",
  "product/SELF-HOST.md",
  "product/codebyben/SKILL.md",
  "product/codebyben/references/compare.md",
  "product/codebyben/references/context.md",
  "product/codebyben/references/contract.md",
  "product/codebyben/references/customize.md",
  "product/codebyben/references/inspect.md",
  "product/codebyben/references/plan.md",
  "product/codebyben/references/resume.md",
  "product/codebyben/references/review.md",
  "product/codebyben/references/verify.md",
  "product/codebyben/references/visual.md",
];

export const BUILTIN_RULE_IDS = new Set([
  "core/ai-disclaimer",
  "core/sycophantic-opener",
  "core/assistant-preamble",
  "core/assistant-signoff",
  "core/contrast-not-just",
  "core/contrast-not-about",
  "core/contrast-stop-start",
  "core/contrast-dont-need",
  "core/dramatic-cue",
  "core/tease-pivot",
  "core/rhetorical-self-qa",
  "core/era-opener",
  "core/meta-roadmap",
  "core/empty-preface",
  "core/comes-into-play",
  "core/conclusion-filler",
  "core/participial-tail",
  "core/testament-and-paving",
  "core/cliche-delve",
  "core/cliche-tapestry",
  "core/cliche-unlock-potential",
  "core/cliche-game-changer",
  "core/cliche-seamless",
  "core/cliche-holistic",
  "core/cliche-navigate",
  "core/cliche-ever-evolving",
  "core/cliche-plethora",
  "core/cliche-foster-elevate",
  "core/cliche-double-edged",
  "core/hype-adverb-cluster",
  "core/dash-budget",
  "core/bold-bullet-wall",
  "core/triad-cadence",
  "core/flat-rhythm",
  "core/contrast-not-because",
  "core/launch-hype-opener",
  "core/meta-label-opener",
  "core/email-throat-clearing",
  "core/corporate-filler",
  "core/enumerated-lecture",
  "core/agreement-opener",
  "core/contrast-bare-pivot",
]);

const PUBLIC_PROSE_SET = new Set(PUBLIC_PROSE_FILES);
const ALLOWED_SEVERITIES = new Set(["error", "warn", "advise"]);
const ALLOWED_ANCHOR_KINDS = new Set(["number", "code", "url", "identifier", "negation"]);
const SAFE_LOG_TOKEN = /^[A-Za-z0-9._:/-]+$/;

export function readPin() {
  return JSON.parse(readFileSync(pinPath, "utf8"));
}

export function isCliEntrypoint(metaUrl) {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return realpathSync(resolve(entry)) === realpathSync(fileURLToPath(metaUrl));
  } catch {
    return false;
  }
}

function contained(root, candidate) {
  const resolvedRoot = resolve(root);
  const resolved = resolve(candidate);
  return resolved === resolvedRoot || resolved.startsWith(`${resolvedRoot}${sep}`);
}

export function assertNoSymlinkComponents(root, target, { allowMissing = false } = {}) {
  const resolvedRoot = resolve(root);
  const resolvedTarget = resolve(target);
  if (!contained(resolvedRoot, resolvedTarget)) {
    throw new Error("path escapes the allowed root");
  }
  const rootStat = lstatSync(resolvedRoot);
  if (rootStat.isSymbolicLink()) throw new Error(`symlink refused: ${resolvedRoot}`);
  if (!rootStat.isDirectory() && resolvedRoot !== resolvedTarget) {
    throw new Error(`not a directory: ${resolvedRoot}`);
  }
  const rel = relative(resolvedRoot, resolvedTarget);
  if (!rel) return;
  let current = resolvedRoot;
  for (const part of rel.split(sep)) {
    if (!part || part === ".") continue;
    current = join(current, part);
    let stat;
    try {
      stat = lstatSync(current);
    } catch (error) {
      if (allowMissing && error && typeof error === "object" && error.code === "ENOENT") return;
      throw error;
    }
    if (stat.isSymbolicLink()) throw new Error(`symlink refused: ${current}`);
  }
}

function canonicalRelative(root, absolute) {
  const realRoot = realpathSync(root);
  const real = realpathSync(absolute);
  if (!contained(realRoot, real)) throw new Error("path escapes the allowed root");
  return relative(realRoot, real).split(sep).join("/");
}

function walkFiles(root) {
  const files = [];
  function walk(current) {
    for (const name of readdirSync(current).sort()) {
      const path = join(current, name);
      const stat = lstatSync(path);
      if (stat.isSymbolicLink()) throw new Error(`symlink ${relative(root, path)}`);
      if (stat.isDirectory()) walk(path);
      else if (stat.isFile()) files.push(relative(root, path).split(sep).join("/"));
      else throw new Error(`unknown member ${relative(root, path)}`);
    }
  }
  walk(root);
  return files.sort();
}

export function verifyVendor() {
  const pin = readPin();
  if (pin.commit !== PINNED_COMMIT) throw new Error("ai-slop-lint commit pin drifted");
  if (pin.tree !== PINNED_TREE) throw new Error("ai-slop-lint tree pin drifted");
  assertNoSymlinkComponents(repoRoot, vendorRoot);
  if (!existsSync(vendorRoot) || !lstatSync(vendorRoot).isDirectory()) {
    throw new Error("vendored ai-slop-lint source is missing");
  }
  const expected = new Map();
  for (const line of readFileSync(checksumPath, "utf8").split("\n")) {
    if (!line.trim()) continue;
    const match = line.match(/^([0-9a-f]{64})  (.+)$/);
    if (!match) throw new Error(`invalid checksum line: ${line}`);
    expected.set(match[2], match[1]);
  }
  const present = walkFiles(vendorRoot);
  if (present.join("\n") !== [...expected.keys()].sort().join("\n")) {
    throw new Error("vendored ai-slop-lint file list drifted from the pin");
  }
  for (const rel of present) {
    const digest = createHash("sha256")
      .update(readFileSync(join(vendorRoot, rel)))
      .digest("hex");
    if (digest !== expected.get(rel)) throw new Error(`vendored checksum mismatch ${rel}`);
  }
  for (const required of ["LICENSE-MIT", "LICENSE-APACHE", "Cargo.toml", "Cargo.lock"]) {
    if (!present.includes(required)) throw new Error(`vendored source missing ${required}`);
  }
  return { pin, files: present.length };
}

function parseRustcVersion(text) {
  const match = String(text).match(/rustc (\d+)\.(\d+)\.(\d+)/);
  if (!match) return null;
  return { major: Number(match[1]), minor: Number(match[2]), patch: Number(match[3]) };
}

function versionAtLeast(version, min) {
  if (!version) return false;
  if (version.major !== min.major) return version.major > min.major;
  if (version.minor !== min.minor) return version.minor > min.minor;
  return version.patch >= min.patch;
}

function runCapture(command, args, options = {}) {
  return spawnSync(command, args, {
    encoding: "utf8",
    ...options,
  });
}

export function isolatedBuildEnv(extra = {}) {
  const env = {
    PATH: process.env.PATH ?? "",
    HOME: process.env.HOME ?? "",
    LANG: process.env.LANG ?? "C",
    TMPDIR: process.env.TMPDIR ?? "/tmp",
    CARGO_NET_OFFLINE: "true",
    CARGO_TERM_COLOR: "never",
  };
  if (process.env.RUSTUP_HOME) env.RUSTUP_HOME = process.env.RUSTUP_HOME;
  return { ...env, ...extra };
}

export function resolveRust() {
  const pin = readPin();
  const min = { major: 1, minor: 85, patch: 0 };
  const env = isolatedBuildEnv();
  const direct = runCapture("rustc", ["--version"], { env });
  if (direct.status === 0 && versionAtLeast(parseRustcVersion(direct.stdout), min)) {
    return { rustc: "rustc", cargo: "cargo", env: {} };
  }
  const pinned = runCapture("rustup", ["run", pin.rustVersion, "rustc", "--version"], { env });
  if (pinned.status === 0 && versionAtLeast(parseRustcVersion(pinned.stdout), min)) {
    return {
      rustc: "rustup",
      cargo: "rustup",
      env: { RUSTUP_TOOLCHAIN: pin.rustVersion },
      rustupArgs: ["run", pin.rustVersion],
    };
  }
  return null;
}

function assertRegularFile(path, label) {
  if (!existsSync(path)) return null;
  const stat = lstatSync(path);
  if (stat.isSymbolicLink()) throw new Error(`symlink refused: ${label}`);
  if (!stat.isFile()) throw new Error(`not a file: ${label}`);
  if (stat.nlink > 1) throw new Error(`hardlink refused: ${label}`);
  return path;
}

export function resolveBinary() {
  assertNoSymlinkComponents(repoRoot, binaryPath, { allowMissing: true });
  return assertRegularFile(binaryPath, binaryPath);
}

export function resolveTestBinary(testBin) {
  if (!testBin) return resolveBinary();
  return assertRegularFile(testBin, testBin);
}

export function cargoArgs(rust, extra) {
  if (rust.rustupArgs) return [...rust.rustupArgs, "cargo", ...extra];
  return extra;
}

export function cargoCommand(rust) {
  return rust.cargo;
}

export function ensureSafeDir(path) {
  assertNoSymlinkComponents(repoRoot, path, { allowMissing: true });
  mkdirSync(path, { recursive: true });
  assertNoSymlinkComponents(repoRoot, path);
  const stat = lstatSync(path);
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error(`unsafe directory ${path}`);
}

export function writeExclusiveAtomic(destination, data, mode = 0o755) {
  assertNoSymlinkComponents(repoRoot, dirname(destination), { allowMissing: true });
  ensureSafeDir(dirname(destination));
  if (existsSync(destination)) {
    const existing = lstatSync(destination);
    if (existing.isSymbolicLink()) throw new Error(`symlink refused: ${destination}`);
    if (!existing.isFile()) throw new Error(`not a file: ${destination}`);
    if (existing.nlink > 1) throw new Error(`hardlink refused: ${destination}`);
  }
  const temp = join(dirname(destination), `.ai-slop-lint-${randomUUID()}.tmp`);
  const fd = openSync(
    temp,
    constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW,
    mode,
  );
  try {
    try {
      if (fstatSync(fd).nlink !== 1) throw new Error(`hardlink refused: ${temp}`);
      writeSync(fd, data);
    } finally {
      closeSync(fd);
    }
    if (existsSync(destination)) {
      const existing = lstatSync(destination);
      if (existing.isSymbolicLink() || existing.nlink > 1) {
        throw new Error(`unsafe overwrite refused: ${destination}`);
      }
    }
    renameSync(temp, destination);
  } catch (error) {
    try {
      unlinkSync(temp);
    } catch {
      // Temp cleanup is best-effort after a refused write.
    }
    throw error;
  }
}

function readAllowedFile(absolute, inputPath) {
  if (!existsSync(absolute)) throw new Error(`file not found: ${inputPath}`);
  const stat = lstatSync(absolute);
  if (stat.isSymbolicLink()) throw new Error(`symlink refused: ${inputPath}`);
  if (!stat.isFile()) throw new Error(`not a file: ${inputPath}`);
  if (stat.nlink > 1) throw new Error(`hardlink refused: ${inputPath}`);
  if (stat.size > MAX_PROSE_BYTES) throw new Error(`file exceeds ${MAX_PROSE_BYTES} bytes`);
}

export function resolvePublicProse(inputPath) {
  if (!inputPath || inputPath === "-") {
    throw new Error("stdin and empty paths are refused");
  }
  const absolute = resolve(repoRoot, inputPath);
  if (!contained(repoRoot, absolute)) throw new Error("path escapes the repository");
  assertNoSymlinkComponents(repoRoot, absolute);
  readAllowedFile(absolute, inputPath);
  const rel = canonicalRelative(repoRoot, absolute);
  if (!PUBLIC_PROSE_SET.has(rel)) {
    throw new Error(`not a canonical public prose file: ${rel}`);
  }
  if (!rel.endsWith(".md")) throw new Error(`refused non-markdown input: ${rel}`);
  return { absolute: realpathSync(absolute), relative: rel };
}

export function resolveAgainstSnapshot(inputPath) {
  if (!inputPath || inputPath === "-") {
    throw new Error("stdin and empty paths are refused");
  }
  try {
    return resolvePublicProse(inputPath);
  } catch (error) {
    if (
      !(error instanceof Error) ||
      !error.message.startsWith("not a canonical public prose file")
    ) {
      throw error;
    }
  }
  const absolute = resolve(repoRoot, inputPath);
  if (!contained(snapshotRoot, absolute)) {
    throw new Error(
      "against snapshot must be canonical public prose or .cache/ai-slop-lint/against/*.md",
    );
  }
  assertNoSymlinkComponents(repoRoot, snapshotRoot, { allowMissing: false });
  assertNoSymlinkComponents(snapshotRoot, absolute);
  readAllowedFile(absolute, inputPath);
  const snapshotRel = canonicalRelative(snapshotRoot, absolute);
  if (snapshotRel.includes("/") || !snapshotRel.endsWith(".md")) {
    throw new Error(`refused against snapshot: ${snapshotRel}`);
  }
  const rootRel = canonicalRelative(repoRoot, snapshotRoot);
  if (rootRel !== ".cache/ai-slop-lint/against") {
    throw new Error("against snapshot root drifted");
  }
  return {
    absolute: realpathSync(absolute),
    relative: `${rootRel}/${snapshotRel}`,
  };
}

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function requireString(value, label) {
  if (typeof value !== "string") throw new Error(`malformed JSON: ${label} must be a string`);
  return value;
}

function requireInteger(value, label) {
  if (!Number.isInteger(value)) throw new Error(`malformed JSON: ${label} must be an integer`);
  return value;
}

function requireSafeToken(value, label) {
  const text = requireString(value, label);
  if (!SAFE_LOG_TOKEN.test(text) || text.includes("\n") || text.includes("\r")) {
    throw new Error(`malformed JSON: ${label} is not a safe log token`);
  }
  return text;
}

function parseFinding(value, label) {
  if (!isObject(value)) throw new Error(`malformed JSON: ${label} must be an object`);
  const id = requireSafeToken(value.id, `${label}.id`);
  if (!BUILTIN_RULE_IDS.has(id))
    throw new Error(`malformed JSON: ${label}.id is not a built-in rule`);
  const severity = requireSafeToken(value.severity, `${label}.severity`);
  if (!ALLOWED_SEVERITIES.has(severity)) {
    throw new Error(`malformed JSON: ${label}.severity is not allowed`);
  }
  return {
    id,
    line: requireInteger(value.line, `${label}.line`),
    col: requireInteger(value.col, `${label}.col`),
    severity,
  };
}

function pathMatches(reported, expectedPath) {
  if (!expectedPath) return true;
  const normalized = reported.split(sep).join("/");
  const expected = expectedPath.split(sep).join("/");
  return (
    normalized === expected ||
    normalized.endsWith(`/${expected}`) ||
    expected.endsWith(`/${normalized}`)
  );
}

export function parseToolJson(text, { mode, expectedPath } = {}) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("malformed JSON: output is not valid JSON");
  }
  if (!isObject(parsed)) throw new Error("malformed JSON: root must be an object");
  if (parsed.schema !== 1) throw new Error("malformed JSON: schema must be 1");
  if (Array.isArray(parsed.files)) {
    if (mode && mode !== "check") throw new Error("malformed JSON: expected revision report");
    if (parsed.files.length !== 1) throw new Error("malformed JSON: expected one file report");
    const files = parsed.files.map((file, index) => {
      if (!isObject(file)) throw new Error(`malformed JSON: files[${index}] must be an object`);
      if (!Array.isArray(file.findings)) {
        throw new Error(`malformed JSON: files[${index}].findings must be an array`);
      }
      const reported = requireString(file.file, `files[${index}].file`);
      if (!pathMatches(reported, expectedPath)) {
        throw new Error("malformed JSON: report path does not match the checked file");
      }
      const findings = file.findings.map((finding, findingIndex) =>
        parseFinding(finding, `files[${index}].findings[${findingIndex}]`),
      );
      const total = requireInteger(file.total, `files[${index}].total`);
      const omitted = requireInteger(file.omitted, `files[${index}].omitted`);
      if (omitted !== 0) throw new Error("malformed JSON: omitted findings are refused");
      if (total !== findings.length) {
        throw new Error("malformed JSON: finding count does not match total");
      }
      return { file: reported, findings, total, omitted };
    });
    return { kind: "check", files };
  }
  if (mode && mode !== "revision") throw new Error("malformed JSON: expected check report");
  if (!Array.isArray(parsed.dropped_anchors) || !Array.isArray(parsed.introduced)) {
    throw new Error("malformed JSON: unrecognized report shape");
  }
  if (!Array.isArray(parsed.remaining)) {
    throw new Error("malformed JSON: remaining must be an array");
  }
  const file = requireString(parsed.file, "file");
  if (!pathMatches(file, expectedPath)) {
    throw new Error("malformed JSON: report path does not match the checked file");
  }
  const introduced = parsed.introduced.map((finding, index) =>
    parseFinding(finding, `introduced[${index}]`),
  );
  const remaining = parsed.remaining.map((finding, index) =>
    parseFinding(finding, `remaining[${index}]`),
  );
  const newTotal = requireInteger(parsed.new_total, "new_total");
  if (newTotal !== remaining.length) {
    throw new Error("malformed JSON: remaining count does not match new_total");
  }
  if (introduced.length > remaining.length) {
    throw new Error("malformed JSON: introduced count exceeds remaining");
  }
  return {
    kind: "revision",
    file,
    introduced,
    remaining,
    dropped_anchors: parsed.dropped_anchors.map((anchor, index) => {
      if (!isObject(anchor)) throw new Error(`malformed JSON: dropped_anchors[${index}]`);
      const kind = requireSafeToken(anchor.kind, `dropped_anchors[${index}].kind`);
      if (!ALLOWED_ANCHOR_KINDS.has(kind)) {
        throw new Error(`malformed JSON: dropped_anchors[${index}].kind is not allowed`);
      }
      return {
        kind,
        value: requireString(anchor.value, `dropped_anchors[${index}].value`),
      };
    }),
  };
}

function assertSafeLogLine(line) {
  if (line.includes("\n") || line.includes("\r") || line.includes("::")) {
    throw new Error("refused unsafe log line");
  }
  return line;
}

export function summarizeReport(report, displayPath) {
  const safePath = requireSafeToken(displayPath, "displayPath");
  const lines = [];
  if (report.kind === "check") {
    const findings = report.files.flatMap((file) => file.findings);
    lines.push(
      assertSafeLogLine(
        `prose-check ${safePath}: ${findings.length} finding(s) (advisory; not a semantic proof)`,
      ),
    );
    for (const finding of findings) {
      lines.push(assertSafeLogLine(`  ${finding.id} ${safePath}:${finding.line}:${finding.col}`));
    }
    return { lines, findingCount: findings.length, droppedCount: 0 };
  }
  lines.push(
    assertSafeLogLine(
      `prose-check ${safePath}: ${report.introduced.length} introduced, ${report.dropped_anchors.length} dropped anchor(s) (advisory; not a semantic proof)`,
    ),
  );
  for (const finding of report.introduced) {
    lines.push(
      assertSafeLogLine(`  introduced ${finding.id} ${safePath}:${finding.line}:${finding.col}`),
    );
  }
  for (const finding of report.remaining) {
    lines.push(
      assertSafeLogLine(`  remaining ${finding.id} ${safePath}:${finding.line}:${finding.col}`),
    );
  }
  for (const anchor of report.dropped_anchors) {
    lines.push(assertSafeLogLine(`  dropped ${anchor.kind}`));
  }
  return {
    lines,
    findingCount: report.remaining.length,
    droppedCount: report.dropped_anchors.length,
  };
}

export function classifyToolExit(status, signal) {
  if (signal) return "failure";
  if (status === 0 || status === 1) return "advisory";
  return "failure";
}

export function isolatedToolEnv() {
  return {
    PATH: process.env.PATH ?? "",
    HOME: process.env.HOME ?? "",
    LANG: process.env.LANG ?? "C",
    TMPDIR: process.env.TMPDIR ?? "/tmp",
  };
}
