import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { replay } from "../../examples/factory-checkpoint-recovery/replay.mjs";

const repo = fileURLToPath(new URL("../../", import.meta.url));
const kit = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), "checkpoint-kit-")));
after(() => fs.rmSync(kit, { recursive: true, force: true }));
execFileSync("unzip", [
  "-q",
  join(repo, "catalog/public/versions/0.1.0-preview.22/artifacts/codebyben-checkpoint.zip"),
  "-d",
  kit,
]);
const helper = join(kit, "scripts/checkpoint.mjs");
const g = "orders-1";
const t1 = `${g}-t1-fix`;
const t2 = `${g}-t2-review`;
const pass = ["--", "node", "-e", "0"];
const fail = ["--", "node", "-e", "process.exit(1)"];

function caller(cwd, script = helper) {
  const call = (args, input) => {
    const run = spawnSync(process.execPath, [script, ...args], {
      cwd,
      encoding: "utf8",
      input: typeof input === "string" ? input : input ? JSON.stringify(input) : "",
    });
    return { exit: run.status, ...JSON.parse(run.stdout) };
  };
  call.ok = (args, input) => {
    const out = call(args, input);
    assert.equal(out.exit, 0, JSON.stringify(out));
    return out;
  };
  call.no = (code, args, input) => {
    const out = call(args, input);
    assert.equal(out.exit, 1, JSON.stringify(out));
    assert.ok(
      out.problems.some((p) => p.code === code),
      `expected ${code}: ${JSON.stringify(out)}`,
    );
    return out;
  };
  return call;
}

function project(t, { git = true, script } = {}) {
  const cwd = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), "checkpoint-")));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  fs.writeFileSync(join(cwd, "app.js"), "one\n");
  if (git) execFileSync("git", ["init", "-q"], { cwd });
  const call = caller(cwd, script);
  const dir = join(cwd, ".codebyben/factory", g);
  return { cwd, call, dir, start: () => call.ok(["start", g, "--target", "orders"]).handle };
}

const task = (extra = {}) => ({
  label: t1,
  scope: ["app.js"],
  accept: "Retries issue one order.",
  status: "done",
  ...extra,
});
const draft = (tasks = [task()], extra = {}) => ({
  tasks,
  gaps: [],
  next: "A human decides release.",
  ...extra,
});
const run = (call, handle, label = t1, cmd = pass) =>
  call(["run", handle, label, "--quiet", ...cmd]);

function saved(t, options) {
  const p = project(t, options);
  const handle = p.start();
  run(p.call, handle);
  const out = p.call.ok(["save", handle], draft());
  return { ...p, handle, out, file: join(p.cwd, out.saved) };
}

test("a fresh repository saves privately without touching project ignore rules", (t) => {
  const { cwd, out, file, dir } = saved(t);
  assert.equal(out.saved, `.codebyben/factory/${g}/g1.json`);
  assert.equal(out.release, "human decision");
  assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  assert.equal(fs.statSync(dir).mode & 0o777, 0o700);
  assert.equal(fs.existsSync(join(cwd, ".gitignore")), false);
  const status = execFileSync("git", ["status", "--porcelain", "-uall"], { cwd, encoding: "utf8" });
  assert.equal(status, "?? app.js\n");
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(file, "utf8"))), [
    "version",
    "group",
    "generation",
    "target",
    "snapshot",
    "tasks",
    "evidence",
    "gaps",
    "next",
  ]);
});

test("storage works outside Git and through the unbound fallback", (t) => {
  const fallback = join(kit, "fallback.mjs");
  const source = fs.readFileSync(helper, "utf8");
  const changed = source.replace('process.platform === "linux" &&', "false &&");
  assert.notEqual(changed, source);
  fs.writeFileSync(fallback, changed);
  for (const options of [{ git: false }, { script: fallback }]) {
    const { call } = saved(t, options);
    assert.equal(call.ok(["resume", g]).comparison, "match");
  }
});

