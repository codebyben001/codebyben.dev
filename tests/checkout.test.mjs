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
const toolRepos = pathRepos.slice(1);
const releasePins = JSON.parse(readFileSync(join(repoRoot, "catalog/release-pins.json"), "utf8"));
const fixtureIdentity = {
  GIT_AUTHOR_NAME: "test",
  GIT_AUTHOR_EMAIL: "test@example.com",
  GIT_AUTHOR_DATE: "2026-01-01T00:00:00Z",
  GIT_COMMITTER_NAME: "test",
  GIT_COMMITTER_EMAIL: "test@example.com",
  GIT_COMMITTER_DATE: "2026-01-01T00:00:00Z",
};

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

function fixtureClone(dest, url) {
  return `mkdir -p "${dest}"
  real init -b main "${dest}" >/dev/null
  printf '%s\\n' "${url}" > "${dest}/origin-marker.txt"
  real -C "${dest}" add origin-marker.txt
  real -C "${dest}" commit -m stub >/dev/null
  real -C "${dest}" commit --allow-empty -m later >/dev/null
  real -C "${dest}" remote add origin "${url}"`;
}

function fixturePins() {
  const root = mkdtempSync(join(tmpdir(), "fixture pins "));
  const body = toolRepos.map((repo) => fixtureClone(join(root, repo), originUrl(repo))).join("\n");
  const result = spawnSync(
    "bash",
    [
      "-c",
      `set -euo pipefail\nreal() { "${realGit}" -c commit.gpgsign=false -c core.fsmonitor=false "$@"; }\n${body}`,
    ],
    {
      env: { ...process.env, ...fixtureIdentity, HOME: root, GIT_CONFIG_NOSYSTEM: "1" },
      encoding: "utf8",
    },
  );
  assert.equal(result.status, 0, result.stderr);
  return Object.fromEntries(
    toolRepos.map((repo) => [repo, git(["-C", join(root, repo), "rev-parse", "HEAD~1"])]),
  );
}

const pins = fixturePins();
const fixtureScript = join(mkdtempSync(join(tmpdir(), "fixture script ")), "setup-checkouts.sh");
writeFileSync(
  fixtureScript,
  toolRepos.reduce(
    (text, repo) => text.replaceAll(releasePins[repo].commit, pins[repo]),
    readFileSync(script, "utf8"),
  ),
);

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
  ${fixtureClone("$dest", "$url")}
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
    ...fixtureIdentity,
    HOME: ws.home,
    PATH: `${ws.binDir}:${process.env.PATH}`,
    GIT_LOG: ws.logFile,
    GIT_CONFIG_NOSYSTEM: "1",
    ...extras,
  };
}

function runSetup(ws, args, extras = {}) {
  return spawnSync("bash", [extras.script || fixtureScript, ...args], {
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

function branchOf(dir) {
  return git(["-C", dir, "rev-parse", "--abbrev-ref", "HEAD"]);
}

test("setup script pins match the reviewed release pins", () => {
  const expected = Object.fromEntries(
    Object.entries(releasePins).map(([repo, pin]) => [repo, pin.commit]),
  );
  assert.deepEqual(Object.keys(expected).sort(), [...toolRepos].sort());
  for (const file of [script, publicScript]) {
    const text = readFileSync(file, "utf8");
    const entries = [
      ...text.matchAll(/^\s*([a-z][a-z0-9-]*)\) printf "%s\\n" "([0-9a-f]{40})" ;;$/gm),
    ];
    assert.equal(entries.length, toolRepos.length, file);
    assert.equal(text.match(/[0-9a-f]{40}/g).length, toolRepos.length, file);
    assert.deepEqual(
      Object.fromEntries(entries.map(([, repo, pin]) => [repo, pin])),
      expected,
      file,
    );
  }
});

test("new tool clones detach at their pins and other repos stay on their branch", () => {
  const ws = setupWorkspace("pinned");
  const root = join(ws.cwd, "pinned repos");
  const result = runSetup(ws, ["--all", root]);
  assert.equal(result.status, 0, result.stderr);
  for (const repo of toolRepos) {
    assert.equal(git(["-C", join(root, repo), "rev-parse", "HEAD"]), pins[repo]);
    assert.equal(branchOf(join(root, repo)), "HEAD");
  }
  for (const repo of ["codebyben.dev", ...extraRepos]) {
    assert.equal(branchOf(join(root, repo)), "main");
  }
  assert.doesNotMatch(result.stderr, /unchanged/);
  const second = runSetup(ws, ["--all", root]);
  assert.equal(second.status, 0, second.stderr);
  assert.doesNotMatch(second.stderr, /unchanged/);
});

test("an existing checkout off its pin stays put and gets a working detach command", () => {
  const ws = setupWorkspace("drift");
  const root = join(ws.cwd, "drift repos");
  assert.equal(runSetup(ws, [root]).status, 0);
  const dest = join(root, "hold");
  git(["-C", dest, "checkout", "--quiet", "main"]);
  writeFileSync(join(dest, "origin-marker.txt"), "local edit\n");
  const before = snapshotRepo(dest);
  writeFileSync(ws.logFile, "");
  const result = runSetup(ws, [root]);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(snapshotRepo(dest), before);
  assert.equal(branchOf(dest), "main");
  assert.doesNotMatch(readFileSync(ws.logFile, "utf8"), / (checkout|switch|reset|fetch|pull) /);
  const commands = result.stderr.split("\n").filter((line) => line.includes("checkout --detach"));
  assert.equal(commands.length, 1);
  assert.ok(result.stderr.includes(`Left ${dest} unchanged.`));
  assert.ok(commands[0].endsWith(`checkout --detach ${pins.hold}`));
  const applied = spawnSync("bash", ["-c", commands[0]], { env: envFor(ws), encoding: "utf8" });
  assert.equal(applied.status, 0, applied.stderr);
  assert.equal(git(["-C", dest, "rev-parse", "HEAD"]), pins.hold);
});

test("a missing pinned commit stops setup", () => {
  const ws = setupWorkspace("missing-pin");
  const root = join(ws.cwd, "missing");
  const result = runSetup(ws, [root], { script });
  assert.notEqual(result.status, 0);
  assert.ok(
    result.stderr.includes(
      `Could not check out reviewed commit ${releasePins.ctxpack.commit} for ctxpack`,
    ),
  );
  assert.equal(existsSync(join(root, "runcard")), false);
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
      fixtureScript,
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
