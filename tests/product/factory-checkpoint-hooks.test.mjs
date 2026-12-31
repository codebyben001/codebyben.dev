import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("../../", import.meta.url));
const config = (name) =>
  JSON.parse(fs.readFileSync(join(repo, `examples/factory-checkpoint-hooks/${name}.json`), "utf8"))
    .hooks;
const example = JSON.parse(
  fs
    .readFileSync(
      join(repo, "product/factory/skills/codebyben-checkpoint/references/ledger.md"),
      "utf8",
    )
    .split("```json\n")[1]
    .split("```")[0],
);

function project(t, host) {
  const root = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), "hooks ")));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const gitEnv = {
    ...process.env,
    HOME: root,
    XDG_CONFIG_HOME: root,
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_GLOBAL: "/dev/null",
  };
  execFileSync("git", ["init", "-q"], { cwd: root, env: gitEnv });
  const dir = join(root, ".codebyben/factory/orders-1");
  fs.mkdirSync(join(root, ".codebyben/factory"), { recursive: true, mode: 0o700 });
  fs.writeFileSync(join(root, ".codebyben/.gitignore"), "*\n", { mode: 0o600 });
  const table = config(host);
  const run = (event, input = {}, env = {}) => {
    const { status, stdout, stderr } = spawnSync(
      "/bin/sh",
      ["-c", table[event][0].hooks[0].command],
      {
        cwd: root,
        input: JSON.stringify({ hook_event_name: event, ...input }),
        encoding: "utf8",
        env: { ...gitEnv, CLAUDE_PROJECT_DIR: root, ...env },
      },
    );
    assert.equal(status, 0, stderr);
    assert.equal(stderr, "");
    if (!stdout) return { refused: false, reason: "" };
    const out = JSON.parse(stdout);
    const specific = out.hookSpecificOutput;
    if (event === "PreToolUse") {
      assert.equal(specific.hookEventName, event);
      assert.equal(specific.permissionDecision, "deny");
      return { refused: true, reason: specific.permissionDecisionReason };
    }
    assert.equal(out.decision, "block");
    if (host === "codex" && event === "UserPromptSubmit")
      assert.equal(out.systemMessage, out.reason);
    return { refused: true, reason: out.reason };
  };
  return {
    root,
    dir,
    run,
    save(content = example, g = 1) {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      fs.writeFileSync(
        join(dir, `g${g}.json`),
        typeof content === "string" ? content : JSON.stringify(content),
        { mode: 0o600 },
      );
    },
    gates: (env = {}) => [
      run("UserPromptSubmit", { prompt: "Resume orders-1" }, env).refused,
      run("PreToolUse", {}, env).refused,
      run("Stop", { stop_hook_active: false }, env).refused,
    ],
  };
}

const refused = [true, true, true];
const allowed = [false, false, false];
const reminded = [false, false, true];
const check = { prompt: "Check Factory hooks" };

const edited = (change) => {
  const copy = structuredClone(example);
  change(copy);
  return copy;
};

function spyJq(p) {
  const marker = join(p.root, "jq-reads.log");
  const bin = join(p.root, "jq-spy");
  fs.mkdirSync(bin);
  const jq = execFileSync("which", ["jq"], { encoding: "utf8" }).trim();
  fs.writeFileSync(
    join(bin, "jq"),
    '#!/bin/sh\nprintf "%s\n" "$*" >> ' +
      JSON.stringify(marker) +
      "\nexec " +
      JSON.stringify(jq) +
      ' "$@"\n',
    { mode: 0o755 },
  );
  return { marker, env: { PATH: bin + ":" + process.env.PATH } };
}

