import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const siteHelper = join(repoRoot, "catalog/public/install.sh");
const ownedUrl = "https://github.com/codebyben001/factory.git";
const realGit = "/usr/bin/git";

const helpers = [{ name: "site", script: siteHelper, adjacent: false }];
if (process.env.FACTORY_CHECKOUT) {
  helpers.push({
    name: "factory",
    script: join(process.env.FACTORY_CHECKOUT, "install.sh"),
    adjacent: true,
  });
}

function git(args, cwd) {
  const result = spawnSync(
    realGit,
    ["-c", "commit.gpgsign=false", "-c", "core.fsmonitor=false", ...args],
    {
      cwd,
      encoding: "utf8",
    },
  );
  assert.equal(result.status, 0, result.stderr || result.stdout);
  return result.stdout.trim();
}

function writeFakeCli(dir) {
  mkdirSync(join(dir, "bin"), { recursive: true });
  writeFileSync(
    join(dir, "bin/factory.mjs"),
    `import { writeFileSync } from "node:fs";
writeFileSync(process.env.FACTORY_STAMP, JSON.stringify({
  cwd: process.cwd(),
  argv: process.argv.slice(2),
}));
process.exit(Number(process.env.FACTORY_EXIT || 0));
`,
  );
}

function createFixture() {
  const root = mkdtempSync(join(tmpdir(), "factory-fixture-"));
  writeFakeCli(root);
  git(["init", "-b", "main"], root);
  git(["add", "bin/factory.mjs"], root);
  git(["-c", "user.name=test", "-c", "user.email=test@example.com", "commit", "-m", "main"], root);
  git(["checkout", "-b", "topic"], root);
  writeFileSync(join(root, "topic.txt"), "topic\n");
  git(["add", "topic.txt"], root);
  git(["-c", "user.name=test", "-c", "user.email=test@example.com", "commit", "-m", "topic"], root);
  git(["checkout", "main"], root);
  return root;
}

function writeGitWrapper(binDir, fixture, logFile) {
  mkdirSync(binDir, { recursive: true });
  const wrapper = join(binDir, "git");
  writeFileSync(
    wrapper,
    `#!/usr/bin/env bash
set -euo pipefail
printf '%s\\n' "$*" >> "$GIT_LOG"
real() { "${realGit}" -c commit.gpgsign=false -c core.fsmonitor=false "$@"; }
if [ "\${1:-}" = "clone" ]; then
  if [ "\${FAIL_CLONE:-}" = "1" ]; then
    echo "clone failed" >&2
    exit 1
  fi
  args=()
  for arg in "$@"; do
    if [ "$arg" = "${ownedUrl}" ]; then
      args+=("$FACTORY_FIXTURE")
    else
      args+=("$arg")
    fi
  done
  real "\${args[@]}"
  dest=""
  for arg in "\${args[@]}"; do
    dest="\$arg"
  done
  real -C "$dest" remote set-url origin "${ownedUrl}"
  exit 0
fi
if [ "\${NO_NETWORK:-}" = "1" ]; then
  cmd="\${1:-}"
  if [ "$cmd" = "-C" ]; then
    cmd="\${3:-}"
  fi
  case "$cmd" in
    fetch|pull|clone)
      echo "network git blocked: $*" >&2
      exit 1
      ;;
  esac
fi
exec "${realGit}" -c commit.gpgsign=false -c core.fsmonitor=false "$@"
`,
  );
  chmodSync(wrapper, 0o755);
  return { fixture, logFile };
}

function snapshot(path) {
  if (!existsSync(path)) return null;
  const stat = lstatSync(path);
  if (stat.isSymbolicLink() || stat.isFile()) {
    return { type: stat.isSymbolicLink() ? "symlink" : "file", bytes: readFileSync(path) };
  }
  const files = [];
  function walk(dir, rel) {
    for (const name of readdirSync(dir).sort()) {
      const next = join(dir, name);
      const childRel = rel ? `${rel}/${name}` : name;
      const child = lstatSync(next);
      if (name === ".git") continue;
      if (child.isDirectory()) walk(next, childRel);
      else files.push([childRel, readFileSync(next)]);
    }
  }
  walk(path, "");
  return { type: "dir", files };
}

