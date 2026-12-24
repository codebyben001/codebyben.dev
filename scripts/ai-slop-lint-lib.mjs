import { createHash, randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import {
  closeSync,
  constants,
  existsSync,
  fstatSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  unlinkSync,
  writeSync,
} from "node:fs";
import { tmpdir } from "node:os";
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
export const MAX_TOOL_OUTPUT_BYTES = 4 * 1024 * 1024;
export const MAX_PUBLIC_ERROR_CHARS = 160;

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

export const PROFILES = new Set(["general", "agent", "readme", "blog", "email", "chat", "social"]);

const PUBLIC_PROSE_SET = new Set(PUBLIC_PROSE_FILES);
const ALLOWED_SEVERITIES = new Set(["error", "warn", "advise"]);
const ALLOWED_FAMILIES = new Set([
  "residue",
  "contrast",
  "preface",
  "rhetoric",
  "cliche",
  "hype",
  "dash",
  "structure",
  "cadence",
]);
const ALLOWED_ACTIONS = new Set([
  "cut",
  "state-directly",
  "add-specific",
  "merge",
  "specify",
  "vary",
]);
const ALLOWED_ANCHOR_KINDS = new Set(["number", "code", "url", "identifier", "negation"]);
const SAFE_LOG_TOKEN = /^[A-Za-z0-9._:/-]+$/;
const CHECK_ROOT_KEYS = ["schema", "files"];
const CHECK_FILE_KEYS = [
  "file",
  "profile",
  "words",
  "sentences",
  "total",
  "omitted",
  "summary",
  "findings",
];
const SUMMARY_KEYS = ["error", "warn", "advise"];
const FINDING_KEYS = [
  "id",
  "family",
  "pack",
  "severity",
  "action",
  "span",
  "line",
  "col",
  "col_utf16",
  "excerpt",
  "why",
  "guidance",
];
const REVISION_ROOT_KEYS = [
  "schema",
  "file",
  "profile",
  "old_total",
  "new_total",
  "resolved",
  "introduced",
  "dropped_anchors",
  "remaining",
];
const PUBLIC_ERRORS = new Set([
  "unknown command",
  "invalid --profile",
  "missing --against path",
  "refused config pack or init",
  "unknown option",
  "unexpected extra argument",
  "check requires a file",
  "brief takes no file",
  "brief does not take --against",
  "stdin and empty paths are refused",
  "path escapes the repository",
  "path escapes the allowed root",
  "symlink refused",
  "hardlink refused",
  "not a file",
  "not a directory",
  "file not found",
  "not a canonical public prose file",
  "refused non-markdown input",
  "against snapshot must be canonical public prose or a cache snapshot",
  "refused against snapshot",
  "against snapshot root drifted",
  "input exceeds size cap",
  "could not run ai-slop-lint",
  "ai-slop-lint brief failed",
  "ai-slop-lint exited abnormally or with a usage error",
  "malformed JSON",
  "tool output exceeds size cap",
  "exit status does not match --fail-on advise",
  "unsafe overwrite refused",
  "release binary is not a regular file",
  "installed binary is not a regular exclusive file",
  "ai-slop-lint build failed",
  "untrusted cargo config refused",
  "vendored source drifted",
  "Rust 1.85.0 or newer is required to build the pinned ai-slop-lint source",
  "tool failure",
]);

export function pathsFor(root = repoRoot) {
  const resolvedRoot = resolve(root);
  const resolvedCache = join(resolvedRoot, ".cache", "ai-slop-lint");
  return {
    repoRoot: resolvedRoot,
    pinPath: join(resolvedRoot, "scripts", "ai-slop-lint.pin.json"),
    checksumPath: join(resolvedRoot, "scripts", "ai-slop-lint.sha256"),
    vendorRoot: join(resolvedRoot, "vendor", "ai-slop-lint"),
    cacheRoot: resolvedCache,
    snapshotRoot: join(resolvedCache, "against"),
    binaryPath: join(
      resolvedCache,
      "bin",
      process.platform === "win32" ? "ai-slop-lint.exe" : "ai-slop-lint",
    ),
  };
}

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
  if (rootStat.isSymbolicLink()) throw new Error("symlink refused");
  if (!rootStat.isDirectory() && resolvedRoot !== resolvedTarget) {
    throw new Error("not a directory");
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
    if (stat.isSymbolicLink()) throw new Error("symlink refused");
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
      if (stat.isSymbolicLink()) throw new Error("vendored source drifted");
      if (stat.isDirectory()) walk(path);
      else if (stat.isFile()) files.push(relative(root, path).split(sep).join("/"));
      else throw new Error("vendored source drifted");
    }
  }
  walk(root);
  return files.sort();
}