// Real ACL checks on Darwin and Linux (the acl package supplies setfacl and getfacl).
function addAcl(path) {
  if (process.platform === "darwin") {
    execFileSync("/bin/chmod", ["+a", "everyone allow read", path]);
    // macOS can display only @, not +, when ACLs and xattrs coexist.
    execFileSync("/usr/bin/xattr", ["-w", "com.codebyben.fixture", "synthetic", path]);
    const detail = execFileSync("/bin/ls", ["-ldne", path], { encoding: "utf8" });
    assert.match(detail, /^[-d].{9}@ /);
    assert.match(detail, /\n\s*0:.*allow/);
    return () => {
      assert.equal(execFileSync("/bin/ls", ["-ldne", path], { encoding: "utf8" }), detail);
      assert.equal(
        execFileSync("/usr/bin/xattr", ["-p", "com.codebyben.fixture", path], {
          encoding: "utf8",
        }).trim(),
        "synthetic",
      );
    };
  }
  // Preserve base mode bits: a named ACL entry can exist even with an empty mask.
  execFileSync("setfacl", ["-m", "u:65534:r--,m::---", path]);
  const detail = execFileSync("getfacl", ["-c", "-s", "--", path], { encoding: "utf8" });
  assert.match(detail, /user:[^:]+:r--/);
  return () =>
    assert.equal(execFileSync("getfacl", ["-c", "-s", "--", path], { encoding: "utf8" }), detail);
}

function linuxMetadata(p, response, target = "g1.json", implementation = "gnu") {
  // Exercise the Linux-specific command path without pretending it is a real ACL filesystem.
  const bin = join(p.root, "linux-metadata-bin");
  fs.mkdirSync(bin);
  for (const tool of ["git", "grep", "sort", "tail", "id", "chmod", "mkdir"]) {
    fs.symlinkSync(execFileSync("which", [tool], { encoding: "utf8" }).trim(), join(bin, tool));
  }
  const executable = (name, body) =>
    fs.writeFileSync(join(bin, name), "#!" + process.execPath + "\n" + body, { mode: 0o755 });
  executable("uname", 'console.log("Linux")');
  executable(
    "ls",
    `
    const fs = require("node:fs"), args = process.argv.slice(2);
    if (args[0] === "--version") { console.log(${JSON.stringify(response === "unknown-ls" ? "unrecognized" : implementation === "uutils" ? "ls (uutils coreutils) 0.10.0" : "ls (GNU coreutils) 9.5")}); process.exit(); }
    if (args[0] !== "-ldn") process.exit(1);
    const st = fs.lstatSync(args[1]);
    const suffix = args[1].endsWith(${JSON.stringify(target)}) ? ${JSON.stringify(response === "unknown-mode" ? "?" : response === "acl-mode" ? "+" : response === "context" ? "." : "")} : "";
    const mode = (st.isDirectory() ? "d" : "-") + [0o400,0o200,0o100,0o40,0o20,0o10,0o4,0o2,0o1].map((bit,i)=> st.mode & bit ? "rwx"[i % 3] : "-").join("");
    console.log(mode + suffix + " " + st.nlink + " " + st.uid + " 0 fixture");
  `,
  );
  if (response !== "missing") {
    executable(
      "getfacl",
      `
      const args = process.argv.slice(2), response = ${JSON.stringify(response)};
      if (args[0] === "--version") { console.log(response === "unknown-tool" ? "unrecognized" : "getfacl 2.3.2"); process.exit(); }
      if (args[0] !== "-c" || args[1] !== "-s" || args[2] !== "--" || Object.hasOwn(process.env, "POSIXLY_CORRECT")) process.exit(2);
      if (!args[3].endsWith(${JSON.stringify(target)})) process.exit();
      if (response === "acl") console.log("user:65534:r--\\nmask::---");
      if (response === "default-acl") console.log("default:user:65534:r-x");
      if (response === "unknown-output") console.log("unexpected metadata");
      if (response === "warning") console.error("unknown ACL status");
      if (response === "error") process.exit(3);
    `,
    );
  }
  const spy = spyJq(p);
  return {
    marker: spy.marker,
    env: { PATH: join(p.root, "jq-spy") + ":" + bin, POSIXLY_CORRECT: "1" },
  };
}

