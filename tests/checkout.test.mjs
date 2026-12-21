import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const script = join(repoRoot, "catalog/setup-checkouts.sh");
const publicScript = join(repoRoot, "catalog/public/setup-checkouts.sh");
const realGit = "/usr/bin/git";

const pathRepos = [
  "codebyben.dev",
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
];
const extraRepos = ["factory", "docket", "hitch"];
const allRepos = [...pathRepos, ...extraRepos];

function git(args, cwd) {
  const result = spawnSync(
    realGit,
    ["-c", "commit.gpgsign=false", "-c", "core.fsmonitor=false", ...args],
    { cwd, encoding: "utf8" },
  );
  assert.equal(result.status, 0, result.stderr || result.stdout);
  return result.stdout.trim();
}

function originUrl(repo) {
  return `https://github.com/codebyben001/${repo}.git`;
}

function writeGitWrapper(binDir) {
  mkdirSync(binDir, { recursive: true });
  const wrapper = join(binDir, "git");
  writeFileSync(
    wrapper,
    `#!/usr/bin/env bash
set -euo pipefail
printf '%s\\n' "$*" >> "$GIT_LOG"
real() { "${realGit}" -c commit.gpgsign=false -c core.fsmonitor=false "$@"; }
if [ "\${1:-}" = "clone" ]; then
  url=""
  dest=""
  for arg in "$@"; do
    case "$arg" in
      clone|--*) ;;
      *)
        if [ -z "$url" ]; then url="$arg"; else dest="$arg"; fi
        ;;
    esac
  done
  if [ "\${FAIL_CLONE_REPO:-}" != "" ] && [ "$url" = "https://github.com/codebyben001/\${FAIL_CLONE_REPO}.git" ]; then
    echo "clone failed" >&2
    exit 1
  fi
  mkdir -p "$dest"
  real init -b main "$dest" >/dev/null
  printf '%s\\n' "$url" > "$dest/origin-marker.txt"
  real -C "$dest" add origin-marker.txt
  real -C "$dest" -c user.name=test -c user.email=test@example.com commit -m stub >/dev/null
  real -C "$dest" remote add origin "$url"
  exit 0
fi
exec "${realGit}" -c commit.gpgsign=false -c core.fsmonitor=false "$@"
`,
  );
  chmodSync(wrapper, 0o755);
}

function setupWorkspace(prefix) {
  const home = mkdtempSync(join(tmpdir(), `${prefix} home `));
  const cwd = mkdtempSync(join(tmpdir(), `${prefix} work `));
  const binDir = join(home, "bin");
  const logFile = join(home, "git.log");
  writeFileSync(logFile, "");
  writeGitWrapper(binDir);
  return { home, cwd, binDir, logFile };
}

function envFor(ws, extras = {}) {
  return {
    ...process.env,
    HOME: ws.home,
    PATH: `${ws.binDir}:${process.env.PATH}`,
    GIT_LOG: ws.logFile,
    GIT_CONFIG_NOSYSTEM: "1",
    ...extras,
  };
}

function runSetup(ws, args, extras = {}) {
  return spawnSync("bash", [script, ...args], {
    cwd: extras.cwd || ws.cwd,
    env: envFor(ws, extras.env),
    encoding: "utf8",
  });
}

function namesIn(root) {
  return readdirSync(root).sort();
}

function cloneOrder(log) {
  return log
    .split("\n")
    .filter((line) => line.startsWith("clone "))
    .map((line) => {
      const dest = line.trim().split(" ").at(-1);
      return dest.split("/").at(-1);
    });
}

function assertOrigins(root, repos) {
  for (const repo of repos) {
    assert.equal(
      git(["-C", join(root, repo), "config", "--get", "remote.origin.url"]),
      originUrl(repo),
    );
  }
}

function snapshotRepo(dir) {
  return {
    origin: git(["-C", dir, "config", "--get", "remote.origin.url"]),
    head: git(["-C", dir, "rev-parse", "HEAD"]),
    marker: readFileSync(join(dir, "origin-marker.txt"), "utf8"),
  };
}

