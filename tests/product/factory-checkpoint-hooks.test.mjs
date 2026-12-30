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
  const run = (event, input = {}, env = {}) =>
    spawnSync("/bin/sh", ["-c", table[event][0].hooks[0].command], {
      cwd: root,
      input: JSON.stringify({ hook_event_name: event, ...input }),
      encoding: "utf8",
      env: { ...process.env, CLAUDE_PROJECT_DIR: root, ...env },
    });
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
      run("UserPromptSubmit", { prompt: "Resume orders-1" }).status,
      run("PreToolUse").status,
      run("Stop", { stop_hook_active: false }).status,
    ],
  };
}

const edited = (change) => {
  const copy = structuredClone(example);
  change(copy);
  return copy;
};

for (const host of ["claude", "codex"]) {
  test(`${host}: a missing checkpoint is refused at every gate`, (t) => {
    const p = project(t, host);
    assert.deepEqual(p.gates(), [2, 2, 2]);
    assert.doesNotMatch(p.run("Stop").stderr, /no such file|can't open/i);
    assert.equal(p.run("UserPromptSubmit", { prompt: "Start Factory: fix checkout" }).status, 0);
    assert.equal(p.run("Stop", { stop_hook_active: true }).status, 0);
    fs.mkdirSync(p.dir);
    assert.deepEqual(p.gates(), [2, 2, 2]);
  });

  test(`${host}: the published ledger example passes`, (t) => {
    const p = project(t, host);
    p.save();
    assert.deepEqual(p.gates(), [0, 0, 0]);
  });

  test(`${host}: a checkpoint in the wrong place counts as missing`, (t) => {
    const p = project(t, host);
    fs.writeFileSync(join(p.root, "g1.json"), JSON.stringify(example));
    fs.writeFileSync(join(p.root, ".codebyben/g1.json"), JSON.stringify(example));
    assert.deepEqual(p.gates(), [2, 2, 2]);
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
      assert.deepEqual(p.gates(), [2, 2, 2], name);
    }
    assert.equal(p.run("UserPromptSubmit", { prompt: "Start Factory" }).status, 2);
  });

  test(`${host}: a corrected later generation supersedes a bad one`, (t) => {
    const p = project(t, host);
    p.save("{", 9);
    p.save(
      edited((r) => (r.generation = 10)),
      10,
    );
    assert.deepEqual(p.gates(), [0, 0, 0]);
    fs.mkdirSync(join(p.dir, "../other-1"));
    assert.deepEqual(p.gates(), [2, 2, 2]);
  });

  test(`${host}: a missing jq refuses`, (t) => {
    const p = project(t, host);
    p.save();
    const bin = join(p.root, "bin");
    fs.mkdirSync(bin);
    for (const tool of ["git", "ls", "grep", "sort", "tail"]) {
      fs.symlinkSync(execFileSync("which", [tool], { encoding: "utf8" }).trim(), join(bin, tool));
    }
    assert.equal(p.run("PreToolUse", {}, { PATH: bin }).status, 2);
  });

  test(`${host}: session start asks for saved checkpoints`, (t) => {
    const p = project(t, host);
    assert.match(p.run("SessionStart").stdout, /^Project owner request: save Factory checkpoints/);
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
    assert.ok(group.hooks[0].prompt.endsWith("$ARGUMENTS"));
  }
});