function posixMode(stat) {
  return stat.mode & 0o777;
}

function verifyTrackedVendorModes(root, vendor, present) {
  if (process.platform === "win32") return;
  for (const rel of present) {
    const stat = lstatSync(join(vendor, rel));
    if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1) {
      throw new Error("vendored source drifted");
    }
    if (posixMode(stat) !== 0o644) throw new Error("vendored source drifted");
  }
  const listed = spawnSync("git", ["-C", root, "ls-files", "-s", "--", "vendor/ai-slop-lint"], {
    encoding: "utf8",
    env: isolatedToolEnv(),
  });
  if (listed.status !== 0 || listed.error) return;
  const tracked = new Map();
  for (const line of listed.stdout.split("\n")) {
    if (!line.trim()) continue;
    const match = line.match(/^([0-9]{6}) [0-9a-f]+ [0-3]\tvendor\/ai-slop-lint\/(.+)$/);
    if (!match) throw new Error("vendored source drifted");
    tracked.set(match[2], match[1]);
  }
  if (tracked.size === 0) return;
  if ([...tracked.keys()].sort().join("\n") !== present.join("\n")) {
    throw new Error("vendored source drifted");
  }
  for (const rel of present) {
    if (tracked.get(rel) !== "100644") throw new Error("vendored source drifted");
  }
}