for (const host of ["claude", "codex"]) {
  test(`${host}: before the first save only stop reminds once`, (t) => {
    const p = project(t, host);
    assert.deepEqual(p.gates(), reminded);
    assert.match(p.run("Stop").reason, /grants no permission to save.*keep any handoff in chat/);
    assert.equal(p.run("Stop", { stop_hook_active: true }).refused, false);
    fs.mkdirSync(p.dir, { mode: 0o700 });
    assert.deepEqual(p.gates(), reminded);
  });

  test(`${host}: the check prompt is always answered by the hook`, (t) => {
    const p = project(t, host);
    assert.match(p.run("UserPromptSubmit", check).reason, /^Factory hooks are active/);
    p.save();
    assert.match(p.run("UserPromptSubmit", check).reason, /^Factory hooks are active/);
    p.save("{");
    assert.match(p.run("UserPromptSubmit", check).reason, /^Factory hooks are active/);
  });

  test(`${host}: the published ledger example passes`, (t) => {
    const p = project(t, host);
    p.save();
    assert.deepEqual(p.gates(), allowed);
  });

  test(`${host}: a checkpoint in the wrong place counts as missing`, (t) => {
    const p = project(t, host);
    fs.writeFileSync(join(p.root, "g1.json"), JSON.stringify(example));
    fs.writeFileSync(join(p.root, ".codebyben/g1.json"), JSON.stringify(example));
    assert.deepEqual(p.gates(), reminded);
  });

  test(`${host}: invalid checkpoints are refused`, (t) => {
    const p = project(t, host);
    const invalid = {
      empty: "",
      truncated: '{"version": 1,',
      array: "[]",
      extraKey: edited((r) => (r.release = "approved")),
      missingKey: edited((r) => delete r.gaps),
      version: edited((r) => (r.version = 2)),
      group: edited((r) => (r.group = "other-1")),
      generation: edited((r) => (r.generation = 2)),
      noTasks: edited((r) => (r.tasks = [])),
      noLabel: edited((r) => delete r.tasks[0].label),
      status: edited((r) => (r.tasks[0].status = "pending")),
      evidence: edited((r) => (r.evidence = {})),
      next: edited((r) => (r.next = "")),
    };
    for (const [name, content] of Object.entries(invalid)) {
      p.save(content);
      assert.deepEqual(p.gates(), refused, name);
    }
    assert.match(p.run("PreToolUse").reason, /hold the handoff and report in chat/);
  });

  test(`${host}: a corrected later generation supersedes a bad one`, (t) => {
    const p = project(t, host);
    p.save("{", 9);
    p.save(
      edited((r) => (r.generation = 10)),
      10,
    );
    assert.deepEqual(p.gates(), allowed);
    fs.mkdirSync(join(p.dir, "../other-1"), { mode: 0o700 });
    assert.deepEqual(p.gates(), allowed);
    fs.writeFileSync(join(p.dir, "../other-1/g1.json"), "{", { mode: 0o600 });
    assert.deepEqual(p.gates(), refused);
  });

  test(host + ": prepared private ignored checkpoints still reach jq once per event", (t) => {
    const p = project(t, host);
    p.save();
    const spy = spyJq(p);
    assert.deepEqual(p.gates(spy.env), allowed);
    assert.equal(fs.readFileSync(spy.marker, "utf8").trim().split("\n").length, 3);
  });

  for (const kind of [
    "parent-symlink",
    "factory-symlink",
    "group-symlink",
    "file-symlink",
    "hardlink",
    "tracked",
    "unignored",
    "nonprivate-file",
    "nonprivate-parent",
    "nonprivate-group",
    "orphan-hardlink",
    "orphan-draft-only",
    "nonregular-file",
    "unsafe-group-label",
  ]) {
    test(host + ": " + kind + " refuses before jq reads any checkpoint bytes", (t) => {
      const p = project(t, host);
      p.save();
      const checkpoint = join(p.dir, "g1.json");
      const parent = join(p.root, ".codebyben");
      const factory = join(parent, "factory");
      const outside = join(p.root, "outside-ledger");
      const original = JSON.stringify(example);
      fs.writeFileSync(outside, original, { mode: 0o600 });
      if (kind === "parent-symlink") {
        const parked = join(p.root, "outside-storage");
        fs.renameSync(parent, parked);
        fs.symlinkSync(parked, parent);
      } else if (kind === "factory-symlink") {
        const parked = join(p.root, "outside-factory");
        fs.renameSync(factory, parked);
        fs.symlinkSync(parked, factory);
      } else if (kind === "group-symlink") {
        const parked = join(p.root, "outside-group");
        fs.renameSync(p.dir, parked);
        fs.symlinkSync(parked, p.dir);
      } else if (kind === "file-symlink" || kind === "hardlink") {
        fs.unlinkSync(checkpoint);
        (kind === "file-symlink" ? fs.symlinkSync : fs.linkSync)(outside, checkpoint);
      } else if (kind === "tracked") {
        execFileSync("git", ["add", "-f", checkpoint], { cwd: p.root });
      } else if (kind === "unignored") {
        fs.unlinkSync(join(parent, ".gitignore"));
      } else if (kind === "nonprivate-file") {
        fs.chmodSync(checkpoint, 0o644);
      } else if (kind === "nonprivate-parent") {
        fs.chmodSync(parent, 0o755);
      } else if (kind === "nonprivate-group") {
        fs.chmodSync(p.dir, 0o755);
      } else if (kind === "orphan-hardlink") {
        fs.linkSync(checkpoint, join(p.dir, ".tmp.interrupted"));
      } else if (kind === "orphan-draft-only") {
        fs.renameSync(checkpoint, join(p.dir, ".tmp.interrupted"));
      } else if (kind === "nonregular-file") {
        fs.unlinkSync(checkpoint);
        fs.mkdirSync(checkpoint, { mode: 0o700 });
      } else if (kind === "unsafe-group-label") {
        fs.renameSync(p.dir, join(factory, "zz unsafe"));
      }
      const spy = spyJq(p);
      assert.deepEqual(p.gates(spy.env), refused);
      assert.match(
        p.run("UserPromptSubmit", { prompt: "Resume orders-1" }, spy.env).reason,
        /Leave checkpoint bytes unread/,
      );
      assert.equal(fs.existsSync(spy.marker), false);
      assert.equal(fs.readFileSync(outside, "utf8"), original);
      if (kind.startsWith("orphan-")) {
        assert.equal(fs.readFileSync(join(p.dir, ".tmp.interrupted"), "utf8"), original);
        assert.equal(p.run("Stop", { stop_hook_active: true }, spy.env).refused, false);
        assert.equal(fs.existsSync(spy.marker), false);
      }
    });
  }

  for (const target of ["parent", "factory", "group", "checkpoint", "ignore"]) {
    test(host + ": real ACL on " + target + " refuses all events before parsing", (t) => {
      const p = project(t, host);
      p.save();
      const parent = join(p.root, ".codebyben");
      const path = {
        parent,
        factory: join(parent, "factory"),
        group: p.dir,
        checkpoint: join(p.dir, "g1.json"),
        ignore: join(parent, ".gitignore"),
      }[target];
      const unchanged = addAcl(path);
      const spy = spyJq(p);
      assert.deepEqual(p.gates(spy.env), refused);
      assert.equal(fs.existsSync(spy.marker), false);
      unchanged();
    });
  }

  test(
    host + ": Darwin xattrs without ACLs remain valid",
    { skip: process.platform !== "darwin" },
    (t) => {
      const p = project(t, host);
      p.save();
      const parent = join(p.root, ".codebyben");
      for (const path of [
        parent,
        join(parent, "factory"),
        p.dir,
        join(p.dir, "g1.json"),
        join(parent, ".gitignore"),
      ]) {
        execFileSync("/usr/bin/xattr", ["-w", "com.codebyben.fixture", "synthetic", path]);
        assert.match(
          execFileSync("/bin/ls", ["-ldne", path], { encoding: "utf8" }),
          /^[-d].{9}@ [^\n]+\n$/,
        );
      }
      const spy = spyJq(p);
      assert.deepEqual(p.gates(spy.env), allowed);
      assert.equal(fs.readFileSync(spy.marker, "utf8").trim().split("\n").length, 3);
    },
  );

  for (const response of [
    "clean",
    "context",
    "missing",
    "unknown-tool",
    "unknown-ls",
    "acl",
    "default-acl",
    "unknown-output",
    "warning",
    "error",
    "unknown-mode",
    "acl-mode",
  ]) {
    test(host + ": mocked Linux ACL metadata " + response, (t) => {
      const p = project(t, host);
      p.save();
      const spy = linuxMetadata(p, response);
      const valid = response === "clean" || response === "context";
      assert.deepEqual(p.gates(spy.env), valid ? allowed : refused);
      assert.equal(fs.existsSync(spy.marker), valid);
    });
  }

  for (const response of [
    "clean",
    "context",
    "acl",
    "default-acl",
    "unknown-mode",
    "warning",
    "missing",
  ]) {
    test(host + ": Ubuntu uutils listing with " + response + " ACL metadata", (t) => {
      const p = project(t, host);
      p.save();
      const spy = linuxMetadata(p, response, "g1.json", "uutils");
      const valid = response === "clean" || response === "context";
      assert.deepEqual(p.gates(spy.env), valid ? allowed : refused);
      assert.equal(fs.existsSync(spy.marker), valid);
    });
  }

  test(host + ": unsafe later group is found before any earlier valid ledger is parsed", (t) => {
    const p = project(t, host);
    p.save();
    const group = join(p.root, ".codebyben/factory/zz-2");
    fs.mkdirSync(group, { mode: 0o700 });
    const outside = join(p.root, "outside-later");
    fs.writeFileSync(outside, "synthetic outside marker", { mode: 0o600 });
    fs.symlinkSync(outside, join(group, "g1.json"));
    const spy = spyJq(p);
    assert.deepEqual(p.gates(spy.env), refused);
    assert.equal(fs.existsSync(spy.marker), false);
    assert.equal(fs.readFileSync(outside, "utf8"), "synthetic outside marker");
  });

  test(`${host}: a missing jq refuses`, (t) => {
    const p = project(t, host);
    const bin = join(p.root, "bin");
    fs.mkdirSync(bin);
    for (const tool of ["git", "find", "ls", "grep", "sort", "tail"]) {
      fs.symlinkSync(execFileSync("which", [tool], { encoding: "utf8" }).trim(), join(bin, tool));
    }
    for (const event of Object.keys(config(host))) {
      assert.match(p.run(event, {}, { PATH: bin }).reason, /needs jq/, event);
    }
  });

  test(`${host}: no hook speaks for the project owner`, () => {
    assert.deepEqual(Object.keys(config(host)), ["UserPromptSubmit", "PreToolUse", "Stop"]);
    assert.doesNotMatch(JSON.stringify(config(host)), /owner request|I request/i);
  });
}