test("served setup script matches the source", () => {
  assert.equal(readFileSync(publicScript, "utf8"), readFileSync(script, "utf8"));
});

test("default mode clones the path repos in order and exports the root", () => {
  const ws = setupWorkspace("default");
  const root = join(ws.cwd, "repos with spaces");
  const result = runSetup(ws, [root]);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(cloneOrder(readFileSync(ws.logFile, "utf8")), pathRepos);
  assert.deepEqual(namesIn(root), [...pathRepos].sort());
  assertOrigins(root, pathRepos);
  assert.equal(existsSync(join(root, "factory")), false);
  assert.match(result.stderr, new RegExp(`CODEBYBEN_REPOS=${root}`));
});

test("full mode clones factory, docket, and hitch once", () => {
  const ws = setupWorkspace("all");
  const root = join(ws.cwd, "all repos");
  const result = runSetup(ws, ["--all", root]);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(cloneOrder(readFileSync(ws.logFile, "utf8")), allRepos);
  assert.deepEqual(namesIn(root), [...allRepos].sort());
  assertOrigins(root, allRepos);
  const factoryClones = readFileSync(ws.logFile, "utf8")
    .split("\n")
    .filter((line) => line.includes("github.com/codebyben001/factory.git"));
  assert.equal(factoryClones.length, 1);
});

test("repeated runs keep matching checkouts and do not clone again", () => {
  const ws = setupWorkspace("repeat");
  const root = join(ws.cwd, "repeat");
  assert.equal(runSetup(ws, [root]).status, 0);
  const before = Object.fromEntries(
    pathRepos.map((repo) => [repo, snapshotRepo(join(root, repo))]),
  );
  writeFileSync(ws.logFile, "");
  const second = runSetup(ws, [root]);
  assert.equal(second.status, 0, second.stderr);
  assert.deepEqual(cloneOrder(readFileSync(ws.logFile, "utf8")), []);
  for (const repo of pathRepos) {
    assert.deepEqual(snapshotRepo(join(root, repo)), before[repo]);
  }
});

test("upgrade from 12 to 15 adds only the extra checkouts", () => {
  const ws = setupWorkspace("upgrade");
  const root = join(ws.cwd, "upgrade");
  assert.equal(runSetup(ws, [root]).status, 0);
  const before = Object.fromEntries(
    pathRepos.map((repo) => [repo, snapshotRepo(join(root, repo))]),
  );
  writeFileSync(ws.logFile, "");
  const upgraded = runSetup(ws, ["--all", root]);
  assert.equal(upgraded.status, 0, upgraded.stderr);
  assert.deepEqual(cloneOrder(readFileSync(ws.logFile, "utf8")), extraRepos);
  for (const repo of pathRepos) {
    assert.deepEqual(snapshotRepo(join(root, repo)), before[repo]);
  }
  assertOrigins(root, allRepos);
});

test("matching SSH origins are accepted and left unchanged", () => {
  const ws = setupWorkspace("ssh");
  const root = join(ws.cwd, "ssh");
  mkdirSync(root, { recursive: true });
  const dest = join(root, "ctxpack");
  mkdirSync(dest);
  git(["init", "-b", "main"], dest);
  writeFileSync(join(dest, "origin-marker.txt"), "kept\n");
  git(["add", "origin-marker.txt"], dest);
  git(["-c", "user.name=test", "-c", "user.email=test@example.com", "commit", "-m", "keep"], dest);
  git(["remote", "add", "origin", "git@github.com:codebyben001/ctxpack.git"], dest);
  const before = snapshotRepo(dest);
  const result = runSetup(ws, [root]);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(snapshotRepo(dest), before);
});