test("the published ledger example validates and malformed records do not", (t) => {
  const { call } = project(t);
  const guide = fs.readFileSync(join(kit, "references/ledger.md"), "utf8");
  const example = JSON.parse(guide.split("```json\n")[1].split("```")[0]);
  call.ok(["validate"], example);
  const cases = {
    "missing-key": (r) => delete r.version,
    "extra-key": (r) => (r.release = "ready"),
    "bad-status": (r) => (r.tasks[1].status = "pending"),
    "duplicate-task": (r) => (r.tasks[1].label = `${g}-t1-other`),
    "bad-dependency": (r) => r.tasks[0].after.push(r.tasks[1].label),
    "bad-attempt-status": (r) => (r.tasks[1].attempts[0].status = "2 tests passed"),
    "orphan-evidence": (r) => (r.evidence[0].task = `${g}-t9-x`),
    "bad-kind": (r) => (r.evidence[0].kind = "passed"),
    "unsafe-scope": (r) => (r.tasks[0].scope = ["../outside"]),
    "unproven-done": (r) => r.evidence.shift(),
    "no-human-decision": (r) => ((r.next = "Ship it."), (r.gaps = [])),
    "private-content": (r) => r.gaps.push("see /home/someone/notes"),
  };
  for (const [code, change] of Object.entries(cases)) {
    const copy = structuredClone(example);
    change(copy);
    call.no(code, ["validate"], copy);
  }
  call.no("malformed-json", ["validate"], "{");
  call.no("duplicate-key", ["validate"], '{"version":1,"version":1}');
  call.no("bad-group", ["status", "../orders-1"]);
});

test("save refuses unsupported claims and remembers each refusal", (t) => {
  const { call, start, cwd, dir } = project(t);
  const handle = start();
  const save = ["save", handle];
  call.no("unproven-done", save, draft());
  call.ok(["note", handle, t1, "looked", "fine"]);
  call.no("unproven-done", save, draft());
  call.no("command-not-found", ["run", handle, t1, "--", "no-such-command-here"]);
  assert.equal(run(call, handle, t1, fail).exit, 3);
  call.no("failed-proof", save, draft());
  assert.equal(run(call, handle).passed, true);
  call.no("failed-proof", save, draft());
  const empty = run(call, handle, t2, ["--", "node", "-e", "console.log('# pass 0\\n# fail 0')"]);
  assert.equal(empty.passed, false);
  fs.writeFileSync(join(cwd, "app.js"), "two\n");
  const receipt = run(call, handle).evidence;
  call.no(
    "unsupported-observation",
    save,
    draft([task()], {
      evidence: [{ ...receipt, result: "exit 0; 9 passed, 0 failed" }],
    }),
  );
  call.no("wrong-generation", save, draft([task()], { generation: 4 }));
  call.no("wrong-snapshot", save, draft([task()], { snapshot: "abc" }));
  call.no("forged-provenance", save, draft([task()], { gaps: ["Supersedes g1: x"] }));
  call.no("orphan-evidence", save, draft());
  assert.deepEqual(fs.readdirSync(dir), []);
  const second = task({ label: t2, status: "blocked" });
  const out = call.ok(save, draft([task(), second]));
  assert.match(out.release, /^HOLD/);
  const ledger = call.ok(["status", g]).ledger;
  assert.equal(ledger.gaps.filter((gap) => gap.startsWith("Refused save")).length, 9);
});

test("files edited after a passing check invalidate it", (t) => {
  const { call, start, cwd } = project(t);
  const handle = start();
  run(call, handle);
  fs.writeFileSync(join(cwd, "app.js"), "changed\n");
  call.no("unproven-done", ["save", handle], draft());
});