const setup = fs
  .readFileSync(join(repo, "examples/factory-checkpoint-hooks/README.md"), "utf8")
  .split("```sh\n")[1]
  .split("```")[0];

function bare(t) {
  const { root } = project(t, "claude");
  fs.rmSync(join(root, ".codebyben"), { recursive: true });
  const env = { ...process.env, HOME: root, XDG_CONFIG_HOME: root, GIT_CONFIG_NOSYSTEM: "1" };
  const ignore = join(root, ".codebyben/.gitignore");
  return {
    root,
    ignore,
    run: (extraEnv = {}) =>
      spawnSync("/bin/sh", ["-c", setup], {
        cwd: root,
        env: { ...env, ...extraEnv },
        encoding: "utf8",
      }),
    git: (...args) => execFileSync("git", args, { cwd: root, env, encoding: "utf8" }),
  };
}

test("setup creates private, ignored storage and can run again", (t) => {
  const p = bare(t);
  for (let i = 0; i < 2; i++) {
    assert.match(p.run().stdout, /storage is ready/);
    assert.equal(fs.readFileSync(p.ignore, "utf8"), "*\n");
    assert.equal(fs.statSync(join(p.root, ".codebyben/factory")).mode & 0o777, 0o700);
  }
  assert.equal(p.git("status", "--porcelain"), "");
});

