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
  execFileSync("git", ["init", "-q"], { cwd: root });
  const dir = join(root, ".codebyben/factory/orders-1");
  fs.mkdirSync(join(root, ".codebyben/factory"), { recursive: true });
  const table = config(host);
  const run = (event, input = {}, env = {}) => {
    const { status, stdout, stderr } = spawnSync(
      "/bin/sh",
      ["-c", table[event][0].hooks[0].command],
      {
        cwd: root,
        input: JSON.stringify({ hook_event_name: event, ...input }),
        encoding: "utf8",
        env: { ...process.env, CLAUDE_PROJECT_DIR: root, ...env },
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
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(
        join(dir, `g${g}.json`),
        typeof content === "string" ? content : JSON.stringify(content),
      );
    },
    gates: () => [
      run("UserPromptSubmit", { prompt: "Resume orders-1" }).refused,
      run("PreToolUse").refused,
      run("Stop", { stop_hook_active: false }).refused,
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

for (const host of ["claude", "codex"]) {
  test(`${host}: before the first save only stop reminds once`, (t) => {
    const p = project(t, host);
    assert.deepEqual(p.gates(), reminded);
    assert.match(p.run("Stop").reason, /grants no permission to save.*keep any handoff in chat/);
    assert.equal(p.run("Stop", { stop_hook_active: true }).refused, false);
    fs.mkdirSync(p.dir);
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
    fs.mkdirSync(join(p.dir, "../other-1"));
    assert.deepEqual(p.gates(), allowed);
    fs.writeFileSync(join(p.dir, "../other-1/g1.json"), "{");
    assert.deepEqual(p.gates(), refused);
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
    run: () => spawnSync("/bin/sh", ["-c", setup], { cwd: root, env, encoding: "utf8" }),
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
