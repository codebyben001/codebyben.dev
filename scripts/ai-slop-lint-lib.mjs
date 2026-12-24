import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

export const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
export const pinPath = join(repoRoot, "scripts", "ai-slop-lint.pin.json");
export const checksumPath = join(repoRoot, "scripts", "ai-slop-lint.sha256");
export const vendorRoot = join(repoRoot, "vendor", "ai-slop-lint");
export const cacheRoot = join(repoRoot, ".cache", "ai-slop-lint");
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

const PUBLIC_PROSE_SET = new Set(PUBLIC_PROSE_FILES);

export function readPin() {
  return JSON.parse(readFileSync(pinPath, "utf8"));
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
  if (!existsSync(vendorRoot) || lstatSync(vendorRoot).isSymbolicLink()) {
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

export function resolveRust() {
  const pin = readPin();
  const min = { major: 1, minor: 85, patch: 0 };
  const direct = runCapture("rustc", ["--version"]);
  if (direct.status === 0 && versionAtLeast(parseRustcVersion(direct.stdout), min)) {
    return { rustc: "rustc", cargo: "cargo", env: {} };
  }
  const pinned = runCapture("rustup", ["run", pin.rustVersion, "rustc", "--version"]);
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

export function resolveBinary() {
  const override = process.env.AI_SLOP_LINT_BIN;
  if (override) {
    if (!existsSync(override) || !lstatSync(override).isFile()) return null;
    return override;
  }
  if (existsSync(binaryPath) && lstatSync(binaryPath).isFile()) return binaryPath;
  return null;
}

export function cargoArgs(rust, extra) {
  if (rust.rustupArgs) return [...rust.rustupArgs, "cargo", ...extra];
  return extra;
}

export function cargoCommand(rust) {
  return rust.cargo;
}

function contained(root, candidate) {
  const resolvedRoot = resolve(root);
  const resolved = resolve(candidate);
  return resolved === resolvedRoot || resolved.startsWith(`${resolvedRoot}${sep}`);
}

export function resolvePublicProse(inputPath) {
  if (!inputPath || inputPath === "-") {
    throw new Error("stdin and empty paths are refused");
  }
  const absolute = resolve(repoRoot, inputPath);
  if (!contained(repoRoot, absolute)) throw new Error("path escapes the repository");
  if (!existsSync(absolute)) throw new Error(`file not found: ${inputPath}`);
  const stat = lstatSync(absolute);
  if (stat.isSymbolicLink()) throw new Error(`symlink refused: ${inputPath}`);
  if (!stat.isFile()) throw new Error(`not a file: ${inputPath}`);
  if (stat.size > MAX_PROSE_BYTES) throw new Error(`file exceeds ${MAX_PROSE_BYTES} bytes`);
  const real = realpathSync(absolute);
  if (!contained(realpathSync(repoRoot), real)) throw new Error("path escapes the repository");
  const rel = relative(repoRoot, absolute).split(sep).join("/");
  if (!PUBLIC_PROSE_SET.has(rel)) {
    throw new Error(`not a canonical public prose file: ${rel}`);
  }
  if (!rel.endsWith(".md")) throw new Error(`refused non-markdown input: ${rel}`);
  return { absolute, relative: rel };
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
  const snapshotRoot = join(cacheRoot, "against");
  if (!contained(snapshotRoot, absolute)) {
    throw new Error(
      "against snapshot must be canonical public prose or .cache/ai-slop-lint/against/*.md",
    );
  }
  if (!existsSync(absolute)) throw new Error(`file not found: ${inputPath}`);
  const stat = lstatSync(absolute);
  if (stat.isSymbolicLink()) throw new Error(`symlink refused: ${inputPath}`);
  if (!stat.isFile()) throw new Error(`not a file: ${inputPath}`);
  if (stat.size > MAX_PROSE_BYTES) throw new Error(`file exceeds ${MAX_PROSE_BYTES} bytes`);
  const rel = relative(repoRoot, absolute).split(sep).join("/");
  if (!rel.endsWith(".md")) throw new Error(`refused non-markdown input: ${rel}`);
  return { absolute, relative: rel };
}

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function requireString(value, label) {
  if (typeof value !== "string") throw new Error(`malformed JSON: ${label} must be a string`);
  return value;
}

function requireNumber(value, label) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`malformed JSON: ${label} must be a number`);
  }
  return value;
}