test("setup keeps an existing ignore file", (t) => {
  const p = bare(t);
  fs.mkdirSync(join(p.root, ".codebyben"), { mode: 0o755 });
  fs.writeFileSync(p.ignore, "# mine\nfactory/\n");
  assert.equal(p.run().status, 0);
  assert.equal(fs.readFileSync(p.ignore, "utf8"), "# mine\nfactory/\n");
  assert.equal(fs.statSync(join(p.root, ".codebyben")).mode & 0o777, 0o700);
  fs.writeFileSync(p.ignore, "other/\n");
  assert.equal(p.run().status, 1);
  assert.equal(fs.readFileSync(p.ignore, "utf8"), "other/\n");
});

test("setup accepts a project ignore rule", (t) => {
  const p = bare(t);
  fs.writeFileSync(join(p.root, ".gitignore"), ".codebyben/\n");
  assert.equal(p.run().status, 0);
  assert.ok(!fs.existsSync(p.ignore));
});

test("setup refuses tracked storage and linked folders", (t) => {
  const p = bare(t);
  fs.mkdirSync(join(p.root, ".codebyben/factory/orders-1"), { recursive: true });
  fs.writeFileSync(join(p.root, ".codebyben/factory/orders-1/g1.json"), "{}");
  p.git("add", "-f", ".codebyben");
  assert.equal(p.run().status, 1);
  fs.rmSync(join(p.root, ".codebyben"), { recursive: true });
  fs.mkdirSync(join(p.root, "elsewhere"));
  fs.symlinkSync(join(p.root, "elsewhere"), join(p.root, ".codebyben"));
  assert.equal(p.run().status, 1);
  assert.deepEqual(fs.readdirSync(join(p.root, "elsewhere")), []);
});

