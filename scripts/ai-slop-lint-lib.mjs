import { createHash, randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  closeSync,
  constants,
  existsSync,
  fchmodSync,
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
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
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
export const binaryDigestPath = `${binaryPath}.sha256`;
export const RELATIVE_BINARY =
  process.platform === "win32"
    ? ".cache/ai-slop-lint/bin/ai-slop-lint.exe"
    : ".cache/ai-slop-lint/bin/ai-slop-lint";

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
  "untrusted temporary directory",
  "untrusted toolchain",
  "selected toolchain is missing",
  "selected toolchain is unsupported",
  "selected toolchain name is invalid",
  "selected SDK path is invalid",
  "cached binary is not authentic",
  "incomplete write",
  "Rust 1.85.0 or newer is required to build the pinned ai-slop-lint source",
  "tool failure",
]);

export function pathsFor(root = repoRoot) {
  const resolvedRoot = resolve(root);
  const resolvedCache = join(resolvedRoot, ".cache", "ai-slop-lint");
  const resolvedBinary = join(
    resolvedCache,
    "bin",
    process.platform === "win32" ? "ai-slop-lint.exe" : "ai-slop-lint",
  );
  return {
    repoRoot: resolvedRoot,
    pinPath: join(resolvedRoot, "scripts", "ai-slop-lint.pin.json"),
    checksumPath: join(resolvedRoot, "scripts", "ai-slop-lint.sha256"),
    vendorRoot: join(resolvedRoot, "vendor", "ai-slop-lint"),
    cacheRoot: resolvedCache,
    snapshotRoot: join(resolvedCache, "against"),
    binaryPath: resolvedBinary,
    binaryDigestPath: `${resolvedBinary}.sha256`,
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

function lstatMaybe(path) {
  try {
    return lstatSync(path);
  } catch (error) {
    if (error && typeof error === "object" && error.code === "ENOENT") return null;
    throw error;
  }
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
    const stat = lstatMaybe(current);
    if (!stat) {
      if (allowMissing) return;
      throw new Error("file not found");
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

function gitBlobHash(data) {
  return createHash("sha1").update(`blob ${data.length}\0`).update(data).digest();
}

function gitTreeSortKey(entry) {
  return entry.tree ? `${entry.name}/` : entry.name;
}

export function computeGitTree(root) {
  function hashDir(current) {
    const entries = [];
    for (const name of readdirSync(current)) {
      const path = join(current, name);
      const stat = lstatSync(path);
      if (stat.isSymbolicLink()) throw new Error("vendored source drifted");
      if (stat.isDirectory()) {
        entries.push({ name, tree: true, mode: "40000", hash: hashDir(path) });
      } else if (stat.isFile()) {
        const mode =
          process.platform !== "win32" && (stat.mode & 0o111) !== 0 ? "100755" : "100644";
        entries.push({ name, tree: false, mode, hash: gitBlobHash(readFileSync(path)) });
      } else {
        throw new Error("vendored source drifted");
      }
    }
    entries.sort((left, right) => {
      const a = gitTreeSortKey(left);
      const b = gitTreeSortKey(right);
      return a < b ? -1 : a > b ? 1 : 0;
    });
    const body = Buffer.concat(
      entries.map((entry) =>
        Buffer.concat([Buffer.from(`${entry.mode} ${entry.name}\0`), entry.hash]),
      ),
    );
    return createHash("sha1").update(`tree ${body.length}\0`).update(body).digest();
  }
  return hashDir(root).toString("hex");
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
  if (computeGitTree(paths.vendorRoot) !== PINNED_TREE) {
    throw new Error("vendored source drifted");
  }
  for (const required of ["LICENSE-MIT", "LICENSE-APACHE", "Cargo.toml", "Cargo.lock"]) {
    if (!present.includes(required)) throw new Error("vendored source drifted");
  }
  return { pin, files: present.length };
}

const SAFE_TOOLCHAIN_NAME = /^[A-Za-z0-9][A-Za-z0-9._+-]{0,99}$/;
const MIN_RUSTC = { major: 1, minor: 85, patch: 0 };

function isSafeToolchainName(value) {
  return typeof value === "string" && SAFE_TOOLCHAIN_NAME.test(value);
}

function explicitRustupToolchain() {
  if (!Object.hasOwn(process.env, "RUSTUP_TOOLCHAIN")) return null;
  const raw = process.env.RUSTUP_TOOLCHAIN;
  if (raw === undefined || raw === "") return null;
  if (!isSafeToolchainName(raw)) throw new Error("selected toolchain name is invalid");
  return raw;
}

function validatedAbsDir(value) {
  if (typeof value !== "string" || value.length === 0 || value.length > 4096) return null;
  if (/[\u0000-\u001f\u007f]/.test(value) || !isAbsolute(value)) return null;
  try {
    const real = realpathSync(value);
    const stat = lstatSync(real);
    if (!stat.isDirectory() || stat.isSymbolicLink()) return null;
    return real;
  } catch {
    return null;
  }
}

function hasDirectoryToolchain(cwd) {
  let current;
  try {
    current = realpathSync(cwd);
  } catch {
    return false;
  }
  while (true) {
    if (
      existsSync(join(current, "rust-toolchain.toml")) ||
      existsSync(join(current, "rust-toolchain"))
    ) {
      return true;
    }
    const parent = dirname(current);
    if (parent === current) return false;
    current = parent;
  }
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
    TMPDIR: trustedTmpRoot(),
    CARGO_NET_OFFLINE: "true",
    CARGO_TERM_COLOR: "never",
    RUSTUP_AUTO_INSTALL: "0",
  };
  if (process.env.RUSTUP_HOME) env.RUSTUP_HOME = process.env.RUSTUP_HOME;
  const selected = explicitRustupToolchain();
  if (selected) env.RUSTUP_TOOLCHAIN = selected;
  if (process.platform === "darwin") {
    for (const key of ["SDKROOT", "DEVELOPER_DIR"]) {
      if (!process.env[key]) continue;
      const validated = validatedAbsDir(process.env[key]);
      if (!validated) throw new Error("selected SDK path is invalid");
      env[key] = validated;
    }
  }
  const merged = { ...env, ...extra };
  if (Object.hasOwn(merged, "RUSTUP_TOOLCHAIN")) {
    const value = merged.RUSTUP_TOOLCHAIN;
    if (value === undefined || value === "") delete merged.RUSTUP_TOOLCHAIN;
    else if (!isSafeToolchainName(value)) throw new Error("selected toolchain name is invalid");
  }
  merged.RUSTUP_AUTO_INSTALL = "0";
  return merged;
}

function findOnPath(command) {
  const pathValue = process.env.PATH ?? "";
  for (const dir of pathValue.split(":")) {
    if (!dir) continue;
    const candidate = isAbsolute(dir) ? join(dir, command) : resolve(dir, command);
    const stat = lstatMaybe(candidate);
    if (!stat) continue;
    try {
      const real = realpathSync(candidate);
      const realStat = lstatSync(real);
      if (realStat.isFile() && !realStat.isSymbolicLink()) return real;
    } catch {
      continue;
    }
  }
  return null;
}

function trustedBinary(path) {
  if (!path) return null;
  const real = realpathSync(path);
  const stat = lstatSync(real);
  if (!stat.isFile() || stat.isSymbolicLink()) throw new Error("untrusted toolchain");
  return real;
}

function parseInstalledToolchains(text) {
  const names = [];
  for (const line of String(text).split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || /^no installed toolchains/i.test(trimmed)) continue;
    const name = trimmed.split(/\s+/)[0];
    if (isSafeToolchainName(name)) names.push(name);
  }
  return names;
}

function installedToolchainMatches(requested, installed) {
  return installed === requested || installed.startsWith(`${requested}-`);
}

function isolatedRustupListEnv() {
  const env = isolatedBuildEnv();
  delete env.RUSTUP_TOOLCHAIN;
  env.RUSTUP_AUTO_INSTALL = "0";
  return env;
}

function listInstalledToolchains(cwd) {
  const rustup = findOnPath("rustup");
  if (!rustup) return [];
  const listed = runCapture(rustup, ["toolchain", "list"], {
    env: isolatedRustupListEnv(),
    cwd,
  });
  if (listed.status !== 0) return [];
  return parseInstalledToolchains(listed.stdout);
}

function rustupHasToolchain(channel, cwd) {
  if (!isSafeToolchainName(channel)) return false;
  return listInstalledToolchains(cwd).some((name) => installedToolchainMatches(channel, name));
}

function rustupWhich(command, toolchain, cwd) {
  const rustup = findOnPath("rustup");
  if (!rustup) return null;
  if (toolchain) {
    if (!isSafeToolchainName(toolchain) || !rustupHasToolchain(toolchain, cwd)) return null;
  } else {
    const active = rustupActiveToolchain(cwd);
    if (!active || !rustupHasToolchain(active, cwd)) return null;
  }
  const args = toolchain ? ["which", "--toolchain", toolchain, command] : ["which", command];
  const found = runCapture(rustup, args, {
    env: isolatedBuildEnv(),
    cwd,
  });
  if (found.status !== 0) return null;
  const path = found.stdout.trim();
  if (!path) return null;
  return trustedBinary(path);
}

function rustupActiveToolchain(cwd) {
  const rustup = findOnPath("rustup");
  if (!rustup) return null;
  const shown = runCapture(rustup, ["show", "active-toolchain"], {
    env: isolatedBuildEnv(),
    cwd,
  });
  if (shown.status !== 0) return null;
  const name = shown.stdout.trim().split(/\s+/)[0];
  return isSafeToolchainName(name) ? name : null;
}

function requireSelectedToolchain(rustc, cargo, extraEnv = {}) {
  if (!rustc || !cargo) throw new Error("selected toolchain is missing");
  const accepted = acceptToolchain(rustc, cargo, extraEnv);
  if (!accepted) throw new Error("selected toolchain is unsupported");
  return accepted;
}

function verifyToolchainPair(rustc, cargo) {
  const env = isolatedBuildEnv();
  const rustcVersion = runCapture(rustc, ["--version"], { env });
  const cargoVersion = runCapture(cargo, ["--version"], { env });
  if (rustcVersion.status !== 0 || cargoVersion.status !== 0) {
    throw new Error("untrusted toolchain");
  }
  const parsed = parseRustcVersion(rustcVersion.stdout);
  if (!versionAtLeast(parsed, MIN_RUSTC)) {
    throw new Error("untrusted toolchain");
  }
  const rustcSysroot = runCapture(rustc, ["--print", "sysroot"], { env });
  if (rustcSysroot.status !== 0) throw new Error("untrusted toolchain");
  const sysroot = realpathSync(rustcSysroot.stdout.trim());
  const cargoReal = realpathSync(cargo);
  if (!contained(sysroot, cargoReal) && dirname(cargoReal) !== dirname(realpathSync(rustc))) {
    const rustupHome = process.env.RUSTUP_HOME
      ? realpathSync(process.env.RUSTUP_HOME)
      : join(process.env.HOME ?? "", ".rustup");
    if (!contained(rustupHome, cargoReal) || !contained(rustupHome, realpathSync(rustc))) {
      throw new Error("untrusted toolchain");
    }
  }
  return parsed;
}

function acceptToolchain(rustc, cargo, extraEnv = {}) {
  const version = runCapture(rustc, ["--version"], { env: isolatedBuildEnv() });
  if (version.status !== 0 || !versionAtLeast(parseRustcVersion(version.stdout), MIN_RUSTC)) {
    return null;
  }
  verifyToolchainPair(rustc, cargo);
  return { rustc, cargo, env: { ...extraEnv, RUSTC: rustc } };
}

export function resolveRust(cwd = repoRoot) {
  const pin = readPin();
  const explicit = explicitRustupToolchain();
  if (explicit) {
    if (!rustupHasToolchain(explicit, cwd)) throw new Error("selected toolchain is missing");
    return requireSelectedToolchain(
      rustupWhich("rustc", explicit, cwd),
      rustupWhich("cargo", explicit, cwd),
      {
        RUSTUP_TOOLCHAIN: explicit,
      },
    );
  }
  if (hasDirectoryToolchain(cwd)) {
    const selected = rustupActiveToolchain(cwd);
    if (!selected || !rustupHasToolchain(selected, cwd)) {
      throw new Error("selected toolchain is missing");
    }
    return requireSelectedToolchain(
      rustupWhich("rustc", selected, cwd),
      rustupWhich("cargo", selected, cwd),
      {
        RUSTUP_TOOLCHAIN: selected,
      },
    );
  }
  const activeName = rustupActiveToolchain(cwd);
  if (activeName && rustupHasToolchain(activeName, cwd)) {
    const activeRustc = rustupWhich("rustc", activeName, cwd);
    const activeCargo = rustupWhich("cargo", activeName, cwd);
    if (activeRustc && activeCargo) {
      const accepted = acceptToolchain(activeRustc, activeCargo, {
        RUSTUP_TOOLCHAIN: activeName,
      });
      if (accepted) return accepted;
    }
  }
  if (rustupHasToolchain(pin.rustVersion, cwd)) {
    const pinnedRustc = rustupWhich("rustc", pin.rustVersion, cwd);
    const pinnedCargo = rustupWhich("cargo", pin.rustVersion, cwd);
    if (pinnedRustc && pinnedCargo) {
      const accepted = acceptToolchain(pinnedRustc, pinnedCargo, {
        RUSTUP_TOOLCHAIN: pin.rustVersion,
      });
      if (accepted) return accepted;
    }
  }
  const pathRustc = findOnPath("rustc");
  const pathCargo = findOnPath("cargo");
  if (pathRustc && pathCargo) {
    const accepted = acceptToolchain(pathRustc, pathCargo);
    if (accepted) return accepted;
  }
  return null;
}

function sha256File(path) {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

function assertRegularFile(path) {
  const stat = lstatMaybe(path);
  if (!stat) return null;
  if (stat.isSymbolicLink()) throw new Error("symlink refused");
  if (!stat.isFile()) throw new Error("not a file");
  if (stat.nlink > 1) throw new Error("hardlink refused");
  return path;
}

export function resolveBinary(root = repoRoot) {
  const paths = pathsFor(root);
  assertNoSymlinkComponents(paths.repoRoot, paths.binaryPath, { allowMissing: true });
  const binary = assertRegularFile(paths.binaryPath);
  if (!binary) return null;
  const digestStat = lstatMaybe(paths.binaryDigestPath);
  if (!digestStat || digestStat.isSymbolicLink() || !digestStat.isFile() || digestStat.nlink > 1) {
    throw new Error("cached binary is not authentic");
  }
  const expected = readFileSync(paths.binaryDigestPath, "utf8").trim();
  if (!/^[0-9a-f]{64}$/.test(expected) || sha256File(binary) !== expected) {
    throw new Error("cached binary is not authentic");
  }
  return binary;
}

export function resolveTestBinary(testBin) {
  if (!testBin) return resolveBinary();
  return assertRegularFile(testBin);
}

export function cargoArgs(rust, extra) {
  return extra;
}

export function cargoCommand(rust) {
  return rust.cargo;
}

export function ensureSafeDir(path, root = repoRoot) {
  assertNoSymlinkComponents(root, path, { allowMissing: true });
  mkdirSync(path, { recursive: true, mode: 0o700 });
  assertNoSymlinkComponents(root, path);
  const stat = lstatSync(path);
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error("not a directory");
  if (process.platform !== "win32") chmodSync(path, 0o700);
}

function cargoConfigCandidates(dir) {
  return [join(dir, ".cargo", "config.toml"), join(dir, ".cargo", "config")];
}

function physicalPath(path) {
  const resolved = resolve(path);
  const stat = lstatMaybe(resolved);
  if (!stat) return resolved;
  if (stat.isSymbolicLink()) return realpathSync(resolved);
  return realpathSync(resolved);
}

export function trustedTmpRoot() {
  const raw = process.env.TMPDIR || tmpdir() || "/tmp";
  let real;
  try {
    real = realpathSync(raw);
  } catch {
    throw new Error("untrusted temporary directory");
  }
  const stat = lstatSync(real);
  if (!stat.isDirectory() || stat.isSymbolicLink()) {
    throw new Error("untrusted temporary directory");
  }
  let current = real;
  while (true) {
    const currentStat = lstatSync(current);
    if (currentStat.isSymbolicLink()) throw new Error("untrusted temporary directory");
    for (const candidate of cargoConfigCandidates(current)) {
      if (lstatMaybe(candidate)) throw new Error("untrusted cargo config refused");
    }
    const parent = dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return real;
}

export function assertNoUntrustedCargoConfig(cwd, cargoHome) {
  const starts = [physicalPath(cwd), physicalPath(cargoHome)];
  for (const start of starts) {
    for (const candidate of [
      join(start, "config.toml"),
      join(start, "config"),
      ...cargoConfigCandidates(start),
    ]) {
      if (lstatMaybe(candidate)) throw new Error("untrusted cargo config refused");
    }
    let current = start;
    while (true) {
      const stat = lstatMaybe(current);
      if (stat?.isSymbolicLink()) throw new Error("symlink refused");
      for (const candidate of cargoConfigCandidates(current)) {
        if (lstatMaybe(candidate)) throw new Error("untrusted cargo config refused");
      }
      const parent = dirname(current);
      if (parent === current) break;
      current = parent;
    }
  }
}

export function createIsolatedBuildDirs() {
  const tmp = trustedTmpRoot();
  let root;
  try {
    root = mkdtempSync(join(tmp, "ai-slop-lint-build-"));
    if (process.platform !== "win32") chmodSync(root, 0o700);
    const physical = realpathSync(root);
    const cargoHome = join(physical, "cargo-home");
    const targetDir = join(physical, "target");
    const sourceDir = join(physical, "src");
    mkdirSync(cargoHome, { recursive: true, mode: 0o700 });
    mkdirSync(targetDir, { recursive: true, mode: 0o700 });
    mkdirSync(sourceDir, { recursive: true, mode: 0o700 });
    assertNoUntrustedCargoConfig(physical, cargoHome);
    return { root: physical, cargoHome, targetDir, sourceDir };
  } catch (error) {
    if (root) {
      try {
        rmSync(root, { recursive: true, force: true });
      } catch {
        // Creation cleanup is best-effort after a refused temp root.
      }
    }
    throw error;
  }
}

export function removeIsolatedBuildDirs(isolated) {
  if (!isolated?.root) return;
  rmSync(isolated.root, { recursive: true, force: true });
}

export function copyVendorTree(source, destination) {
  mkdirSync(destination, { recursive: true, mode: 0o700 });
  for (const name of readdirSync(source).sort()) {
    const from = join(source, name);
    const to = join(destination, name);
    const stat = lstatSync(from);
    if (stat.isSymbolicLink()) throw new Error("vendored source drifted");
    if (stat.isDirectory()) copyVendorTree(from, to);
    else if (stat.isFile()) {
      const data = readFileSync(from);
      writeExclusiveAtomic(
        to,
        data,
        process.platform === "win32" ? 0o644 : posixMode(stat),
        destination,
        {
          allowReplace: false,
        },
      );
    } else throw new Error("vendored source drifted");
  }
}

function writeAll(fd, data) {
  const buffer = Buffer.isBuffer(data) ? data : Buffer.from(data);
  let offset = 0;
  while (offset < buffer.length) {
    const written = writeSync(fd, buffer, offset, buffer.length - offset);
    if (written <= 0) throw new Error("incomplete write");
    offset += written;
  }
  if (fstatSync(fd).size !== buffer.length) throw new Error("incomplete write");
}

export function writeExclusiveAtomic(
  destination,
  data,
  mode = 0o755,
  root = repoRoot,
  { allowReplace = true, beforeRename } = {},
) {
  assertNoSymlinkComponents(root, dirname(destination), { allowMissing: true });
  ensureSafeDir(dirname(destination), root);
  const existing = lstatMaybe(destination);
  if (existing) {
    if (existing.isSymbolicLink()) throw new Error("symlink refused");
    if (!existing.isFile()) throw new Error("not a file");
    if (existing.nlink > 1) throw new Error("hardlink refused");
    if (!allowReplace) throw new Error("unsafe overwrite refused");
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
      writeAll(fd, data);
      if (process.platform !== "win32") fchmodSync(fd, mode);
    } finally {
      closeSync(fd);
    }
    if (typeof beforeRename === "function") beforeRename(destination, temp);
    const after = lstatMaybe(destination);
    if (after) {
      if (after.isSymbolicLink() || after.nlink > 1) {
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

function readAllowedFile(absolute) {
  const stat = lstatMaybe(absolute);
  if (!stat) throw new Error("file not found");
  if (stat.isSymbolicLink()) throw new Error("symlink refused");
  if (!stat.isFile()) throw new Error("not a file");
  if (stat.nlink > 1) throw new Error("hardlink refused");
  if (stat.size > MAX_PROSE_BYTES) throw new Error("input exceeds size cap");
  return readFileSync(absolute);
}

export function resolvePublicProse(inputPath, root = repoRoot) {
  const paths = pathsFor(root);
  if (!inputPath || inputPath === "-") {
    throw new Error("stdin and empty paths are refused");
  }
  const absolute = resolve(paths.repoRoot, inputPath);
  if (!contained(paths.repoRoot, absolute)) throw new Error("path escapes the repository");
  assertNoSymlinkComponents(paths.repoRoot, absolute);
  const bytes = readAllowedFile(absolute);
  const rel = canonicalRelative(paths.repoRoot, absolute);
  if (!PUBLIC_PROSE_SET.has(rel)) {
    throw new Error("not a canonical public prose file");
  }
  if (!rel.endsWith(".md")) throw new Error("refused non-markdown input");
  return { absolute: realpathSync(absolute), relative: rel, bytes, text: bytes.toString("utf8") };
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
  const bytes = readAllowedFile(absolute);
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
    bytes,
    text: bytes.toString("utf8"),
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

function isUtf8Boundary(buffer, offset) {
  if (offset === 0 || offset === buffer.length) return true;
  if (offset < 0 || offset > buffer.length) return false;
  return (buffer[offset] & 0xc0) !== 0x80;
}

function floorCharBoundary(buffer, offset) {
  let index = Math.min(Math.max(offset, 0), buffer.length);
  while (index > 0 && !isUtf8Boundary(buffer, index)) index -= 1;
  return index;
}

export function makeExcerpt(source, start, end) {
  const buffer = Buffer.isBuffer(source) ? source : Buffer.from(String(source), "utf8");
  const clampedStart = floorCharBoundary(buffer, start);
  const clampedEnd = Math.max(floorCharBoundary(buffer, end), clampedStart);
  const raw = buffer.subarray(clampedStart, clampedEnd).toString("utf8");
  let out = "";
  let prevWs = false;
  for (const char of raw) {
    if (/\p{White_Space}/u.test(char)) {
      if (!prevWs) {
        out += " ";
        prevWs = true;
      }
    } else {
      out += char;
      prevWs = false;
    }
    if (Buffer.byteLength(out, "utf8") >= 68) {
      out += "…";
      break;
    }
  }
  return out;
}

export function lineColAt(source, byteOffset) {
  const buffer = Buffer.isBuffer(source) ? source : Buffer.from(source, "utf8");
  const clamped = Math.min(Math.max(byteOffset, 0), buffer.length);
  let line = 1;
  let lineStart = 0;
  for (let i = 0; i < clamped; i += 1) {
    if (buffer[i] === 0x0a) {
      line += 1;
      lineStart = i + 1;
    }
  }
  const slice = buffer.subarray(lineStart, clamped).toString("utf8");
  return {
    line,
    col: [...slice].length + 1,
    col_utf16: slice.length + 1,
  };
}

function parseFinding(value, sourceBytes) {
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
  const excerpt = requirePlainText(value.excerpt);
  requirePlainText(value.why);
  requirePlainText(value.guidance);
  if (Object.hasOwn(value, "detail")) requirePlainText(value.detail);
  const line = requirePositiveSafeInteger(value.line);
  const col = requirePositiveSafeInteger(value.col);
  const colUtf16 = requirePositiveSafeInteger(value.col_utf16);
  if (sourceBytes) {
    if (end > sourceBytes.length) throw new Error("malformed JSON");
    if (!isUtf8Boundary(sourceBytes, start) || !isUtf8Boundary(sourceBytes, end)) {
      throw new Error("malformed JSON");
    }
    if (makeExcerpt(sourceBytes, start, end) !== excerpt) {
      throw new Error("malformed JSON");
    }
    const position = lineColAt(sourceBytes, start);
    if (position.line !== line || position.col !== col || position.col_utf16 !== colUtf16) {
      throw new Error("malformed JSON");
    }
  }
  return {
    id,
    family,
    pack: "core",
    severity,
    action,
    line,
    col,
    col_utf16: colUtf16,
    span: [start, end],
    excerpt,
    why: value.why,
    guidance: value.guidance,
    detail: Object.hasOwn(value, "detail") ? value.detail : undefined,
  };
}

function diagnosticIdentity(finding) {
  return [
    finding.id,
    finding.family,
    finding.severity,
    finding.action,
    finding.line,
    finding.col,
    finding.col_utf16,
    finding.span[0],
    finding.span[1],
    finding.excerpt,
    finding.why,
    finding.guidance,
    finding.detail ?? "",
  ].join("\0");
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

function countById(findings) {
  const counts = new Map();
  for (const finding of findings) counts.set(finding.id, (counts.get(finding.id) ?? 0) + 1);
  return counts;
}

function assertIntroducedSurplus(remaining, introduced) {
  const remainingById = new Map();
  for (const finding of remaining) {
    const list = remainingById.get(finding.id) ?? [];
    list.push(finding);
    remainingById.set(finding.id, list);
  }
  const introducedById = new Map();
  for (const finding of introduced) {
    const list = introducedById.get(finding.id) ?? [];
    list.push(finding);
    introducedById.set(finding.id, list);
  }
  for (const [id, extras] of introducedById) {
    const present = remainingById.get(id) ?? [];
    if (extras.length > present.length) throw new Error("malformed JSON");
    const surplus = present.slice(present.length - extras.length);
    for (let i = 0; i < extras.length; i += 1) {
      if (diagnosticIdentity(surplus[i]) !== diagnosticIdentity(extras[i])) {
        throw new Error("malformed JSON");
      }
    }
  }
}

export function parseToolJson(
  text,
  { mode, expectedPath, expectedProfile, exitStatus, source } = {},
) {
  if (typeof text !== "string") throw new Error("malformed JSON");
  if (Buffer.byteLength(text, "utf8") > MAX_TOOL_OUTPUT_BYTES) {
    throw new Error("tool output exceeds size cap");
  }
  if (mode !== "check" && mode !== "revision") throw new Error("malformed JSON");
  if (!expectedPath || !expectedProfile || !PROFILES.has(expectedProfile)) {
    throw new Error("malformed JSON");
  }
  const sourceBytes =
    source === undefined
      ? null
      : Buffer.isBuffer(source)
        ? source
        : Buffer.from(String(source), "utf8");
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
      const findings = file.findings.map((finding) => parseFinding(finding, sourceBytes));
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
    const introduced = parsed.introduced.map((finding) => parseFinding(finding, sourceBytes));
    const remaining = parsed.remaining.map((finding) => parseFinding(finding, sourceBytes));
    const introducedIds = new Set(introduced.map((finding) => finding.id));
    for (const id of resolved) {
      if (introducedIds.has(id)) throw new Error("malformed JSON");
    }
    assertIntroducedSurplus(remaining, introduced);
    const remainingCounts = countById(remaining);
    const introducedCounts = countById(introduced);
    for (const id of resolved) {
      const oldCount = (remainingCounts.get(id) ?? 0) - (introducedCounts.get(id) ?? 0);
      if (oldCount < 0) throw new Error("malformed JSON");
    }
    for (const id of remainingCounts.keys()) {
      const remainingCount = remainingCounts.get(id) ?? 0;
      const introducedCount = introducedCounts.get(id) ?? 0;
      if (introducedCount > remainingCount) throw new Error("malformed JSON");
      if (resolved.includes(id) && remainingCount - introducedCount < 0) {
        throw new Error("malformed JSON");
      }
    }
    const oldTotal = requireSafeInteger(parsed.old_total, { min: 0 });
    const newTotal = requireSafeInteger(parsed.new_total, { min: 0 });
    if (newTotal !== remaining.length) throw new Error("malformed JSON");
    if (introduced.length > remaining.length) throw new Error("malformed JSON");
    const persisted = newTotal - introduced.length;
    if (resolved.length === 0) {
      if (oldTotal !== persisted) throw new Error("malformed JSON");
    } else if (oldTotal < persisted + resolved.length) {
      throw new Error("malformed JSON");
    }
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
  return (
    report.remaining.length > 0 || report.dropped_anchors.length > 0 || report.introduced.length > 0
  );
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

function anchorSummaryLabel(anchor) {
  if (anchor.kind !== "negation") return `dropped ${anchor.kind}`;
  if (/^\d+ negation\(s\) added \(\d+ -> \d+; verify polarity did not flip\)$/.test(anchor.value)) {
    return "added negation";
  }
  if (
    /^\d+ negation\(s\) dropped \(\d+ -> \d+; verify polarity\/caveats stayed intact\)$/.test(
      anchor.value,
    )
  ) {
    return "dropped negation";
  }
  return "changed negation";
}

function isAddedOrChangedAnchor(anchor) {
  const label = anchorSummaryLabel(anchor);
  return label === "added negation" || label === "changed negation";
}

function revisionHeadline(safePath, introducedCount, droppedCount, changedCount) {
  const parts = [`${introducedCount} introduced`];
  if (droppedCount > 0) parts.push(`${droppedCount} dropped anchor(s)`);
  if (changedCount > 0) parts.push(`${changedCount} added/changed`);
  return `prose-check ${safePath}: ${parts.join(", ")} (advisory; not a semantic proof)`;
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
    return { lines, findingCount: findings.length, droppedCount: 0, changedCount: 0 };
  }
  const droppedCount = report.dropped_anchors.filter(
    (anchor) => !isAddedOrChangedAnchor(anchor),
  ).length;
  const changedCount = report.dropped_anchors.filter((anchor) =>
    isAddedOrChangedAnchor(anchor),
  ).length;
  lines.push(
    assertSafeLogLine(
      revisionHeadline(safePath, report.introduced.length, droppedCount, changedCount),
    ),
  );
  const introducedKeys = new Map();
  for (const finding of report.introduced) {
    const key = diagnosticIdentity(finding);
    introducedKeys.set(key, (introducedKeys.get(key) ?? 0) + 1);
    lines.push(
      assertSafeLogLine(`  introduced ${finding.id} ${safePath}:${finding.line}:${finding.col}`),
    );
  }
  for (const finding of report.remaining) {
    const key = diagnosticIdentity(finding);
    const left = introducedKeys.get(key) ?? 0;
    if (left > 0) {
      introducedKeys.set(key, left - 1);
      continue;
    }
    lines.push(
      assertSafeLogLine(`  remaining ${finding.id} ${safePath}:${finding.line}:${finding.col}`),
    );
  }
  for (const anchor of report.dropped_anchors) {
    lines.push(assertSafeLogLine(`  ${anchorSummaryLabel(anchor)}`));
  }
  return {
    lines,
    findingCount: report.remaining.length,
    droppedCount,
    changedCount,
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
    TMPDIR: trustedTmpRoot(),
  };
}

export function sanitizeBriefOutput(text) {
  if (typeof text !== "string") throw new Error("ai-slop-lint brief failed");
  if (text.includes("::") || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(text)) {
    throw new Error("ai-slop-lint brief failed");
  }
  if (Buffer.byteLength(text, "utf8") > MAX_TOOL_OUTPUT_BYTES) {
    throw new Error("tool output exceeds size cap");
  }
  return text;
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