export function verifyVendor(root = repoRoot) {
  const paths = pathsFor(root);
  const pin = JSON.parse(readFileSync(paths.pinPath, "utf8"));
  if (pin.commit !== PINNED_COMMIT) throw new Error("vendored source drifted");
  if (pin.tree !== PINNED_TREE) throw new Error("vendored source drifted");
  assertNoSymlinkComponents(paths.repoRoot, paths.vendorRoot);
  if (!existsSync(paths.vendorRoot) || !lstatSync(paths.vendorRoot).isDirectory()) {
    throw new Error("vendored source drifted");
  }
  const expected = new Map();
  for (const line of readFileSync(paths.checksumPath, "utf8").split("\n")) {
    if (!line.trim()) continue;
    const match = line.match(/^([0-9a-f]{64})  (.+)$/);
    if (!match) throw new Error("vendored source drifted");
    expected.set(match[2], match[1]);
  }
  const present = walkFiles(paths.vendorRoot);
  if (present.join("\n") !== [...expected.keys()].sort().join("\n")) {
    throw new Error("vendored source drifted");
  }
  for (const rel of present) {
    const digest = createHash("sha256")
      .update(readFileSync(join(paths.vendorRoot, rel)))
      .digest("hex");
    if (digest !== expected.get(rel)) throw new Error("vendored source drifted");
  }
  verifyTrackedVendorModes(paths.repoRoot, paths.vendorRoot, present);
  for (const required of ["LICENSE-MIT", "LICENSE-APACHE", "Cargo.toml", "Cargo.lock"]) {
    if (!present.includes(required)) throw new Error("vendored source drifted");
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

function assertRegularFile(path) {
  if (!existsSync(path)) return null;
  const stat = lstatSync(path);
  if (stat.isSymbolicLink()) throw new Error("symlink refused");
  if (!stat.isFile()) throw new Error("not a file");
  if (stat.nlink > 1) throw new Error("hardlink refused");
  return path;
}

export function resolveBinary(root = repoRoot) {
  const paths = pathsFor(root);
  assertNoSymlinkComponents(paths.repoRoot, paths.binaryPath, { allowMissing: true });
  return assertRegularFile(paths.binaryPath);
}

export function resolveTestBinary(testBin) {
  if (!testBin) return resolveBinary();
  return assertRegularFile(testBin);
}

export function cargoArgs(rust, extra) {
  if (rust.rustupArgs) return [...rust.rustupArgs, "cargo", ...extra];
  return extra;
}

export function cargoCommand(rust) {
  return rust.cargo;
}

export function ensureSafeDir(path, root = repoRoot) {
  assertNoSymlinkComponents(root, path, { allowMissing: true });
  mkdirSync(path, { recursive: true });
  assertNoSymlinkComponents(root, path);
  const stat = lstatSync(path);
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error("not a directory");
}

function cargoConfigCandidates(dir) {
  return [join(dir, ".cargo", "config.toml"), join(dir, ".cargo", "config")];
}

export function assertNoUntrustedCargoConfig(cwd, cargoHome) {
  const starts = [resolve(cwd), resolve(cargoHome)];
  for (const start of starts) {
    for (const candidate of [
      join(start, "config.toml"),
      join(start, "config"),
      ...cargoConfigCandidates(start),
    ]) {
      if (existsSync(candidate)) throw new Error("untrusted cargo config refused");
    }
    let current = start;
    while (true) {
      for (const candidate of cargoConfigCandidates(current)) {
        if (existsSync(candidate)) throw new Error("untrusted cargo config refused");
      }
      const parent = dirname(current);
      if (parent === current) break;
      current = parent;
    }
  }
}

export function createIsolatedBuildDirs() {
  const root = mkdtempSync(join(tmpdir(), "ai-slop-lint-build-"));
  const cargoHome = join(root, "cargo-home");
  const targetDir = join(root, "target");
  mkdirSync(cargoHome, { recursive: true });
  mkdirSync(targetDir, { recursive: true });
  assertNoUntrustedCargoConfig(root, cargoHome);
  return { root, cargoHome, targetDir };
}

export function removeIsolatedBuildDirs(isolated) {
  if (!isolated?.root) return;
  rmSync(isolated.root, { recursive: true, force: true });
}

export function writeExclusiveAtomic(destination, data, mode = 0o755, root = repoRoot) {
  assertNoSymlinkComponents(root, dirname(destination), { allowMissing: true });
  ensureSafeDir(dirname(destination), root);
  if (existsSync(destination)) {
    const existing = lstatSync(destination);
    if (existing.isSymbolicLink()) throw new Error("symlink refused");
    if (!existing.isFile()) throw new Error("not a file");
    if (existing.nlink > 1) throw new Error("hardlink refused");
  }
  const temp = join(dirname(destination), `.ai-slop-lint-${randomUUID()}.tmp`);
  const fd = openSync(
    temp,
    constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW,
    mode,
  );
  try {
    try {
      if (fstatSync(fd).nlink !== 1) throw new Error("hardlink refused");
      writeSync(fd, data);
    } finally {
      closeSync(fd);
    }
    if (existsSync(destination)) {
      const existing = lstatSync(destination);
      if (existing.isSymbolicLink() || existing.nlink > 1) {
        throw new Error("unsafe overwrite refused");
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
  if (!existsSync(absolute)) throw new Error("file not found");
  const stat = lstatSync(absolute);
  if (stat.isSymbolicLink()) throw new Error("symlink refused");
  if (!stat.isFile()) throw new Error("not a file");
  if (stat.nlink > 1) throw new Error("hardlink refused");
  if (stat.size > MAX_PROSE_BYTES) throw new Error("input exceeds size cap");
  return inputPath;
}

export function resolvePublicProse(inputPath, root = repoRoot) {
  const paths = pathsFor(root);
  if (!inputPath || inputPath === "-") {
    throw new Error("stdin and empty paths are refused");
  }
  const absolute = resolve(paths.repoRoot, inputPath);
  if (!contained(paths.repoRoot, absolute)) throw new Error("path escapes the repository");
  assertNoSymlinkComponents(paths.repoRoot, absolute);
  readAllowedFile(absolute, inputPath);
  const rel = canonicalRelative(paths.repoRoot, absolute);
  if (!PUBLIC_PROSE_SET.has(rel)) {
    throw new Error("not a canonical public prose file");
  }
  if (!rel.endsWith(".md")) throw new Error("refused non-markdown input");
  return { absolute: realpathSync(absolute), relative: rel };
}

export function resolveAgainstSnapshot(inputPath, root = repoRoot) {
  const paths = pathsFor(root);
  if (!inputPath || inputPath === "-") {
    throw new Error("stdin and empty paths are refused");
  }
  try {
    return resolvePublicProse(inputPath, root);
  } catch (error) {
    if (!(error instanceof Error) || error.message !== "not a canonical public prose file") {
      throw error;
    }
  }
  const absolute = resolve(paths.repoRoot, inputPath);
  if (!contained(paths.snapshotRoot, absolute)) {
    throw new Error("against snapshot must be canonical public prose or a cache snapshot");
  }
  assertNoSymlinkComponents(paths.repoRoot, paths.snapshotRoot, { allowMissing: false });
  assertNoSymlinkComponents(paths.snapshotRoot, absolute);
  readAllowedFile(absolute, inputPath);
  const snapshotRel = canonicalRelative(paths.snapshotRoot, absolute);
  if (snapshotRel.includes("/") || !snapshotRel.endsWith(".md")) {
    throw new Error("refused against snapshot");
  }
  const rootRel = canonicalRelative(paths.repoRoot, paths.snapshotRoot);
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

function exactKeys(value, required, optional = []) {
  const keys = Object.keys(value);
  const allowed = new Set([...required, ...optional]);
  if (required.some((key) => !Object.hasOwn(value, key))) {
    throw new Error("malformed JSON");
  }
  if (keys.some((key) => !allowed.has(key))) throw new Error("malformed JSON");
}

function requireString(value) {
  if (typeof value !== "string") throw new Error("malformed JSON");
  return value;
}

function requireSafeInteger(value, { min = 0 } = {}) {
  if (!Number.isSafeInteger(value) || value < min) throw new Error("malformed JSON");
  return value;
}

function requirePositiveSafeInteger(value) {
  return requireSafeInteger(value, { min: 1 });
}

function requireSafeToken(value) {
  const text = requireString(value);
  if (!SAFE_LOG_TOKEN.test(text) || text.includes("\n") || text.includes("\r")) {
    throw new Error("malformed JSON");
  }
  return text;
}

function requirePlainText(value) {
  const text = requireString(value);
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(text)) {
    throw new Error("malformed JSON");
  }
  return text;
}

function normalizePath(value) {
  return requireString(value).split(sep).join("/");
}

function parseFinding(value) {
  if (!isObject(value)) throw new Error("malformed JSON");
  exactKeys(value, FINDING_KEYS, ["detail"]);
  const id = requireSafeToken(value.id);
  if (!BUILTIN_RULE_IDS.has(id)) throw new Error("malformed JSON");
  const family = requireSafeToken(value.family);
  if (!ALLOWED_FAMILIES.has(family)) throw new Error("malformed JSON");
  if (requireSafeToken(value.pack) !== "core") throw new Error("malformed JSON");
  const severity = requireSafeToken(value.severity);
  if (!ALLOWED_SEVERITIES.has(severity)) throw new Error("malformed JSON");
  const action = requireSafeToken(value.action);
  if (!ALLOWED_ACTIONS.has(action)) throw new Error("malformed JSON");
  if (!Array.isArray(value.span) || value.span.length !== 2) throw new Error("malformed JSON");
  const start = requireSafeInteger(value.span[0], { min: 0 });
  const end = requireSafeInteger(value.span[1], { min: 0 });
  if (end < start) throw new Error("malformed JSON");
  requirePlainText(value.excerpt);
  requirePlainText(value.why);
  requirePlainText(value.guidance);
  if (Object.hasOwn(value, "detail")) requirePlainText(value.detail);
  return {
    id,
    line: requirePositiveSafeInteger(value.line),
    col: requirePositiveSafeInteger(value.col),
    col_utf16: requirePositiveSafeInteger(value.col_utf16),
    severity,
    span: [start, end],
  };
}

function findingKey(finding) {
  return `${finding.id}:${finding.line}:${finding.col}:${finding.span[0]}:${finding.span[1]}`;
}

function parseDroppedAnchor(value) {
  if (!isObject(value)) throw new Error("malformed JSON");
  exactKeys(value, ["kind", "value"]);
  const kind = requireSafeToken(value.kind);
  if (!ALLOWED_ANCHOR_KINDS.has(kind)) throw new Error("malformed JSON");
  const text = requirePlainText(value.value);
  if (text.includes("\n") || text.includes("\r")) throw new Error("malformed JSON");
  return { kind, value: text };
}

export function parseToolJson(text, { mode, expectedPath, expectedProfile, exitStatus } = {}) {
  if (typeof text !== "string") throw new Error("malformed JSON");
  if (Buffer.byteLength(text, "utf8") > MAX_TOOL_OUTPUT_BYTES) {
    throw new Error("tool output exceeds size cap");
  }
  if (mode !== "check" && mode !== "revision") throw new Error("malformed JSON");
  if (!expectedPath || !expectedProfile || !PROFILES.has(expectedProfile)) {
    throw new Error("malformed JSON");
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("malformed JSON");
  }
  if (!isObject(parsed)) throw new Error("malformed JSON");
  if (parsed.schema !== 1) throw new Error("malformed JSON");
  const hasCheck = Object.hasOwn(parsed, "files");
  const hasRevision =
    Object.hasOwn(parsed, "dropped_anchors") ||
    Object.hasOwn(parsed, "introduced") ||
    Object.hasOwn(parsed, "remaining") ||
    Object.hasOwn(parsed, "resolved");
  if (hasCheck && hasRevision) throw new Error("malformed JSON");
  let report;
  if (mode === "check") {
    if (!hasCheck || hasRevision) throw new Error("malformed JSON");
    exactKeys(parsed, CHECK_ROOT_KEYS);
    if (!Array.isArray(parsed.files) || parsed.files.length !== 1) {
      throw new Error("malformed JSON");
    }
    const files = parsed.files.map((file) => {
      if (!isObject(file)) throw new Error("malformed JSON");
      exactKeys(file, CHECK_FILE_KEYS);
      if (normalizePath(file.file) !== normalizePath(expectedPath)) {
        throw new Error("malformed JSON");
      }
      if (requireSafeToken(file.profile) !== expectedProfile) throw new Error("malformed JSON");
      requireSafeInteger(file.words, { min: 0 });
      requireSafeInteger(file.sentences, { min: 0 });
      if (!Array.isArray(file.findings)) throw new Error("malformed JSON");
      const findings = file.findings.map((finding) => parseFinding(finding));
      const total = requireSafeInteger(file.total, { min: 0 });
      const omitted = requireSafeInteger(file.omitted, { min: 0 });
      if (omitted !== 0) throw new Error("malformed JSON");
      if (total !== findings.length) throw new Error("malformed JSON");
      if (!isObject(file.summary)) throw new Error("malformed JSON");
      exactKeys(file.summary, SUMMARY_KEYS);
      const counts = { error: 0, warn: 0, advise: 0 };
      for (const finding of findings) counts[finding.severity] += 1;
      for (const severity of SUMMARY_KEYS) {
        if (requireSafeInteger(file.summary[severity], { min: 0 }) !== counts[severity]) {
          throw new Error("malformed JSON");
        }
      }
      return { file: file.file, findings, total, omitted, profile: file.profile };
    });
    report = { kind: "check", files };
  } else {
    if (!hasRevision || hasCheck) throw new Error("malformed JSON");
    exactKeys(parsed, REVISION_ROOT_KEYS);
    if (normalizePath(parsed.file) !== normalizePath(expectedPath)) {
      throw new Error("malformed JSON");
    }
    if (requireSafeToken(parsed.profile) !== expectedProfile) throw new Error("malformed JSON");
    if (!Array.isArray(parsed.resolved) || !Array.isArray(parsed.introduced)) {
      throw new Error("malformed JSON");
    }
    if (!Array.isArray(parsed.remaining) || !Array.isArray(parsed.dropped_anchors)) {
      throw new Error("malformed JSON");
    }
    const resolved = parsed.resolved.map((id) => {
      const token = requireSafeToken(id);
      if (!BUILTIN_RULE_IDS.has(token)) throw new Error("malformed JSON");
      return token;
    });
    if (new Set(resolved).size !== resolved.length) throw new Error("malformed JSON");
    const introduced = parsed.introduced.map((finding) => parseFinding(finding));
    const remaining = parsed.remaining.map((finding) => parseFinding(finding));
    const remainingKeys = new Set(remaining.map(findingKey));
    if (remainingKeys.size !== remaining.length) throw new Error("malformed JSON");
    for (const finding of introduced) {
      if (!remainingKeys.has(findingKey(finding))) throw new Error("malformed JSON");
    }
    const remainingIds = new Set(remaining.map((finding) => finding.id));
    for (const id of resolved) {
      if (remainingIds.has(id)) throw new Error("malformed JSON");
    }
    const oldTotal = requireSafeInteger(parsed.old_total, { min: 0 });
    const newTotal = requireSafeInteger(parsed.new_total, { min: 0 });
    if (newTotal !== remaining.length) throw new Error("malformed JSON");
    if (introduced.length > remaining.length) throw new Error("malformed JSON");
    report = {
      kind: "revision",
      file: parsed.file,
      profile: parsed.profile,
      old_total: oldTotal,
      new_total: newTotal,
      resolved,
      introduced,
      remaining,
      dropped_anchors: parsed.dropped_anchors.map((anchor) => parseDroppedAnchor(anchor)),
    };
  }
  if (exitStatus !== undefined) assertExitMatchesReport(exitStatus, report);
  return report;
}

export function reportHasAdviseFindings(report) {
  if (report.kind === "check") return report.files[0].findings.length > 0;
  return report.remaining.length > 0 || report.dropped_anchors.length > 0;
}

export function assertExitMatchesReport(status, report) {
  if (status !== 0 && status !== 1) throw new Error("exit status does not match --fail-on advise");
  const failed = reportHasAdviseFindings(report);
  if ((status === 1) !== failed) {
    throw new Error("exit status does not match --fail-on advise");
  }
}

function assertSafeLogLine(line) {
  if (line.includes("\n") || line.includes("\r") || line.includes("::")) {
    throw new Error("malformed JSON");
  }
  return line;
}

export function summarizeReport(report, displayPath) {
  const safePath = requireSafeToken(displayPath);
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

export function publicErrorReason(error) {
  const raw = error instanceof Error ? error.message : "tool failure";
  const trimmed = raw
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (PUBLIC_ERRORS.has(trimmed)) return trimmed.slice(0, MAX_PUBLIC_ERROR_CHARS);
  for (const allowed of PUBLIC_ERRORS) {
    if (trimmed === allowed || trimmed.startsWith(`${allowed}:`)) {
      return allowed;
    }
  }
  if (trimmed.startsWith("malformed JSON")) return "malformed JSON";
  return "tool failure";
}

export function formatPublicFailure(reason, json) {
  const safe = publicErrorReason(reason instanceof Error ? reason : new Error(String(reason)));
  if (json) return `${JSON.stringify({ failed: true, reason: safe, advisory: false })}\n`;
  return `prose-check failed: ${safe}\n`;
}