function assertSameSnapshot(before, after) {
  assert.deepEqual(after?.type, before?.type);
  if (!before) return;
  if (before.type !== "dir") {
    assert.equal(Buffer.compare(before.bytes, after.bytes), 0);
    return;
  }
  assert.equal(after.files.length, before.files.length);
  for (let i = 0; i < before.files.length; i += 1) {
    assert.equal(after.files[i][0], before.files[i][0]);
    assert.equal(Buffer.compare(before.files[i][1], after.files[i][1]), 0);
  }
}

function makeEnv(home, extras = {}) {
  const env = {
    ...process.env,
    HOME: home,
    PATH: `${extras.binDir}:${process.env.PATH}`,
    FACTORY_FIXTURE: extras.fixture,
    FACTORY_STAMP: extras.stamp,
    GIT_LOG: extras.logFile,
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_AUTHOR_NAME: "test",
    GIT_AUTHOR_EMAIL: "test@example.com",
    GIT_COMMITTER_NAME: "test",
    GIT_COMMITTER_EMAIL: "test@example.com",
    ...extras.env,
  };
  delete env.XDG_CACHE_HOME;
  if (extras.env?.XDG_CACHE_HOME) env.XDG_CACHE_HOME = extras.env.XDG_CACHE_HOME;
  return env;
}

function runHelper(script, { cwd, env, args = [] }) {
  return spawnSync("bash", [script, ...args], { cwd, env, encoding: "utf8" });
}

function cacheDir(home, xdg) {
  return join(xdg || join(home, ".cache"), "codebyben-factory");
}

function cacheHelper(helper) {
  if (!helper.adjacent) return helper.script;
  const dir = mkdtempSync(join(tmpdir(), "factory-cache-helper-"));
  const script = join(dir, "install.sh");
  writeFileSync(script, readFileSync(helper.script));
  chmodSync(script, 0o755);
  return script;
}

function storedOrigin(dir) {
  return git(["-C", dir, "config", "--get", "remote.origin.url"]);
}

function assertSameCwd(actual, expected) {
  assert.equal(realpathSync(actual), realpathSync(expected));
}

function setupWorkspace(prefix) {
  const home = mkdtempSync(join(tmpdir(), `${prefix} home `));
  const cwd = mkdtempSync(join(tmpdir(), `${prefix} work `));
  const fixture = createFixture();
  const binDir = join(home, "bin");
  const logFile = join(home, "git.log");
  const stamp = join(cwd, "cli-ran.json");
  writeFileSync(logFile, "");
  writeGitWrapper(binDir, fixture, logFile);
  return { home, cwd, fixture, binDir, logFile, stamp };
}

function seedCache(home, fixture, origin = ownedUrl) {
  const cache = cacheDir(home);
  mkdirSync(dirname(cache), { recursive: true });
  git(["clone", fixture, cache]);
  git(["-C", cache, "remote", "set-url", "origin", origin]);
  return cache;
}