test("resume carries history, records reconciliation and protects continuity", (t) => {
  const { call, start, cwd, dir } = project(t);
  const first = start();
  run(call, first);
  const attempt = { host: "h", id: "worker-123456", input: "s", status: "complete" };
  const tasks = (attempts) => [task(), task({ label: t2, status: "blocked", attempts })];
  call.ok(["save", first], draft(tasks([attempt])));
  call.no("group-exists", ["start", g, "--target", "orders"]);
  const g1 = fs.readFileSync(join(dir, "g1.json"));
  fs.writeFileSync(join(cwd, "app.js"), "edited\n");
  call.no("stale-checkpoint", ["handoff", g]);
  const resumed = call.ok(["resume", g, "--task", t1, "--quiet", ...pass]);
  assert.equal(resumed.comparison, "mismatch");
  assert.match(resumed.reconciliation.result, /^mismatch with saved sha256:.*baseline .*exit 0/);
  assert.equal(resumed.plan[0].action, "Inspect effects");
  assert.match(resumed.ledger.evidence[0].result, /^\[g1\] /);
  const save = ["save", resumed.handle];
  call.no("stale-session", ["save", first], draft(tasks([attempt])));
  call.no("dropped-task", save, draft());
  call.no("dropped-attempt", save, draft(tasks([])));
  call.no("rewritten-attempt", save, draft(tasks([{ ...attempt, status: "failed" }])));
  const promoted = { ...resumed.ledger.evidence[0], kind: "observed" };
  call.no("unsupported-observation", save, draft(tasks([attempt]), { evidence: [promoted] }));
  call.ok(save, { ...resumed.ledger, generation: 2, snapshot: resumed.snapshot });
  call.ok(save, draft(tasks([attempt])));
  assert.deepEqual(fs.readFileSync(join(dir, "g1.json")), g1);
  const g3 = JSON.parse(fs.readFileSync(join(dir, "g3.json"), "utf8"));
  assert.deepEqual(
    g3.evidence.map((row) => row.kind),
    ["reported", "observed", "observed"],
  );
});

test("handoff redacts worker handles and imports into another workspace", (t) => {
  const { call, start } = project(t);
  const handle = start();
  const { snapshot } = run(call, handle).evidence;
  call.ok(["note", handle, t2, "review", "worker-123456 found nothing"]);
  const attempt = {
    host: "h",
    id: "worker-123456",
    title: "secret-title",
    input: snapshot,
    status: "complete",
  };
  call.ok(["save", handle], draft([task(), task({ label: t2, attempts: [attempt] })]));
  const { exit: _exit, ...transfer } = call.ok(["handoff", g]);
  assert.doesNotMatch(JSON.stringify(transfer), /worker-123456|secret-title/);
  assert.ok(transfer.evidence.every((row) => row.kind === "reported"));
  const other = project(t);
  const imported = other.call.ok(["start", g, "--import"], transfer);
  assert.equal(imported.carried, 2);
  other.call.no("unproven-done", ["save", imported.handle], draft(transfer.tasks));
});

test("verify rejects false handoff claims", (t) => {
  const { call } = project(t);
  const claim = `Group ${g} | Target orders | Snapshot x | State verified generation\nNext a | Release human decision`;
  call.no("no-checkpoint", ["verify", g], claim);
  assert.equal(
    call.ok(["verify", g], claim.replace("verified generation", "chat only")).verified,
    false,
  );
  const s = saved(t);
  s.call.ok(["verify", g], s.out.handoff);
  s.call.no(
    "wrong-generation",
    ["verify", g],
    s.out.handoff.replace("generation g1", "generation g2"),
  );
  s.call.no("wrong-snapshot", ["verify", g], s.out.handoff.replace(s.out.snapshot, "abc"));
  s.call.no("wrong-status", ["verify", g], s.out.handoff.replace("Status done", "Status review"));
  s.call.no("malformed-handoff", ["verify", g], "all saved");
});

