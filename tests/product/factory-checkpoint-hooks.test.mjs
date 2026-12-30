import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("../../", import.meta.url));
const hooks = join(repo, "product/factory/hooks");
const config = (name) => JSON.parse(fs.readFileSync(join(hooks, `${name}.json`), "utf8")).hooks;

function project(t, host = "claude") {
  const root = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), "hooks ")));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" });
  git("init", "-q");
  fs.writeFileSync(join(root, "app.txt"), "one");
  fs.mkdirSync(join(root, ".codebyben"));
  fs.copyFileSync(join(hooks, "guard.mjs"), join(root, ".codebyben/guard.mjs"));
  const table = config(host);
  let id = "s1";

  const fire = (event, fields = {}) => {
    const group = table[event]?.find(
      (g) => !g.matcher || new RegExp(`^(?:${g.matcher})$`).test(fields.tool_name),
    );
    if (!group) return {};
    const input = JSON.stringify({ session_id: id, cwd: root, hook_event_name: event, ...fields });
    const run = spawnSync("sh", ["-c", group.hooks[0].command], {
      cwd: root,
      input,
      encoding: "utf8",
      env: { ...process.env, CLAUDE_PROJECT_DIR: root },
    });
    if (run.status !== 0) return { exit: run.status, stderr: run.stderr };
    return run.stdout ? JSON.parse(run.stdout) : {};
  };
  const p = {
    root,
    git,
    fire,
    start: (next = id, source = "startup") => {
      id = next;
      return fire("SessionStart", { source });
    },
    prompt: (prompt = "continue") => fire("UserPromptSubmit", { prompt }),
    ran: (command) =>
      fire("PostToolUse", { tool_name: "Bash", tool_input: { command }, tool_response: "" }),
    stop: (active = false) => fire("Stop", { stop_hook_active: active }),
    tool: (tool_name, tool_input = {}) =>
      fire("PreToolUse", { tool_name, tool_input }).hookSpecificOutput?.permissionDecisionReason,
    handoff: () => p.tool(host === "claude" ? "Agent" : "collaborationspawn_agent"),
    file: (g) => join(root, `.codebyben/factory/demo-1/g${g}.json`),
    save: (g, change = () => {}) => {
      const record = ledger(g);
      change(record);
      fs.mkdirSync(join(root, ".codebyben/factory/demo-1"), { recursive: true });
      fs.writeFileSync(p.file(g), JSON.stringify(record));
    },
  };
  p.start();
  return p;
}

function ledger(generation) {
  return {
    version: 1,
    group: "demo-1",
    generation,
    target: "demo",
    snapshot: "unknown",
    tasks: [
      {
        label: "demo-1-t1-build",
        after: [],
        owner: "lead",
        scope: ["app.txt"],
        accept: "The app works.",
        status: "done",
        attempts: [],
      },
    ],
    evidence: [
      {
        task: "demo-1-t1-build",
        kind: "observed",
        snapshot: "unknown",
        check: "npm test",
        result: "3 passed",
      },
    ],
    gaps: [],
    next: "A human decides release.",
  };
}

function ready(t, host) {
  const p = project(t, host);
  assert.deepEqual(p.prompt(), {});
  p.ran("npm test");
  return p;
}

for (const host of ["claude", "codex"]) {
  test(`${host}: missing checkpoint holds stop once, then refuses resume and handoff`, (t) => {
    const p = ready(t, host);
    assert.match(p.handoff(), /no checkpoint saved/);
    assert.equal(p.stop().decision, "block");
    assert.match(p.stop(true).systemMessage, /ended without a valid checkpoint/);
    p.start("s1", "resume");
    assert.equal(p.prompt().decision, "block");
    p.start("s2");
    assert.match(p.prompt().reason, /checkpoint repair/);
    assert.match(p.prompt("checkpoint repair").hookSpecificOutput.additionalContext, /Repair/);
    p.ran("npm test");
    p.save(1);
    assert.equal(p.handoff(), undefined);
    assert.deepEqual(p.stop(), {});
    p.start("s3");
    assert.deepEqual(p.prompt(), {});
  });

  test(`${host}: malformed checkpoint refuses every gate`, (t) => {
    const p = ready(t, host);
    p.save(1);
    fs.writeFileSync(p.file(1), "{");
    assert.match(p.stop().reason, /not valid JSON/);
    assert.match(p.handoff(), /not valid JSON/);
    p.start("s1", "resume");
    assert.match(p.prompt().reason, /not valid JSON/);
  });
}