test("setup refuses tracked root ignore and an outside hardlinked ignore without touching its bytes", (t) => {
  const p = bare(t);
  fs.mkdirSync(join(p.root, ".codebyben"), { mode: 0o700 });
  fs.writeFileSync(p.ignore, "*\n", { mode: 0o600 });
  p.git("add", "-f", ".codebyben/.gitignore");
  assert.equal(p.run().status, 1);
  assert.equal(fs.readFileSync(p.ignore, "utf8"), "*\n");
  p.git("rm", "--cached", "-f", ".codebyben/.gitignore");
  fs.unlinkSync(p.ignore);
  const outside = join(p.root, "outside-ignore");
  fs.writeFileSync(outside, "*\n", { mode: 0o600 });
  fs.linkSync(outside, p.ignore);
  assert.equal(p.run().status, 1);
  assert.equal(fs.readFileSync(outside, "utf8"), "*\n");
  assert.equal(fs.existsSync(join(p.root, ".codebyben/factory")), false);
});

for (const target of ["parent", "factory", "ignore"]) {
  test("setup refuses real ACL on " + target + " before chmod or writes", (t) => {
    const p = bare(t);
    const parent = join(p.root, ".codebyben");
    const factory = join(parent, "factory");
    fs.mkdirSync(factory, { recursive: true, mode: 0o755 });
    fs.writeFileSync(p.ignore, "*\n", { mode: 0o600 });
    const path = { parent, factory, ignore: p.ignore }[target];
    const unchanged = addAcl(path);
    const mode = fs.statSync(parent).mode;
    const factoryMode = fs.statSync(factory).mode;
    const result = p.run();
    assert.equal(result.status, 1);
    assert.doesNotMatch(result.stdout, /storage is ready/);
    assert.equal(fs.statSync(parent).mode, mode);
    assert.equal(fs.statSync(factory).mode, factoryMode);
    assert.equal(fs.readFileSync(p.ignore, "utf8"), "*\n");
    unchanged();
  });
}

test("setup refuses a newly inherited ACL before chmod or ignore-file creation", (t) => {
  const p = bare(t);
  if (process.platform === "darwin") {
    execFileSync("/bin/chmod", ["+a", "everyone allow list,search,directory_inherit", p.root]);
  } else {
    execFileSync("setfacl", ["-m", "d:u:65534:r-x", p.root]);
  }
  const result = p.run();
  assert.equal(result.status, 1);
  assert.doesNotMatch(result.stdout, /storage is ready/);
  assert.equal(fs.existsSync(p.ignore), false);
  const parent = join(p.root, ".codebyben");
  const detail =
    process.platform === "darwin"
      ? execFileSync("/bin/ls", ["-ldne", parent], { encoding: "utf8" })
      : execFileSync("getfacl", ["-c", "-s", "--", parent], { encoding: "utf8" });
  assert.match(detail, process.platform === "darwin" ? /inherited allow/ : /default:user:/);
});

for (const response of [
  "missing",
  "unknown-tool",
  "unknown-ls",
  "acl",
  "default-acl",
  "unknown-output",
  "warning",
  "error",
  "unknown-mode",
  "acl-mode",
]) {
  test("setup refuses mocked Linux " + response + " without changing existing permissions", (t) => {
    const p = bare(t);
    const parent = join(p.root, ".codebyben");
    fs.mkdirSync(parent, { mode: 0o755 });
    const mode = fs.statSync(parent).mode;
    const spy = linuxMetadata(p, response, ".codebyben");
    const result = p.run(spy.env);
    assert.equal(result.status, 1);
    assert.doesNotMatch(result.stdout, /storage is ready/);
    assert.equal(fs.statSync(parent).mode, mode);
    assert.equal(fs.existsSync(join(parent, "factory")), false);
    assert.equal(fs.existsSync(p.ignore), false);
  });
}