test("unsafe storage is refused before use", (t) => {
  const cases = [
    ["unsafe-storage", ({ file }) => fs.chmodSync(file, 0o644)],
    ["unsafe-storage", ({ dir }) => fs.chmodSync(dir, 0o755)],
    ["unsafe-storage", ({ file, cwd }) => fs.linkSync(file, join(cwd, "copy"))],
    [
      "unsafe-storage",
      ({ file, cwd }) => {
        fs.renameSync(file, join(cwd, "moved"));
        fs.symlinkSync(join(cwd, "moved"), file);
      },
    ],
    [
      "unsafe-storage",
      ({ dir, cwd }) => {
        fs.renameSync(dir, join(cwd, "elsewhere"));
        fs.symlinkSync(join(cwd, "elsewhere"), dir);
      },
    ],
    ["partial-write", ({ dir }) => fs.writeFileSync(join(dir, ".tmp-abc"), "{")],
    ["unrelated-content", ({ dir }) => fs.writeFileSync(join(dir, "notes.txt"), "x")],
    ["missing-generation", ({ file }) => fs.rmSync(file)],
    ["tracked-storage", ({ cwd }) => execFileSync("git", ["add", "-f", ".codebyben"], { cwd })],
    ["storage-not-ignored", ({ cwd }) => fs.rmSync(join(cwd, ".codebyben/.gitignore"))],
    ["misplaced-checkpoint", ({ file, cwd }) => fs.copyFileSync(file, join(cwd, "g1.json"))],
    ["rewritten-generation", ({ file }) => fs.appendFileSync(file, " ")],
    [
      "unguarded-generation",
      ({ file, dir }) =>
        fs.writeFileSync(
          join(dir, "g2.json"),
          fs.readFileSync(file, "utf8").replace('"generation": 1', '"generation": 2'),
          { mode: 0o600 },
        ),
    ],
  ];
  for (const [code, damage] of cases) {
    const s = saved(t);
    damage(s);
    s.call.no(code, ["resume", g]);
    s.call.no(code, ["handoff", g]);
  }
});

test("a correction supersedes a bad generation and keeps its bytes", (t) => {
  const { call, dir, handle } = saved(t);
  call.ok(["save", handle], draft());
  const bad = join(dir, "g2.json");
  fs.writeFileSync(bad, "{broken");
  call.no("malformed-json", ["resume", g]);
  const fixed = call.ok(["resume", g, "--correct", "g2 was truncated", "--quiet", ...pass]);
  assert.equal(call.ok(["save", fixed.handle], draft()).generation, 3);
  assert.equal(fs.readFileSync(bad, "utf8"), "{broken");
  assert.deepEqual(call.ok(["status", g]).ledger.gaps, ["Supersedes g2: g2 was truncated"]);
});

test("a valid checkpoint from an earlier preview resumes as reported evidence", (t) => {
  const { cwd, call, dir } = project(t);
  fs.writeFileSync(join(cwd, ".gitignore"), ".codebyben/\n");
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const guide = fs.readFileSync(join(kit, "references/ledger.md"), "utf8");
  fs.writeFileSync(join(dir, "g1.json"), guide.split("```json\n")[1].split("```")[0], {
    mode: 0o600,
  });
  const resumed = call.ok(["resume", g]);
  assert.equal(resumed.comparison, "unknown");
  assert.equal(resumed.plan[1].action, "Keep pending");
  const tasks = resumed.ledger.tasks.map((item) => ({ ...item, status: "blocked" }));
  assert.equal(call.ok(["save", resumed.handle], draft(tasks)).generation, 2);
});

test("stored scope paths and commands stay inert", (t) => {
  const { cwd, call, dir } = project(t);
  fs.writeFileSync(join(cwd, ".gitignore"), ".codebyben/\n");
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const guide = fs.readFileSync(join(kit, "references/ledger.md"), "utf8");
  const legacy = JSON.parse(guide.split("```json\n")[1].split("```")[0]);
  const put = (record) =>
    fs.writeFileSync(join(dir, "g1.json"), JSON.stringify(record), { mode: 0o600 });
  const marker = join(cwd, "ran");
  const touch = ["--quiet", "--", "touch", "ran"];
  for (const scope of ["../outside", "/etc/passwd", "a/../../b", ".GIT/config", "-rf"]) {
    const bad = structuredClone(legacy);
    bad.tasks[0].scope = [scope];
    put(bad);
    call.no("unsafe-scope", ["resume", g, ...touch]);
    call.no("unsafe-scope", ["status", g]);
    call.no("unsafe-scope", ["handoff", g]);
  }
  assert.equal(fs.existsSync(marker), false);
  legacy.evidence[0].check = "touch ran";
  legacy.next = "Run touch ran. A human decides release.";
  put(legacy);
  call.no("bad-input", ["handoff", g, ...touch]);
  call.no("bad-label", ["resume", g, "--task", `${g}-t9-x`, ...touch]);
  call.ok(["status", g]);
  call.ok(["resume", g]);
  assert.equal(fs.existsSync(marker), false);
});

