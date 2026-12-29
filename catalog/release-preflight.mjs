#!/usr/bin/env node
// Verification for a trusted, ordinary, dedicated checkout. Not a sandbox.
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import {
  constants,
  closeSync,
  fstatSync,
  lstatSync,
  openSync,
  readFileSync,
  readSync,
  realpathSync,
  readdirSync,
} from "node:fs";
import { dirname, isAbsolute, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { sanitizedPath } from "./release-env.mjs";

const here = dirname(fileURLToPath(import.meta.url));
export const releasePins = JSON.parse(readFileSync(join(here, "release-pins.json"), "utf8"));
const nodeModules = {
  agentscope: ["", "apps/web", "apps/worker", "packages/core", "packages/sdk"],
  evalbench: ["", "dashboard", "packages/cli", "packages/core", "packages/runner", "scripts"],
  foundry: ["", "apps/worker", "packages/cli", "packages/core"],
  baton: [""],
  ctxpack: ["", "apps/worker", "packages/cli", "packages/core", "packages/mcp"],
  redline: ["", "apps/worker", "packages/cli", "packages/core", "packages/demo"],
};
const generated = {
  foundry: ["packages/cli/dist", "packages/core/dist", ".foundry/runs"],
  baton: ["dist"],
  ctxpack: [
    "packages/core/dist",
    "packages/cli/dist",
    "packages/mcp/dist",
    ...[
      "web-tree-sitter",
      "tree-sitter-javascript",
      "tree-sitter-typescript",
      "tree-sitter-tsx",
      "tree-sitter-python",
      "tree-sitter-go",
      "tree-sitter-rust",
    ].map((n) => "packages/core/wasm/" + n + ".wasm"),
  ],
  redline: ["packages/cli/dist"],
};
function fail(name, reason) {
  throw new Error("Release checkout " + name + ": " + reason);
}
function physicalDirectory(path, name) {
  const stat = lstatSync(path);
  if (!stat.isDirectory() || stat.isSymbolicLink() || realpathSync(path) !== resolve(path))
    fail(name, "expected ordinary physical directory");
  return { dev: stat.dev, ino: stat.ino };
}
function unchanged(path, identity, name) {
  const current = physicalDirectory(path, name);
  if (current.dev !== identity.dev || current.ino !== identity.ino)
    fail(name, "directory identity changed");
}
function regular(path, name) {
  const info = lstatSync(path);
  if (
    !info.isFile() ||
    info.isSymbolicLink() ||
    info.nlink !== 1 ||
    realpathSync(path) !== resolve(path)
  )
    fail(name, "unsafe metadata or tracked file");
}
function maybe(path) {
  try {
    lstatSync(path);
    return true;
  } catch (e) {
    if (e.code === "ENOENT") return false;
    throw e;
  }
}
// actions/checkout runs `git sparse-checkout disable` even for a pristine
// ordinary checkout, then unsets extensions.worktreeConfig. Git leaves these
// exact inactive settings in config.worktree. We permit only those bytes,
// after the ordinary local config has passed its separate allowlist (which
// rejects the extension). This does not enable linked or sparse worktrees.
const disabledWorktreeConfig = Buffer.from(
  "[core]\n\tsparseCheckout = false\n\tsparseCheckoutCone = false\n[index]\n\tsparse = false\n",
);
function verifyDisabledWorktreeResidue(gitDir, gitIdentity, name) {
  const path = join(gitDir, "config.worktree");
  if (!maybe(path)) return;
  unchanged(gitDir, gitIdentity, name);
  regular(path, name);
  if (constants.O_NOFOLLOW === undefined || constants.O_NONBLOCK === undefined)
    fail(name, "safe metadata file open unavailable");
  const before = lstatSync(path);
  if (before.size !== disabledWorktreeConfig.length)
    fail(name, "unsupported local Git worktree metadata");
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const current = fstatSync(fd);
    if (
      !current.isFile() ||
      current.nlink !== 1 ||
      current.dev !== before.dev ||
      current.ino !== before.ino ||
      current.size !== disabledWorktreeConfig.length
    )
      fail(name, "unsupported local Git worktree metadata");
    const data = Buffer.alloc(disabledWorktreeConfig.length + 1);
    let total = 0;
    while (total < data.length) {
      const count = readSync(fd, data, total, data.length - total, null);
      if (!count) break;
      total += count;
    }
    const after = fstatSync(fd);
    const named = lstatSync(path);
    unchanged(gitDir, gitIdentity, name);
    if (
      total !== disabledWorktreeConfig.length ||
      !data.subarray(0, total).equals(disabledWorktreeConfig) ||
      after.size !== current.size ||
      after.mtimeMs !== current.mtimeMs ||
      after.ctimeMs !== current.ctimeMs ||
      !named.isFile() ||
      named.nlink !== 1 ||
      named.dev !== current.dev ||
      named.ino !== current.ino ||
      realpathSync(path) !== path
    )
      fail(name, "unsupported local Git worktree metadata");
  } finally {
    closeSync(fd);
  }
}
function ordinaryTree(path, name, label) {
  // Reject Git metadata symlinks before running any commands; never read unknown
  // config values, object contents, or credential-bearing URLs into diagnostics.
  for (const entry of readdirSync(path, { withFileTypes: true })) {
    const child = join(path, entry.name);
    if (entry.isSymbolicLink()) fail(name, label + " symlink");
    if (entry.isDirectory()) ordinaryTree(child, name, label);
    else if (!entry.isFile()) fail(name, "unexpected " + label + " object");
  }
}
function gitEnv(env) {
  return {
    PATH: sanitizedPath({ currentPath: env.PATH }),
    HOME: env.HOME ?? "/nonexistent",
    LC_ALL: "C",
    LANG: "C",
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_ATTR_NOSYSTEM: "1",
    GIT_CONFIG_SYSTEM: "/dev/null",
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_TERMINAL_PROMPT: "0",
    GIT_OPTIONAL_LOCKS: "0",
    GIT_NO_REPLACE_OBJECTS: "1",
    GIT_PAGER: "cat",
  };
}
function git(cwd, args, env, name) {
  const r = spawnSync("git", ["-C", cwd, ...args], {
    env: gitEnv(env),
    encoding: "utf8",
    timeout: 30_000,
    maxBuffer: 8 * 1024 * 1024,
  });
  if (r.status !== 0 || r.error) fail(name, "Git verification failed (" + args[0] + ")");
  return r.stdout;
}
function permittedKey(key) {
  return /^(core\.(repositoryformatversion|filemode|bare|logallrefupdates|ignorecase|precomposeunicode)|remote\.origin\.(url|fetch)|branch\.[a-z0-9._/-]+\.(remote|merge)|gc\.auto)$/.test(
    key,
  );
}
function approvedOrigin(value, canonical) {
  if (
    typeof value !== "string" ||
    !/^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+(?:\.git)?$/.test(value)
  )
    return false;
  return value.replace(/\.git$/, "") === canonical.replace(/\.git$/, "");
}
function nul(text) {
  return text.split("\0").filter(Boolean);
}
function validateLocalConfig(cwd, gitDir, env, name, pin) {
  const config = join(gitDir, "config");
  regular(config, name);
  // Only explicit file parsing, no includes or repository discovery.
  const keys = nul(
    git(
      "/",
      ["config", "--file", config, "--no-includes", "--null", "--name-only", "--list"],
      env,
      name,
    ),
  );
  if (keys.some((key) => !permittedKey(key))) fail(name, "unapproved local Git config key");
  const values = new Map();
  for (const line of nul(
    git("/", ["config", "--file", config, "--no-includes", "--null", "--list"], env, name),
  )) {
    const split = line.indexOf("\n");
    if (split < 0) fail(name, "invalid local Git config");
    const key = line.slice(0, split),
      value = line.slice(split + 1);
    if (values.has(key)) fail(name, "duplicate local Git config key");
    values.set(key, value);
  }
  if (!approvedOrigin(values.get("remote.origin.url"), pin.origin))
    fail(name, "unexpected or insecure origin (redacted)");
  if (values.get("core.bare") !== "false" || values.get("core.repositoryformatversion") !== "0")
    fail(name, "unexpected local repository format");
  for (const [key, val] of values) {
    if (key === "remote.origin.url" || key === "core.repositoryformatversion") continue;
    if (
      key === "remote.origin.fetch" &&
      /^\+refs\/heads\/(?:\*|[A-Za-z0-9._/-]+):refs\/remotes\/origin\/(?:\*|[A-Za-z0-9._/-]+)$/.test(
        val,
      )
    )
      continue;
    if (key.endsWith(".remote") && key.startsWith("branch.") && val === "origin") continue;
    if (
      key.endsWith(".merge") &&
      key.startsWith("branch.") &&
      /^refs\/heads\/[A-Za-z0-9._/-]+$/.test(val)
    )
      continue;
    if (key === "gc.auto" && val === "0") continue;
    if (key.startsWith("core.") && /^(true|false)$/.test(val)) continue;
    fail(name, "unapproved local Git config value");
  }
}
function checkTracked(cwd, gitDir, env, name) {
  const records = nul(git(cwd, ["ls-files", "-v", "-z"], env, name));
  for (const row of records) {
    // H: regular cached tracked file. Lowercase H = assume-unchanged; S = skip-worktree.
    if (!row.startsWith("H ")) fail(name, "unexpected Git index flag");
    const rel = row.slice(2);
    const path = resolve(cwd, rel);
    if (!path.startsWith(cwd + sep) || path.startsWith(gitDir + sep))
      fail(name, "unsafe tracked path");
    regular(path, name);
  }
  const stages = nul(git(cwd, ["ls-files", "--stage", "-z"], env, name));
  // Do not trust Git's cached stat information alone (same-size/mtime edits).
  for (const row of stages) {
    const match = /^(100(?:644|755)) ([0-9a-f]{40}) 0\t([\s\S]+)$/.exec(row);
    if (!match) fail(name, "unexpected tracked file mode or stage");
    const path = resolve(cwd, match[3]);
    if (!path.startsWith(cwd + sep) || path.startsWith(gitDir + sep))
      fail(name, "unsafe tracked path");
    regular(path, name);
    if (constants.O_NOFOLLOW === undefined || constants.O_NONBLOCK === undefined)
      fail(name, "safe tracked file open unavailable");
    const before = lstatSync(path);
    const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const current = fstatSync(fd);
      if (
        !current.isFile() ||
        current.nlink !== 1 ||
        current.dev !== before.dev ||
        current.ino !== before.ino ||
        current.size > 64 * 1024 * 1024 ||
        Boolean(current.mode & 0o100) !== (match[1] === "100755")
      )
        fail(name, "tracked identity, size or executable mode changed");
      const data = readFileSync(fd);
      const after = fstatSync(fd);
      if (
        data.length !== current.size ||
        after.size !== current.size ||
        after.mtimeMs !== current.mtimeMs ||
        after.ctimeMs !== current.ctimeMs ||
        realpathSync(path) !== path
      )
        fail(name, "tracked file changed during verification");
      const blob = createHash("sha1")
        .update("blob " + data.length + "\0")
        .update(data)
        .digest("hex");
      if (blob !== match[2]) fail(name, "modified tracked file (blob differs)");
    } finally {
      closeSync(fd);
    }
  }
}
function permittedGeneratedPaths(name) {
  return [
    ...(nodeModules[name] ?? []).map((p) => (p ? p + "/node_modules" : "node_modules")),
    ...(generated[name] ?? []),
  ];
}
function inspectGenerated(cwd, name, rel) {
  // Git can collapse a whole ignored parent directory. Drill down only until
  // an exact generated output is found: .foundry/runs does not allow config.
  const allowed = permittedGeneratedPaths(name);
  const clean = rel.replace(/\/$/, "");
  const components = clean.split("/");
  let path = cwd;
  for (const unit of components) {
    if (!unit || unit === "." || unit === "..") fail(name, "unsafe ignored path");
    path = join(path, unit);
    const stat = lstatSync(path);
    if (stat.isSymbolicLink() || realpathSync(path) !== path)
      fail(name, "redirected generated output");
  }
  const selected = allowed.find((prefix) => clean === prefix || clean.startsWith(prefix + "/"));
  if (selected) {
    const stat = lstatSync(path);
    if (selected.endsWith("/node_modules") || selected === "node_modules") return;
    if (selected.endsWith(".wasm")) {
      if (clean !== selected) fail(name, "unexpected generated WASM path");
      regular(path, name);
    } else if (stat.isDirectory()) ordinaryTree(path, name, "generated output");
    else regular(path, name);
    return;
  }
  if (!allowed.some((prefix) => prefix.startsWith(clean + "/")) || !lstatSync(path).isDirectory())
    fail(name, "unexpected ignored files; use a fresh dedicated checkout");
  for (const entry of readdirSync(path)) inspectGenerated(cwd, name, clean + "/" + entry);
}
export function verifyReleaseCheckouts(
  root,
  { pins = releasePins, phase = "prepare", env = process.env } = {},
) {
  if (!["prepare", "run"].includes(phase) || !isAbsolute(root) || resolve(root) !== root)
    throw new Error("Expected an absolute physical release workspace and prepare/run phase");
  const rootIdentity = physicalDirectory(root, "workspace");
  for (const [name, pin] of Object.entries(pins)) {
    if (
      !/^[a-z][a-z0-9-]*$/.test(name) ||
      !/^[0-9a-f]{40}$/.test(pin.commit) ||
      !/^[0-9a-f]{40}$/.test(pin.tree) ||
      pin.origin !== "https://github.com/codebyben001/" + name + ".git"
    )
      fail(name, "invalid reviewed pin");
    const cwd = join(root, name);
    try {
      unchanged(root, rootIdentity, name);
      const identity = physicalDirectory(cwd, name);
      const gitDir = join(cwd, ".git");
      const gitIdentity = physicalDirectory(gitDir, name);
      ordinaryTree(gitDir, name, "Git metadata");
      for (const path of [
        "commondir",
        "gitdir",
        "objects/info/alternates",
        "objects/info/http-alternates",
        "info/grafts",
        "info/attributes",
        "info/sparse-checkout",
        "refs/replace",
      ])
        if (maybe(join(gitDir, path))) fail(name, "unsupported local Git metadata");
      if (maybe(join(gitDir, "info/exclude"))) {
        const path = join(gitDir, "info/exclude");
        regular(path, name);
        if (
          readFileSync(path, "utf8")
            .split(/\r?\n/)
            .some((line) => line.trim() && !line.trim().startsWith("#"))
        )
          fail(name, "local ignore rules are not permitted");
      }
      validateLocalConfig(cwd, gitDir, env, name, pin);
      verifyDisabledWorktreeResidue(gitDir, gitIdentity, name);
      unchanged(cwd, identity, name);
      unchanged(gitDir, gitIdentity, name);
      const paths = git(
        cwd,
        [
          "rev-parse",
          "--path-format=absolute",
          "--show-toplevel",
          "--absolute-git-dir",
          "--git-common-dir",
        ],
        env,
        name,
      )
        .trim()
        .split("\n");
      if (paths.length !== 3 || paths[0] !== cwd || paths[1] !== gitDir || paths[2] !== gitDir)
        fail(name, "unexpected repository top-level or Git directory");
      const ids = git(cwd, ["rev-parse", "HEAD", "HEAD^{tree}"], env, name).trim().split("\n");
      if (ids.length !== 2 || ids[0] !== pin.commit || ids[1] !== pin.tree)
        fail(name, "commit or tree does not match reviewed pin");
      checkTracked(cwd, gitDir, env, name);
      if (
        git(
          cwd,
          ["status", "--porcelain=v1", "--untracked-files=all", "--ignore-submodules=none", "-z"],
          env,
          name,
        )
      )
        fail(name, "modified or untracked checkout");
      const ignored = nul(
        git(
          cwd,
          ["ls-files", "--others", "--ignored", "--exclude-standard", "--directory", "-z"],
          env,
          name,
        ),
      );
      for (const rel of ignored) {
        if (phase !== "run") fail(name, "unexpected ignored files; use a fresh dedicated checkout");
        inspectGenerated(cwd, name, rel);
      }
      unchanged(root, rootIdentity, name);
      unchanged(cwd, identity, name);
      unchanged(gitDir, gitIdentity, name);
    } catch (e) {
      if (e.message.startsWith("Release checkout ")) throw e;
      fail(name, "unable to verify ordinary physical checkout");
    }
  }
}

function isCliEntrypoint() {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}
if (isCliEntrypoint()) {
  try {
    const [phase] = process.argv.slice(2);
    if (
      !process.env.CODEBYBEN_REPOS ||
      process.argv.length !== 3 ||
      !["prepare", "run"].includes(phase)
    )
      throw new Error("Use release-preflight.mjs prepare|run with an absolute CODEBYBEN_REPOS");
    verifyReleaseCheckouts(process.env.CODEBYBEN_REPOS, { phase });
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}