for (const helper of helpers) {
  test(`${helper.name} helper clones a missing cache and runs the CLI`, () => {
    const ws = setupWorkspace(`${helper.name}-init`);
    const result = runHelper(cacheHelper(helper), {
      cwd: ws.cwd,
      env: makeEnv(ws.home, ws),
      args: ["--staging-url", "http://127.0.0.1:9"],
    });
    assert.equal(result.status, 0, result.stderr);
    const stamp = JSON.parse(readFileSync(ws.stamp, "utf8"));
    assertSameCwd(stamp.cwd, ws.cwd);
    assert.deepEqual(stamp.argv, ["init", "--staging-url", "http://127.0.0.1:9"]);
    const cache = cacheDir(ws.home);
    assert.equal(storedOrigin(cache), ownedUrl);
    assert.equal(existsSync(join(cache, "bin/factory.mjs")), true);
  });

  test(`${helper.name} helper reuses a clean cache without fetching`, () => {
    const ws = setupWorkspace(`${helper.name}-reuse`);
    const first = runHelper(cacheHelper(helper), { cwd: ws.cwd, env: makeEnv(ws.home, ws) });
    assert.equal(first.status, 0, first.stderr);
    const cache = cacheDir(ws.home);
    const head = git(["-C", cache, "rev-parse", "HEAD"]);
    rmSync(ws.stamp);
    writeFileSync(ws.logFile, "");
    const second = runHelper(cacheHelper(helper), {
      cwd: ws.cwd,
      env: makeEnv(ws.home, { ...ws, env: { NO_NETWORK: "1", FACTORY_EXIT: "7" } }),
    });
    assert.equal(second.status, 7, second.stderr);
    assert.match(second.stderr, new RegExp(`Reusing Factory checkout at ${head}`));
    const log = readFileSync(ws.logFile, "utf8");
    assert.equal(/\b(fetch|pull|clone)\b/.test(log), false, log);
    assertSameCwd(JSON.parse(readFileSync(ws.stamp, "utf8")).cwd, ws.cwd);
  });

  test(`${helper.name} helper refuses an incomplete cache and leaves original bytes`, () => {
    const ws = setupWorkspace(`${helper.name}-incomplete`);
    const cache = cacheDir(ws.home);
    mkdirSync(join(cache, "bin"), { recursive: true });
    writeFileSync(join(cache, "bin/factory.mjs"), "original incomplete bytes\n");
    writeFileSync(join(cache, "keep.txt"), "keep me\n");
    const before = snapshot(cache);
    const result = runHelper(cacheHelper(helper), { cwd: ws.cwd, env: makeEnv(ws.home, ws) });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Left .* unchanged/);
    assertSameSnapshot(before, snapshot(cache));
    assert.equal(existsSync(ws.stamp), false);
  });

  test(`${helper.name} helper refuses a mismatched origin and leaves original bytes`, () => {
    const ws = setupWorkspace(`${helper.name}-mismatch`);
    const cache = seedCache(ws.home, ws.fixture, "https://github.com/example/other.git");
    writeFileSync(join(cache, "marker.txt"), "do not touch\n");
    const before = snapshot(cache);
    const result = runHelper(cacheHelper(helper), { cwd: ws.cwd, env: makeEnv(ws.home, ws) });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /origin is not/);
    assertSameSnapshot(before, snapshot(cache));
    assert.equal(existsSync(ws.stamp), false);
  });

  test(`${helper.name} helper refuses local changes and a wrong requested ref`, () => {
    const ws = setupWorkspace(`${helper.name}-dirty`);
    const cache = seedCache(ws.home, ws.fixture);
    writeFileSync(join(cache, "bin/factory.mjs"), "tampered\n");
    const dirtyBefore = snapshot(cache);
    const dirty = runHelper(cacheHelper(helper), { cwd: ws.cwd, env: makeEnv(ws.home, ws) });
    assert.notEqual(dirty.status, 0);
    assert.match(dirty.stderr, /local changes/);
    assertSameSnapshot(dirtyBefore, snapshot(cache));
    assert.equal(existsSync(ws.stamp), false);

    git(["-C", cache, "checkout", "--", "bin/factory.mjs"]);
    const cleanBefore = snapshot(cache);
    const wrongRef = runHelper(cacheHelper(helper), {
      cwd: ws.cwd,
      env: makeEnv(ws.home, { ...ws, env: { FACTORY_REF: "topic" } }),
    });
    assert.notEqual(wrongRef.status, 0);
    assert.match(wrongRef.stderr, /requested ref/);
    assertSameSnapshot(cleanBefore, snapshot(cache));
    assert.equal(existsSync(ws.stamp), false);
  });

  test(`${helper.name} helper clones the requested ref into a missing cache`, () => {
    const ws = setupWorkspace(`${helper.name}-ref`);
    const result = runHelper(cacheHelper(helper), {
      cwd: ws.cwd,
      env: makeEnv(ws.home, { ...ws, env: { FACTORY_REF: "topic" } }),
    });
    assert.equal(result.status, 0, result.stderr);
    const cache = cacheDir(ws.home);
    assert.equal(existsSync(join(cache, "topic.txt")), true);
  });

  test(`${helper.name} helper keeps paths with spaces and XDG_CACHE_HOME`, () => {
    const ws = setupWorkspace(`${helper.name}-spaces`);
    const xdg = join(ws.home, "xdg cache");
    const result = runHelper(cacheHelper(helper), {
      cwd: ws.cwd,
      env: makeEnv(ws.home, { ...ws, env: { XDG_CACHE_HOME: xdg } }),
      args: ["path with spaces"],
    });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(existsSync(join(xdg, "codebyben-factory/bin/factory.mjs")), true);
    assert.deepEqual(JSON.parse(readFileSync(ws.stamp, "utf8")).argv, ["init", "path with spaces"]);
  });

  test(`${helper.name} helper leaves the cache absent after a failed clone`, () => {
    const ws = setupWorkspace(`${helper.name}-fail`);
    const cache = cacheDir(ws.home);
    const result = runHelper(cacheHelper(helper), {
      cwd: ws.cwd,
      env: makeEnv(ws.home, { ...ws, env: { FAIL_CLONE: "1" } }),
    });
    assert.notEqual(result.status, 0);
    assert.equal(existsSync(cache), false);
    assert.equal(existsSync(ws.stamp), false);
  });

  test(`${helper.name} helper refuses a symlink cache`, () => {
    const ws = setupWorkspace(`${helper.name}-symlink`);
    const real = seedCache(join(ws.home, "real"), ws.fixture);
    mkdirSync(join(ws.home, ".cache"), { recursive: true });
    const cache = cacheDir(ws.home);
    symlinkSync(real, cache);
    const before = snapshot(real);
    const result = runHelper(cacheHelper(helper), { cwd: ws.cwd, env: makeEnv(ws.home, ws) });
    assert.notEqual(result.status, 0);
    assertSameSnapshot(before, snapshot(real));
    assert.equal(existsSync(ws.stamp), false);
  });

  if (helper.adjacent) {
    test("factory helper uses an adjacent checkout and leaves the cache alone", () => {
      const ws = setupWorkspace("factory-adjacent");
      const adjacent = mkdtempSync(join(tmpdir(), "factory adjacent "));
      writeFakeCli(adjacent);
      writeFileSync(join(adjacent, "install.sh"), readFileSync(helper.script));
      chmodSync(join(adjacent, "install.sh"), 0o755);
      const cache = cacheDir(ws.home);
      mkdirSync(cache, { recursive: true });
      writeFileSync(join(cache, "poison.txt"), "poison\n");
      const before = snapshot(cache);
      const result = runHelper(join(adjacent, "install.sh"), {
        cwd: ws.cwd,
        env: makeEnv(ws.home, ws),
      });
      assert.equal(result.status, 0, result.stderr);
      assertSameCwd(JSON.parse(readFileSync(ws.stamp, "utf8")).cwd, ws.cwd);
      assertSameSnapshot(before, snapshot(cache));
    });
  }
}

test("public first-run copy stays inspectable and does not pipe a downloaded helper", () => {
  const pages = [
    "catalog/public/index.html",
    "catalog/public/guide.html",
    "catalog/public/plugin.html",
    "catalog/public/llms.txt",
    "catalog/public/skills/start/SKILL.md",
    "README.md",
  ];
  for (const page of pages) {
    const text = readFileSync(join(repoRoot, page), "utf8");
    assert.equal(/curl[^\n]*install\.sh[^\n]*\|/.test(text), false, page);
    assert.equal(text.includes("npx --yes github:codebyben001/factory"), false, page);
  }
  const helper = readFileSync(siteHelper, "utf8");
  assert.equal(helper.includes('rm -rf "$cache"'), false);
  assert.match(helper, /https:\/\/github.com\/codebyben001\/factory\.git/);
  assert.match(helper, /remote.origin.url/);
  assert.match(helper, /rev-parse HEAD/);
});