test("unrelated checkout and existing non-repo paths are refused", () => {
  const ws = setupWorkspace("refuse");
  const root = join(ws.cwd, "refuse");
  mkdirSync(join(root, "ctxpack"), { recursive: true });
  git(["init", "-b", "main"], join(root, "ctxpack"));
  writeFileSync(join(root, "ctxpack", "origin-marker.txt"), "foreign\n");
  git(["-C", join(root, "ctxpack"), "add", "origin-marker.txt"]);
  git([
    "-C",
    join(root, "ctxpack"),
    "-c",
    "user.name=test",
    "-c",
    "user.email=test@example.com",
    "commit",
    "-m",
    "foreign",
  ]);
  git([
    "-C",
    join(root, "ctxpack"),
    "remote",
    "add",
    "origin",
    "https://github.com/example/other.git",
  ]);
  const before = snapshotRepo(join(root, "ctxpack"));
  const wrong = runSetup(ws, [root]);
  assert.notEqual(wrong.status, 0);
  assert.match(wrong.stderr, /Refusing/);
  assert.deepEqual(snapshotRepo(join(root, "ctxpack")), before);
  assert.equal(existsSync(join(root, "codebyben.dev")), true);

  const other = join(ws.cwd, "non-repo");
  mkdirSync(join(other, "runcard"), { recursive: true });
  writeFileSync(join(other, "runcard", "keep.txt"), "keep\n");
  const nonRepo = runSetup(ws, [other]);
  assert.notEqual(nonRepo.status, 0);
  assert.match(nonRepo.stderr, /not a git checkout/);
  assert.equal(readFileSync(join(other, "runcard", "keep.txt"), "utf8"), "keep\n");
});

test("partial clone failure leaves earlier checkouts and stops", () => {
  const ws = setupWorkspace("partial");
  const root = join(ws.cwd, "partial");
  const result = runSetup(ws, [root], { env: { FAIL_CLONE_REPO: "baton" } });
  assert.notEqual(result.status, 0);
  assert.equal(existsSync(join(root, "codebyben.dev")), true);
  assert.equal(existsSync(join(root, "ctxpack")), true);
  assert.equal(existsSync(join(root, "runcard")), true);
  assert.equal(existsSync(join(root, "baton")), false);
  assert.equal(existsSync(join(root, "foundry")), false);
});

test("unknown flags fail before cloning", () => {
  const ws = setupWorkspace("flags");
  const root = join(ws.cwd, "flags");
  const result = runSetup(ws, ["--nope", root]);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Unknown flag/);
  assert.equal(existsSync(root), false);
});

test("CODEBYBEN_SETUP selects the root when no path is given", () => {
  const ws = setupWorkspace("env-root");
  const root = join(ws.cwd, "from env");
  const result = runSetup(ws, [], { env: { CODEBYBEN_SETUP: root } });
  assert.equal(result.status, 0, result.stderr);
  assertOrigins(root, pathRepos);
});

test("sourcing exports CODEBYBEN_REPOS and does not leak options or exit the parent", () => {
  const ws = setupWorkspace("source");
  const root = join(ws.cwd, "sourced");
  const before = spawnSync("bash", ["-c", "set +o"], { encoding: "utf8" }).stdout;
  const sourced = spawnSync(
    "bash",
    [
      "-c",
      `set +o > "$1/before.txt"; . "$2" --all "$3"; status=$?; set +o > "$1/after.txt"; printf 'status=%s\\nrepos=%s\\n' "$status" "$CODEBYBEN_REPOS"; . "$2" --bad; printf 'parent-alive\\n'`,
      "bash",
      ws.cwd,
      script,
      root,
    ],
    { cwd: ws.cwd, env: envFor(ws), encoding: "utf8" },
  );
  assert.equal(sourced.status, 0, sourced.stderr);
  assert.match(sourced.stdout, /status=0/);
  assert.match(sourced.stdout, new RegExp(`repos=${root}`));
  assert.match(sourced.stdout, /parent-alive/);
  assert.equal(
    readFileSync(join(ws.cwd, "after.txt"), "utf8"),
    readFileSync(join(ws.cwd, "before.txt"), "utf8"),
  );
  assert.equal(before.length > 0, true);
  assertOrigins(root, allRepos);
});