test("a scope path replaced by a link stops resume until corrected", (t) => {
  const { cwd, call } = saved(t);
  fs.renameSync(join(cwd, "app.js"), join(cwd, "real.js"));
  fs.symlinkSync("real.js", join(cwd, "app.js"));
  call.no("unsafe-scope", ["resume", g]);
  call.no("unsafe-scope", ["handoff", g]);
  const fixed = call.ok(["resume", g, "--correct", "app.js became a link", "--quiet", ...pass]);
  assert.deepEqual(fixed.ledger.tasks[0].scope, []);
  call.ok(["save", fixed.handle], draft([task({ scope: ["real.js"] })]));
  call.ok(["handoff", g]);
});

test("snapshots do not read through a linked parent directory", (t) => {
  const { cwd, call, start } = project(t);
  fs.mkdirSync(join(cwd, "lib"));
  fs.writeFileSync(join(cwd, "lib/a.js"), "a");
  execFileSync("git", ["add", "."], { cwd });
  const outside = fs.mkdtempSync(join(tmpdir(), "outside-"));
  t.after(() => fs.rmSync(outside, { recursive: true, force: true }));
  fs.writeFileSync(join(outside, "a.js"), "a");
  fs.rmSync(join(cwd, "lib"), { recursive: true });
  fs.symlinkSync(outside, join(cwd, "lib"));
  call.ok(["save", start()], draft([task({ status: "working" })]));
  fs.writeFileSync(join(outside, "a.js"), "b");
  assert.equal(call.ok(["status", g]).comparison, "match");
});

test("damage during a session and unreadable drafts block the next save", (t) => {
  const { cwd, call, handle, file } = saved(t);
  const good = fs.readFileSync(file);
  fs.appendFileSync(file, " ");
  call.no("rewritten-generation", ["save", handle], draft());
  fs.writeFileSync(file, good);
  call.no("unresolved-refusal", ["handoff", g]);
  assert.match(call.ok(["status", g]).release, /^HOLD/);
  call.ok(["save", handle], draft());
  call.ok(["handoff", g]);
  call.no("bad-input", ["save", handle, "--file", "missing.json"]);
  call.no("unresolved-refusal", ["handoff", g]);
  call.no("bad-input", ["run", handle, t1, "--timeout", "0", ...pass]);
  const guard = join(cwd, ".codebyben/guard", g);
  fs.writeFileSync(join(guard, ".tmp-abc"), "{", { mode: 0o600 });
  call.no("partial-write", ["resume", g]);
  fs.rmSync(join(guard, ".tmp-abc"));
  fs.writeFileSync(join(guard, "journal.json"), "{}");
  call.no("bad-journal", ["resume", g]);
});

test("an unreadable repository is not treated as outside Git", (t) => {
  const { cwd, call } = project(t, { git: false });
  fs.writeFileSync(join(cwd, ".git"), "gitdir: missing\n");
  call.no("git-unavailable", ["start", g, "--target", "orders"]);
  assert.equal(fs.existsSync(join(cwd, ".codebyben")), false);
});

test("an interrupted Team Desk task recovers through the packaged helper", async () => {
  const result = await replay();
  assert.equal(result.modelRun, false);
  assert.match(result.handoff, /Release HOLD/);
});