function parseFinding(value, label) {
  if (!isObject(value)) throw new Error(`malformed JSON: ${label} must be an object`);
  return {
    id: requireString(value.id, `${label}.id`),
    line: requireNumber(value.line, `${label}.line`),
    col: requireNumber(value.col, `${label}.col`),
    severity: typeof value.severity === "string" ? value.severity : "",
  };
}

export function parseToolJson(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("malformed JSON: output is not valid JSON");
  }
  if (!isObject(parsed)) throw new Error("malformed JSON: root must be an object");
  if (parsed.schema !== 1) throw new Error("malformed JSON: schema must be 1");
  if (Array.isArray(parsed.files)) {
    const files = parsed.files.map((file, index) => {
      if (!isObject(file)) throw new Error(`malformed JSON: files[${index}] must be an object`);
      if (!Array.isArray(file.findings)) {
        throw new Error(`malformed JSON: files[${index}].findings must be an array`);
      }
      return {
        file: requireString(file.file, `files[${index}].file`),
        findings: file.findings.map((finding, findingIndex) =>
          parseFinding(finding, `files[${index}].findings[${findingIndex}]`),
        ),
        total: requireNumber(file.total, `files[${index}].total`),
      };
    });
    return { kind: "check", files };
  }
  if (!Array.isArray(parsed.dropped_anchors) || !Array.isArray(parsed.introduced)) {
    throw new Error("malformed JSON: unrecognized report shape");
  }
  return {
    kind: "revision",
    file: requireString(parsed.file, "file"),
    introduced: parsed.introduced.map((finding, index) =>
      parseFinding(finding, `introduced[${index}]`),
    ),
    remaining: Array.isArray(parsed.remaining)
      ? parsed.remaining.map((finding, index) => parseFinding(finding, `remaining[${index}]`))
      : [],
    dropped_anchors: parsed.dropped_anchors.map((anchor, index) => {
      if (!isObject(anchor)) throw new Error(`malformed JSON: dropped_anchors[${index}]`);
      return {
        kind: requireString(anchor.kind, `dropped_anchors[${index}].kind`),
        value: requireString(anchor.value, `dropped_anchors[${index}].value`),
      };
    }),
  };
}

export function summarizeReport(report, displayPath) {
  const lines = [];
  if (report.kind === "check") {
    const findings = report.files.flatMap((file) => file.findings);
    lines.push(
      `prose-check ${displayPath}: ${findings.length} finding(s) (advisory; not a semantic proof)`,
    );
    for (const finding of findings) {
      lines.push(`  ${finding.id} ${displayPath}:${finding.line}:${finding.col}`);
    }
    return { lines, findingCount: findings.length, droppedCount: 0 };
  }
  lines.push(
    `prose-check ${displayPath}: ${report.introduced.length} introduced, ${report.dropped_anchors.length} dropped anchor(s) (advisory; not a semantic proof)`,
  );
  for (const finding of report.introduced) {
    lines.push(`  introduced ${finding.id} ${displayPath}:${finding.line}:${finding.col}`);
  }
  for (const finding of report.remaining) {
    lines.push(`  remaining ${finding.id} ${displayPath}:${finding.line}:${finding.col}`);
  }
  for (const anchor of report.dropped_anchors) {
    lines.push(`  dropped ${anchor.kind}`);
  }
  return {
    lines,
    findingCount: report.introduced.length + report.remaining.length,
    droppedCount: report.dropped_anchors.length,
  };
}

export function classifyToolExit(status, signal) {
  if (signal) return "failure";
  if (status === 0 || status === 1) return "advisory";
  return "failure";
}