test("session start prepares private, ignored storage", (t) => {
  const p = project(t);
  assert.equal(p.git("check-ignore", ".codebyben/factory/x").trim(), ".codebyben/factory/x");
  assert.equal(fs.statSync(join(p.root, ".codebyben")).mode & 0o777, 0o700);
  p.git("add", "-f", ".codebyben/guard.mjs");
  assert.match(p.prompt().reason, /Git tracks files/);
});

test("the published ledger example passes once its check has run", (t) => {
  const p = ready(t);
  const guide = fs.readFileSync(
    join(repo, "product/factory/skills/codebyben-checkpoint/references/ledger.md"),
    "utf8",
  );
  const example = guide.split("```json\n")[1].split("```")[0];
  const dir = join(p.root, ".codebyben/factory/orders-1");
  fs.mkdirSync(dir);
  fs.writeFileSync(join(dir, "g1.json"), example);
  assert.match(p.stop().reason, /matches no command/);
  p.fire("PostToolUse", {
    tool_name: "Read",
    tool_input: { file_path: join(p.root, "src/orders.js") },
  });
  assert.deepEqual(p.stop(), {});
});

test("unexecuted and reused evidence is refused", (t) => {
  const p = ready(t);
  p.save(1, (r) => (r.evidence[0].check = "npm run e2e"));
  assert.match(p.stop().reason, /matches no command/);
  p.save(1, (r) => (r.evidence[0].kind = "reported"));
  assert.match(p.stop().reason, /done without observed evidence/);
  p.save(1, (r) => (r.evidence[0].check = "`npm  test`"));
  assert.deepEqual(p.stop(), {});
  p.start("s1", "compact");
  p.save(2);
  assert.deepEqual(p.stop(), {});
  p.start("s1", "resume");
  p.save(3);
  assert.match(p.stop().reason, /g3.json: observed row 1/);
});

test("structural faults are refused", (t) => {
  const p = ready(t);
  const faults = {
    "needs exactly": (r) => (r.release = "yes"),
    "does not match the path": (r) => (r.generation = 4),
    unique: (r) => r.tasks.push({ ...r.tasks[0], label: "demo-1-t1-other" }),
    "earlier tasks": (r) => r.tasks[0].after.push("demo-1-t2-later"),
    "relative project paths": (r) => (r.tasks[0].scope = ["../outside"]),
    "unknown status": (r) => (r.tasks[0].status = "pending"),
    "unknown task": (r) => (r.evidence[0].task = "demo-1-t9-none"),
  };
  for (const [why, change] of Object.entries(faults)) {
    p.save(1, change);
    assert.ok(p.stop().reason.includes(why), why);
  }
  fs.rmSync(p.file(1));
  p.save(2);
  assert.match(p.stop().reason, /g1.json is missing/);
});

test("accepted generations are pinned and stale files need a new one", (t) => {
  const p = ready(t);
  p.save(1);
  p.fire("PostToolUse", { tool_name: "Write", tool_input: { file_path: p.file(1) } });
  assert.match(p.tool("Write", { file_path: p.file(1), content: "{}" }), /is accepted/);
  fs.writeFileSync(join(p.root, "app.txt"), "two");
  assert.match(p.stop().reason, /files changed/);
  assert.match(p.handoff(), /files changed/);
  p.start("s2");
  assert.match(p.prompt().hookSpecificOutput.additionalContext, /Reconcile/);
  const original = fs.readFileSync(p.file(1));
  fs.appendFileSync(p.file(1), " ");
  assert.match(p.prompt().reason, /was changed/);
  fs.rmSync(p.file(1));
  assert.match(p.prompt().reason, /was removed/);
  fs.writeFileSync(p.file(1), original);
  p.ran("npm test");
  p.save(2);
  assert.deepEqual(p.stop(), {});
});