for (const response of ["clean", "acl", "default-acl", "unknown-mode"]) {
  test("setup with Ubuntu uutils listing and " + response + " ACL metadata", (t) => {
    const p = bare(t);
    const parent = join(p.root, ".codebyben");
    fs.mkdirSync(parent, { mode: 0o755 });
    const mode = fs.statSync(parent).mode;
    const spy = linuxMetadata(p, response, ".codebyben", "uutils");
    const result = p.run(spy.env);
    if (response === "clean") {
      assert.equal(result.status, 0, result.stderr);
      assert.match(result.stdout, /storage is ready/);
      assert.equal(fs.statSync(parent).mode & 0o777, 0o700);
      assert.equal(fs.readFileSync(p.ignore, "utf8"), "*\n");
    } else {
      assert.equal(result.status, 1);
      assert.doesNotMatch(result.stdout, /storage is ready/);
      assert.equal(fs.statSync(parent).mode, mode);
      assert.equal(fs.existsSync(join(parent, "factory")), false);
      assert.equal(fs.existsSync(p.ignore), false);
    }
  });
}

test("handoff matchers cover subagent tools", () => {
  const codex = new RegExp(config("codex").PreToolUse[0].matcher);
  for (const name of ["spawn_agent", "collaborationspawn_agent", "multi_agent_v1send_input"]) {
    assert.ok(codex.test(name), name);
  }
  assert.ok(!codex.test("Bash") && !codex.test("collaborationwait_agent"));
  assert.ok(config("claude").PreToolUse[0].matcher.split("|").includes("Agent"));
});

test("the command-free variant uses only agent hooks", () => {
  const table = config("claude-agent");
  assert.deepEqual(Object.keys(table), ["UserPromptSubmit", "PreToolUse", "Stop"]);
  for (const [group] of Object.values(table)) {
    assert.equal(group.hooks[0].type, "agent");
    const { prompt } = group.hooks[0];
    assert.ok(prompt.endsWith("$ARGUMENTS"));
    assert.match(prompt, /accept a done task whose evidence is all reported/);
    assert.doesNotMatch(prompt, /needs at least one observed/);
    assert.match(prompt, /metadata-only storage read gate/);
    assert.match(prompt, /Git-ignored, untracked checkpoint paths/);
    assert.match(prompt, /refuse without opening checkpoint bytes/);
    assert.match(prompt, /Never read or remove a draft/);
    assert.match(prompt, /ls -ldne/);
    assert.match(prompt, /getfacl -c -s/);
    assert.match(prompt, /missing ACL support/);
  }
});

test("macOS hook evidence distinguishes tested host modes from unverified behavior", () => {
  const guide = fs.readFileSync(join(repo, "examples/factory-checkpoint-hooks/README.md"), "utf8");
  assert.doesNotMatch(guide, /They have not been run on macOS/);
  const mac = guide.match(
    /On 31 December 2026, the 22-case command and setup suite[\s\S]*?Sources, read 31 December 2026:/,
  )?.[0];
  assert.ok(mac);
  assert.match(mac, /macOS 27\.3\.1 \(arm64\) using `\/bin\/sh`/);
  assert.match(
    mac,
    /Codex CLI 0\.180\.0 in `--no-daemon` mode presented the interactive folder trust and hook review screens/,
  );
  assert.match(mac, /fresh `codex exec --no-daemon` used that saved trust/);
  assert.match(mac, /blocked before any scripted request/);
  assert.match(mac, /Stop` blocked once and then completed after the second scripted request/);
  assert.match(mac, /Claude Code 2\.1\.357 in `claude -p` mode/);
  assert.match(mac, /interactive startup did not reach the trust screen/);
  assert.match(mac, /native tool dispatch was not exercised on macOS/);
  assert.match(mac, /fixed scripted responses, not live inference; T3 Code was not run/);
});
