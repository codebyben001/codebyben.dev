#!/usr/bin/env node
// Minimal child-environment helper for the release path. Node built-ins only.

import { spawnSync } from "node:child_process";
import {
  accessSync,
  chmodSync,
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_TIMEOUT_MS = 180_000;

function isExistingDirectory(path) {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

export function sanitizedPath({ extraPathDirs = [], currentPath = process.env.PATH } = {}) {
  const dirs = [];
  const seen = new Set();
  const add = (dir) => {
    if (typeof dir !== "string" || dir === "" || !isAbsolute(dir)) return;
    if (!isExistingDirectory(dir)) return;
    const normalized = resolve(dir);
    if (seen.has(normalized)) return;
    seen.add(normalized);
    dirs.push(normalized);
  };

  add(dirname(process.execPath));
  for (const dir of extraPathDirs) add(dir);
  for (const dir of String(currentPath ?? "").split(delimiter)) add(dir);
  return dirs.join(delimiter);
}

export function buildChildEnv({
  extraPathDirs = [],
  homeDir,
  tmpDir,
  offline = false,
  currentPath = process.env.PATH,
} = {}) {
  if (typeof homeDir !== "string" || homeDir === "") {
    throw new Error("buildChildEnv requires homeDir");
  }
  if (typeof tmpDir !== "string" || tmpDir === "") {
    throw new Error("buildChildEnv requires tmpDir");
  }

  const env = {
    PATH: sanitizedPath({ extraPathDirs, currentPath }),
    HOME: homeDir,
    TMPDIR: tmpDir,
    TMP: tmpDir,
    TEMP: tmpDir,
    LANG: "C.UTF-8",
    LC_ALL: "C.UTF-8",
    TZ: "UTC",
    NO_COLOR: "1",
    FORCE_COLOR: "0",
    PYTHONNOUSERSITE: "1",
    PYTHONDONTWRITEBYTECODE: "1",
    COREPACK_ENABLE_DOWNLOAD_PROMPT: "0",
    COREPACK_ENABLE_NETWORK: "0",
    COREPACK_ENABLE_AUTO_PIN: "0",
    npm_config_update_notifier: "false",
  };
  if (offline) env.npm_config_offline = "true";
  return env;
}

// These identity checks catch accidental redirects and replacements in a trusted
// local workspace. They do not provide isolation against arbitrary same-user code.
function directoryIdentity(path) {
  const stat = lstatSync(path);
  if (!stat.isDirectory() || realpathSync(path) !== resolve(path)) {
    throw new Error("Release directory is not a physical directory");
  }
  return { dev: stat.dev, ino: stat.ino };
}

function checkDirectory(path, expected) {
  const current = directoryIdentity(path);
  if (current.dev !== expected.dev || current.ino !== expected.ino) {
    throw new Error("Release directory identity changed; refusing access or cleanup");
  }
}

function removeOwnedDirectory(path, identity) {
  checkDirectory(path, identity);
  rmSync(path, { recursive: true, force: true });
}

function readBoundFile(path, parent, parentIdentity, { privateFile = false } = {}) {
  checkDirectory(parent, parentIdentity);
  const initial = lstatSync(path);
  if (!initial.isFile() || initial.nlink !== 1 || initial.size > 1048576) {
    throw new Error("Expected a bounded regular release input");
  }
  if (constants.O_NOFOLLOW === undefined || constants.O_NONBLOCK === undefined) {
    throw new Error("Safe release file open is unavailable");
  }
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = fstatSync(fd);
    if (
      !stat.isFile() ||
      stat.nlink !== 1 ||
      stat.dev !== initial.dev ||
      stat.ino !== initial.ino ||
      stat.size > 1048576
    ) {
      throw new Error("Release input identity changed");
    }
    if (
      privateFile &&
      ((stat.mode & 0o077) !== 0 || (process.getuid && stat.uid !== process.getuid()))
    ) {
      throw new Error("Expected privately owned release output");
    }
    checkDirectory(parent, parentIdentity);
    const buffer = Buffer.alloc(1048577);
    let length = 0;
    while (length < buffer.length) {
      const count = readSync(fd, buffer, length, buffer.length - length, null);
      if (count === 0) break;
      length += count;
    }
    const after = fstatSync(fd);
    if (
      length > 1048576 ||
      length !== initial.size ||
      after.size !== initial.size ||
      after.mtimeMs !== initial.mtimeMs ||
      after.ctimeMs !== initial.ctimeMs
    ) {
      throw new Error("Release input did not remain bounded and unchanged");
    }
    return buffer.subarray(0, length);
  } finally {
    closeSync(fd);
  }
}

export function createChildEnvironment({
  prefix = "codebyben-release-",
  extraPathDirs = [],
  offline = false,
} = {}) {
  const root = mkdtempSync(join(realpathSync(tmpdir()), prefix));
  const rootIdentity = directoryIdentity(root);
  let disposed = false;
  try {
    chmodSync(root, 0o700);
    const homeDir = join(root, "home");
    const tmpDir = join(root, "tmp");
    mkdirSync(homeDir, { mode: 0o700 });
    mkdirSync(tmpDir, { mode: 0o700 });
    chmodSync(homeDir, 0o700);
    chmodSync(tmpDir, 0o700);
    return {
      root,
      homeDir,
      tmpDir,
      env: buildChildEnv({ extraPathDirs, homeDir, tmpDir, offline }),
      dispose() {
        if (disposed) return;
        removeOwnedDirectory(root, rootIdentity);
        disposed = true;
      },
    };
  } catch (error) {
    if (!disposed) removeOwnedDirectory(root, rootIdentity);
    throw error;
  }
}

export function withChildEnvironment(options, callback) {
  const context = createChildEnvironment(options);
  let result;
  try {
    result = callback(context);
  } catch (error) {
    context.dispose();
    throw error;
  }
  if (result && typeof result.then === "function") {
    return Promise.resolve(result).finally(() => context.dispose());
  }
  context.dispose();
  return result;
}

// The runtime directory remains first in the clean child PATH so scripts use
// the selected Node executable. That directory can also contain a Corepack
// shim: dispatch pnpm through the trusted input PATH choice instead, without
// changing Node precedence or allowing a package-manager download in a run.
function trustedPnpmExecutable(currentPath = process.env.PATH) {
  for (const dir of String(currentPath ?? "").split(delimiter)) {
    if (!isAbsolute(dir) || !isExistingDirectory(dir)) continue;
    try {
      const candidate = realpathSync(join(resolve(dir), "pnpm"));
      if (!statSync(candidate).isFile()) continue;
      accessSync(candidate, constants.X_OK);
      return candidate;
    } catch {
      /* Continue to the next existing trusted PATH entry. */
    }
  }
  throw new Error("trusted pnpm executable unavailable");
}

export function runChild(
  cwd,
  command,
  args,
  { env, allowed = [0], timeout = DEFAULT_TIMEOUT_MS } = {},
) {
  if (!env) throw new Error("runChild requires a sanitized env");
  const executable = command === "pnpm" ? trustedPnpmExecutable() : command;
  const result = spawnSync(executable, args, {
    cwd,
    encoding: "utf8",
    env,
    timeout,
  });
  const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
  if (result.error) {
    throw new Error(`${command} ${args.join(" ")} failed: ${result.error.message}`);
  }
  if (!allowed.includes(result.status ?? 1)) {
    throw new Error(`${command} ${args.join(" ")} exited ${result.status}\n${output.slice(-2000)}`);
  }
  return {
    status: result.status ?? 1,
    output,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
  };
}

export function runTraceCanvasSample(cwd, env) {
  const script =
    "import { sample } from './site/sample.mjs'; process.stdout.write(JSON.stringify(sample));";
  const result = runChild(cwd, process.execPath, ["--input-type=module", "-e", script], {
    env,
  });
  return JSON.parse(result.stdout);
}

const CASEQUAY_FIXTURES = [
  "migration-history.json",
  "migration-suite.json",
  "migration-base.json",
  "migration-candidate.json",
];

// Run the reviewed source entrypoint with only the four fixture inputs in an
// owned temporary cwd. Never read or remove files under the sibling's out/.
export function runCaseQuayFixture(cwd, context) {
  const source = realpathSync(cwd);
  if (lstatSync(cwd).isSymbolicLink()) throw new Error("CaseQuay checkout is redirected");
  const sourceIdentity = directoryIdentity(source);
  const sourceFixtures = join(source, "fixtures");
  const fixtureIdentity = directoryIdentity(sourceFixtures);
  const entrypoint = join(source, "casequay.mjs");
  const entryStat = lstatSync(entrypoint);
  if (!entryStat.isFile() || entryStat.nlink !== 1 || realpathSync(entrypoint) !== entrypoint) {
    throw new Error("CaseQuay entrypoint is not a regular reviewed file");
  }
  const temp = resolve(context.tmpDir);
  const tempIdentity = directoryIdentity(temp);
  const tempStat = lstatSync(temp);
  if ((tempStat.mode & 0o077) !== 0 || (process.getuid && tempStat.uid !== process.getuid())) {
    throw new Error("CaseQuay temporary parent is not private");
  }
  const work = mkdtempSync(join(temp, "casequay-"));
  const workIdentity = directoryIdentity(work);
  try {
    chmodSync(work, 0o700);
    checkDirectory(temp, tempIdentity);
    checkDirectory(work, workIdentity);
    const input = join(work, "fixtures");
    mkdirSync(input, { mode: 0o700 });
    for (const name of CASEQUAY_FIXTURES) {
      checkDirectory(source, sourceIdentity);
      const bytes = readBoundFile(join(sourceFixtures, name), sourceFixtures, fixtureIdentity);
      writeFileSync(join(input, name), bytes, { flag: "wx", mode: 0o600 });
    }
    checkDirectory(source, sourceIdentity);
    const currentEntry = lstatSync(entrypoint);
    if (
      !currentEntry.isFile() ||
      currentEntry.nlink !== 1 ||
      currentEntry.dev !== entryStat.dev ||
      currentEntry.ino !== entryStat.ino
    ) {
      throw new Error("CaseQuay entrypoint identity changed");
    }
    checkDirectory(work, workIdentity);
    const result = runChild(work, process.execPath, [entrypoint, "fixture", "migration"], {
      env: context.env,
    });
    checkDirectory(temp, tempIdentity);
    checkDirectory(work, workIdentity);
    const out = join(work, "out");
    const outIdentity = directoryIdentity(out);
    const report = readBoundFile(join(out, "report.md"), out, outIdentity, {
      privateFile: true,
    });
    return { ...result, report: report.toString("utf8") };
  } finally {
    checkDirectory(temp, tempIdentity);
    removeOwnedDirectory(work, workIdentity);
  }
}

export function isAllowedOrigin(rawUrl, expectedRepo) {
  if (typeof rawUrl !== "string" || typeof expectedRepo !== "string") return false;
  const trimmed = rawUrl.trim();
  if (/^https?:\/\/[^/]*@/i.test(trimmed)) return false;
  const normalized = trimmed.replace(/\/+$/, "").replace(/\.git$/, "");
  return (
    normalized === `https://github.com/${expectedRepo}` ||
    normalized === `git@github.com:${expectedRepo}` ||
    normalized === `ssh://git@github.com/${expectedRepo}`
  );
}

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : "";
if (invokedPath && invokedPath === resolve(fileURLToPath(import.meta.url))) {
  if (process.argv.includes("--print-path")) {
    process.stdout.write(`${sanitizedPath()}\n`);
  } else {
    console.error("Usage: release-env.mjs --print-path");
    process.exitCode = 1;
  }
}