test("checkpoints outside the storage path are refused", (t) => {
  const body = JSON.stringify(ledger(1), null, 2);
  const claude = ready(t);
  const write = (file) =>
    claude.tool("Write", { file_path: join(claude.root, file), content: body });
  assert.match(write("notes/g1.json"), /only as/);
  assert.match(write(".codebyben/g1.json"), /only as/);
  assert.equal(write(".codebyben/factory/demo-1/g1.json"), undefined);
  assert.equal(claude.tool("Write", { file_path: "other.json", content: "{}" }), undefined);

  const codex = ready(t, "codex");
  const patch = (file) =>
    codex.tool("apply_patch", {
      command: `*** Begin Patch\n*** Add File: ${file}\n+${body.replaceAll("\n", "\n+")}\n*** End Patch`,
    });
  assert.match(patch("g1.json"), /only as/);
  assert.equal(patch(".codebyben/factory/demo-1/g1.json"), undefined);

  codex.save(1);
  fs.writeFileSync(join(codex.root, "stray.json"), body);
  assert.match(codex.stop().reason, /outside .*stray.json/);
});

test("linked checkpoints are refused", (t) => {
  const p = ready(t);
  p.save(1);
  fs.renameSync(p.file(1), join(p.root, "real"));
  fs.symlinkSync(join(p.root, "real"), p.file(1));
  assert.match(p.stop().reason, /not a plain file/);
});

test("subagent and background activity does not count or interfere", (t) => {
  const p = project(t);
  p.fire("PostToolUse", {
    agent_id: "a1",
    tool_name: "Bash",
    tool_input: { command: "npm test" },
  });
  p.save(1);
  assert.match(p.stop().reason, /matches no command/);
  assert.deepEqual(p.fire("Stop", { background_tasks: [{ type: "subagent" }] }), {});
  p.fire("PostToolUseFailure", { tool_name: "Bash", tool_input: { command: "npm test" } });
  assert.deepEqual(p.stop(), {});
});

test("guard failures refuse prompts and handoffs", (t) => {
  const p = ready(t, "codex");
  fs.appendFileSync(join(p.root, ".codebyben/guard.jsonl"), "garbage\n");
  assert.equal(p.prompt().decision, "block");
  assert.match(p.handoff(), /could not run/);
  assert.equal(p.stop().decision, "block");
  assert.ok(p.stop(true).systemMessage);
  fs.rmSync(join(p.root, ".codebyben/guard.mjs"));
  assert.equal(p.prompt().exit, 2);
  for (const event of ["UserPromptSubmit", "PreToolUse"]) {
    assert.equal(config("claude")[event][0].hooks[0].onFailure, "block");
  }
});

test("codex matcher covers namespaced handoff tools only", () => {
  const matcher = new RegExp(config("codex").PreToolUse[0].matcher);
  for (const name of ["spawn_agent", "collaborationspawn_agent", "multi_agent_v1send_input"]) {
    assert.ok(matcher.test(name), name);
  }
  for (const name of ["Bash", "collaborationwait_agent", "mcp__x__send_message_now"]) {
    assert.ok(!matcher.test(name), name);
  }
});

test("the command-free variant uses only agent hooks", () => {
  for (const [group] of Object.values(config("claude-agent"))) {
    assert.equal(group.hooks[0].type, "agent");
    assert.ok(group.hooks[0].prompt.includes("$ARGUMENTS"));
  }
});

test("the guard stays out of the packaged kit", () => {
  execFileSync(
    "python3",
    ["scripts/export-factory.py", "--verify-catalog-public", "catalog/public"],
    {
      cwd: repo,
    },
  );
  const names = execFileSync(
    "unzip",
    ["-Z1", "catalog/public/codebyben-factory-0.1.0-preview.21.zip"],
    { cwd: repo, encoding: "utf8" },
  );
  assert.doesNotMatch(names, /hooks/);
});
