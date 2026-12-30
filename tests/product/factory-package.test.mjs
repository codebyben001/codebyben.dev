import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cpSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("../../", import.meta.url));
const source = "product/factory";
const exporter = "scripts/export-factory.py";
const skills = ["codebyben-checkpoint", "codebyben-factory", "codebyben-threads"];
const entry = "skills/codebyben-factory/SKILL.md";
const read = (file) => readFileSync(file, "utf8");

function scratch(t) {
  const root = mkdtempSync(join(tmpdir(), "factory package "));
  t.after(() => rmSync(root, { force: true, recursive: true }));
  return root;
}

function exportZip(out, root = repo) {
  return spawnSync("python3", [join(root, exporter), "--out", out], {
    cwd: dirname(out),
    encoding: "utf8",
  });
}

function run(binary, args) {
  const result = spawnSync(binary, args, { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}

function build(t) {
  const out = scratch(t);
  const result = exportZip(out);
  assert.equal(result.status, 0, result.stderr);
  const names = readdirSync(out);
  assert.equal(names.length, 1);
  assert.match(names[0], /^codebyben-factory-\d+\.\d+\.\d+-preview\.\d+\.zip$/);
  const path = join(out, names[0]);
  const sha = createHash("sha256").update(readFileSync(path)).digest("hex");
  assert.ok(result.stdout.includes(sha));
  return path;
}

test("builds identical ZIPs from unrelated directories, with source bytes and one helper", (t) => {
  const first = build(t);
  const second = build(t);
  assert.deepEqual(readFileSync(first), readFileSync(second));
  run("unzip", ["-t", first]);
  const files = run("unzip", ["-Z1", first]).split("\n");
  const expected = ["LICENSE", "README.md"];
  for (const skill of skills) {
    const dir = `skills/${skill}`;
    expected.push(`${dir}/SKILL.md`);
    for (const file of readdirSync(join(repo, source, dir, "references"))) {
      assert.match(file, /^[a-z-]+\.md$/);
      expected.push(`${dir}/references/${file}`);
    }
    if (skill === "codebyben-checkpoint") expected.push(`${dir}/scripts/checkpoint.mjs`);
  }
  assert.deepEqual(files, expected.sort());
  const extracted = scratch(t);
  run("unzip", ["-q", first, "-d", extracted]);
  for (const file of files) {
    const origin = file === "LICENSE" ? repo : join(repo, source);
    assert.deepEqual(readFileSync(join(extracted, file)), readFileSync(join(origin, file)), file);
  }
});

test("copies all three skills into a fresh project beside the legacy skill", (t) => {
  const extracted = scratch(t);
  run("unzip", ["-q", build(t), "-d", extracted]);
  const installed = join(scratch(t), ".agents", "skills");
  const legacy = join(installed, "codebyben", "SKILL.md");
  mkdirSync(installed, { recursive: true });
  const original = read(join(repo, "skills/codebyben/SKILL.md"));
  cpSync(join(repo, "skills/codebyben"), dirname(legacy), { recursive: true });
  for (const skill of skills) {
    cpSync(join(extracted, "skills", skill), join(installed, skill), {
      recursive: true,
      force: false,
      errorOnExist: true,
    });
  }
  rmSync(extracted, { recursive: true });
  assert.deepEqual(readdirSync(installed).sort(), ["codebyben", ...skills]);
  assert.equal(read(legacy), original);
  for (const name of skills) {
    const dir = join(installed, name);
    const body = read(join(dir, "SKILL.md"));
    const [, header, steps] = body.split(/^---$/m);
    assert.equal(header.split("\n")[1], `name: ${name}`);
    assert.match(header, /^description: .{1,1024}$/m);
    assert.match(steps, /^1\. /m);
    const links = [...steps.matchAll(/\]\((references\/[a-z-]+\.md)\)/g)].map((m) => m[1]);
    assert.equal(steps.includes("](scripts/checkpoint.mjs)"), name === "codebyben-checkpoint");
    assert.deepEqual(
      [...new Set(links)].sort(),
      readdirSync(join(dir, "references"))
        .sort()
        .map((n) => `references/${n}`),
    );
    for (const link of links) assert.match(read(join(dir, link)), /^# /);
  }
  const main = read(join(installed, "codebyben-factory/SKILL.md"));
  for (const branch of ["codebyben-threads", "codebyben-checkpoint"]) {
    assert.ok(main.includes(`\`${branch}\``));
  }
});

const ledgerFile = "skills/codebyben-checkpoint/references/ledger.md";

function parseLedgerExample(guide) {
  return JSON.parse(guide.split("\`\`\`json\n")[1].split("\`\`\`")[0]);
}

function ledgerExample(t) {
  return parseLedgerExample(run("unzip", ["-p", build(t), ledgerFile]));
}

test("the handoff separates solo evidence from an interrupted review without inventing a worker", (t) => {
  const example = ledgerExample(t);
  assert.equal(example.version, 1);
  assert.equal(example.generation, 1);
  assert.equal(example.tasks.length, 2);
  const [solo, review] = example.tasks;
  assert.equal(solo.label, `${example.group}-t1-inspect`);
  assert.deepEqual(solo.after, []);
  assert.equal(solo.status, "done");
  assert.deepEqual(solo.attempts, []);
  assert.equal(review.label, `${example.group}-t2-review`);
  assert.deepEqual(review.after, [solo.label]);
  assert.equal(review.status, "blocked");
  assert.equal(review.attempts.length, 1);
  const [attempt] = review.attempts;
  assert.equal(attempt.status, "unknown");
  assert.equal(attempt.input, example.snapshot);
  for (const key of ["host", "tool", "id", "title", "nativeGroup"]) {
    assert.equal(attempt[key], null, key);
  }
  assert.ok(example.gaps.length > 0 && example.next.length > 0);
  assert.match(example.next, /A human decides release\.$/);
  for (const task of example.tasks) {
    assert.equal(task.owner, "lead");
  }
  assert.ok(example.gaps.some((gap) => /Chat only.*No verified save/.test(gap)));
  assert.equal(example.evidence.length, 2);
  for (const record of example.evidence) {
    assert.equal(record.snapshot, example.snapshot);
  }
  const [direct, outside] = example.evidence;
  assert.equal(direct.task, solo.label);
  assert.equal(direct.kind, "observed");
  assert.equal(direct.check, `Read ${solo.scope[0]}`);
  assert.match(direct.result, /untested/);
  assert.equal(outside.task, review.label);
  assert.equal(outside.kind, "reported");
  assert.notEqual(outside.check, direct.check);
  assert.match(outside.result, /operator/);
});

// Test the published example and deliberately broken copies.
function checkLedger(record) {
  const keys = (value, names) =>
    assert.deepEqual(Object.keys(value).sort(), names.split(" ").sort());
  keys(record, "version group generation target snapshot tasks evidence gaps next");
  assert.equal(record.version, 1);
  assert.ok(Number.isInteger(record.generation) && record.generation > 0);
  const labels = new Set();
  const numbers = new Set();
  for (const task of record.tasks) {
    keys(task, "label after owner scope accept status attempts");
    assert.ok(task.label.startsWith(`${record.group}-`) && !labels.has(task.label));
    const suffix = task.label.slice(record.group.length + 1);
    const number = suffix.match(/^t([1-9]\d*)-.+$/)?.[1];
    assert.ok(number && !numbers.has(number), "expected a unique task number across roles");
    numbers.add(number);
    assert.ok(task.after.every((label) => labels.has(label)));
    labels.add(task.label);
    assert.match(task.status, /^(planned|working|blocked|review|done)$/);
    for (const attempt of task.attempts) {
      keys(attempt, "host tool id title nativeGroup input status");
      assert.match(
        attempt.status,
        /^(reserved|unknown|rejected|denied|active|paused|complete|failed|stopped)$/,
      );
    }
  }
  for (const entry of record.evidence) {
    keys(entry, "task kind snapshot check result");
    assert.ok(labels.has(entry.task));
    assert.match(entry.kind, /^(observed|reported)$/);
  }
}

// Handwritten v1 output against the existing in-memory order handler. This checks
// the claims in a solo handoff, without a model, HTTP server or package export.
test("source handoff policy checks both slices and the combined journey", async () => {
  checkLedger(parseLedgerExample(read(join(repo, source, ledgerFile))));
  const file = "examples/factory-orders/natural-prompt-pair/factory/orders.mjs";
  const { makeOrders } = await import(new URL(`../../${file}`, import.meta.url));
  const snapshot = createHash("sha256")
    .update(readFileSync(join(repo, file)))
    .digest("hex");
  const issued = [];
  const post = makeOrders(async ({ shop }) => {
    issued.push(shop);
    return { receipt: issued.length };
  });
  const order = (shop) => post(shop, "same-key", "T2", 1);
  const first = await order("east");
  const retry = await order("east");
  const other = await order("west");
  const again = await order("east");
  const observed = [
    `East ${first.status}/${retry.status}, receipts ${first.data.receipt}/${retry.data.receipt}`,
    `West ${other.status}, receipt ${other.data.receipt}`,
    `East ${again.status}, receipt ${again.data.receipt}. Issued in order: ${issued.join(", ")}`,
  ];

  const group = "orders-1";
  const labels = ["t1-retry", "t2-isolate", "t3-integrate"].map((id) => `${group}-${id}`);
  const cases = [
    ["Retry East without reissuing", "East 201/200, receipts 1/1"],
    ["Reuse the key in West", "West 201, receipt 2"],
    [
      "Retry East after West for its first receipt",
      "East 200, receipt 1. Issued in order: east, west",
    ],
  ];
  const output = {
    version: 1,
    group,
    generation: 1,
    target: "orders",
    snapshot,
    tasks: cases.map(([accept], i) => ({
      label: labels[i],
      after: i === 2 ? labels.slice(0, 2) : [],
      owner: "lead",
      scope: [file],
      accept,
      status: "done",
      attempts: [],
    })),
    evidence: cases.map(([check, result], i) => ({
      task: labels[i],
      kind: "observed",
      snapshot,
      check,
      result,
    })),
    gaps: ["Chat only. No verified save. Handler only, HTTP untested."],
    next: "Lead hands the local checks to a human for the release decision.",
  };
  function verifySoloResult(record) {
    checkLedger(record);
    assert.equal(record.snapshot, snapshot);
    assert.deepEqual(
      record.tasks.map((task) => task.label),
      labels,
    );
    assert.deepEqual(record.tasks[2].after, labels.slice(0, 2));
    for (const [i, task] of record.tasks.entries()) {
      assert.deepEqual(task.scope, [file]);
      assert.equal(task.accept, cases[i][0]);
      assert.equal(task.owner, "lead");
      assert.equal(task.status, "done");
      assert.deepEqual(task.attempts, []);
      const proof = record.evidence.filter((entry) => entry.task === task.label);
      assert.equal(proof.length, 1);
      assert.equal(proof[0].kind, "observed");
      assert.equal(proof[0].snapshot, snapshot);
      assert.equal(proof[0].check, cases[i][0]);
      assert.equal(proof[0].result, observed[i]);
    }
    assert.match(record.next, /human.*release decision/);
  }
  verifySoloResult(output);
  for (const [problem, change] of Object.entries({
    earlyStop: (r) => {
      r.tasks.splice(1);
      r.evidence.splice(1);
    },
    missingJourney: (r) => r.evidence.pop(),
    stale: (r) => (r.evidence[2].snapshot = "before-west"),
    hearsay: (r) => (r.evidence[1].kind = "reported"),
    wrongEffect: (r) => (r.evidence[2].result = "East 201, receipt 3"),
    inventedWorker: (r) => (r.tasks[0].owner = "worker"),
    release: (r) => (r.next = "Publish now"),
  })) {
    const copy = structuredClone(output);
    change(copy);
    assert.throws(() => verifySoloResult(copy), { code: "ERR_ASSERTION" }, problem);
  }
  const collision = structuredClone(output);
  collision.tasks[2].label = collision.evidence[2].task = `${group}-t1-integrate`;
  assert.throws(() => checkLedger(collision), /unique task number/);
});

test("static ledger checks reject missing and invented fields, invalid states and broken links", (t) => {
  const example = ledgerExample(t);
  checkLedger(example);
  const unavailable = structuredClone(example);
  unavailable.tasks[1].attempts = [];
  unavailable.evidence.pop();
  unavailable.gaps[1] = "Reviewer unavailable.";
  unavailable.next = "A person decides whether to release after review.";
  checkLedger(unavailable);
  const invalid = {
    version: (r) => delete r.version,
    generation: (r) => delete r.generation,
    release: (r) => (r.release = "pending"),
    nestedEvidence: (r) => (r.tasks[0].evidence = []),
    taskStatus: (r) => (r.tasks[1].status = "pending"),
    duplicateLabel: (r) => (r.tasks[1].label = r.tasks[0].label),
    forwardDependency: (r) => r.tasks[0].after.push(r.tasks[1].label),
    attemptStatus: (r) => (r.tasks[1].attempts[0].status = "2 tests passed"),
    attemptField: (r) => delete r.tasks[1].attempts[0].input,
    missingTask: (r) => delete r.evidence[0].task,
    missingKind: (r) => delete r.evidence[0].kind,
    missingSnapshot: (r) => delete r.evidence[0].snapshot,
    badAttribution: (r) => (r.evidence[0].kind = "passed"),
    orphanEvidence: (r) => (r.evidence[0].task = "orders-1-t3-other"),
  };
  for (const [problem, mutate] of Object.entries(invalid)) {
    const copy = structuredClone(example);
    mutate(copy);
    assert.throws(() => checkLedger(copy), { code: "ERR_ASSERTION" }, problem);
  }
});

test("the packaged JSON steps require the installed format and a prose fallback before return", (t) => {
  const body = run("unzip", ["-p", build(t), "skills/codebyben-checkpoint/SKILL.md"]);
  assert.match(body, /producing JSON.*open .*references\/ledger\.md.*selected installation/);
  assert.match(body, /cannot load or verify.*redacted prose handoff/);
  assert.match(body, /human decision in `next` or `gaps`/);
  assert.match(body, /every object.*exact required keys.*statuses.*dependencies.*evidence links/);
  assert.match(body, /validation fails.*prose handoff[\s\S]*return only the validated record/);
  assert.doesNotMatch(body, /`label`, `after`/);
});

test("the packaged status steps authorize before reading and trace before reporting", (t) => {
  const zip = build(t);
  const dir = "skills/codebyben-checkpoint";
  const body = run("unzip", ["-p", zip, `${dir}/SKILL.md`]);
  const guide = run("unzip", ["-p", zip, `${dir}/references/reconcile.md`]);
  assert.match(
    body,
    /validate the record structure.*permissions.*escaping, redirected[\s\S]*use a read tool/,
  );
  assert.match(body, /match or mismatch only against a comparable prior input.*`unknown`.*HEAD/);
  assert.match(body, /`observed`.*`reported`[\s\S]*Status is read-only/);
  assert.match(guide, /same scope.*comparison `unknown`.*proof unverified/);
  assert.match(guide, /unknown, denied or different host.*Hold the slot/);
});

// Exercise the actual Markdown decision rows in a fresh export. The fixtures
// supply observations. No host calls, model execution or runtime in the kit.
function decisionTable(guide, columns) {
  const cells = (line) =>
    line
      .split("|")
      .slice(1, -1)
      .map((cell) => cell.trim());
  const tables = guide.split("\n\n").filter((block) => block.startsWith("| "));
  const table = tables.find((block) => cells(block.split("\n")[0]).join(" / ") === columns);
  assert.ok(table, `missing table: ${columns}`);
  const [header, , ...rows] = table.split("\n").map(cells);
  for (const row of rows) assert.equal(row.length, header.length);
  return (...facts) => {
    assert.equal(facts.length, header.length - 1);
    const matches = rows.filter((row) => facts.every((f, i) => row[i] === f || row[i] === "any"));
    assert.equal(matches.length, 1, `expected one action for ${facts.join(", ")}`);
    return matches[0].at(-1);
  };
}

test("recovery routes an interrupted edit by its effects, decision and current proof", (t) => {
  const zip = build(t);
  const dir = "skills/codebyben-checkpoint";
  const guide = run("unzip", ["-p", zip, `${dir}/references/reconcile.md`]);
  const next = decisionTable(guide, "Mode / Basis / Work / Proof / Next action");
  const initial = JSON.parse(
    read(join(repo, "examples/factory-onboarding/round3-initial/result.json")),
  );
  assert.ok(initial.leadPostReviewCorrectionEdits > 0);
  assert.equal(initial.leadFinalTestsObserved, false);
  // The earlier green suite predates the writes. Inspect a lost write response
  // before deciding whether to finish a partial change or test a landed one.
  assert.equal(next("continue", "current", "unknown", "missing"), "Inspect effects");
  assert.equal(next("continue", "current", "partial", "missing"), "Finish missing work");
  assert.equal(next("continue", "current", "present", "missing"), "Run missing checks");
  assert.equal(next("continue", "current", "present", "failed"), "Repair and retest");
  assert.equal(next("continue", "current", "present", "passed"), "Reuse result");
  // A changed requirement can invalidate a choice even with identical files.
  assert.equal(next("continue", "changed", "present", "passed"), "Reopen decision");
  assert.equal(next("continue", "unknown", "present", "passed"), "Check premise");
  for (const basis of ["current", "changed", "unknown"]) {
    for (const work of ["unknown", "partial", "present"]) {
      for (const proof of ["missing", "failed", "passed"]) {
        assert.equal(next("report", basis, work, proof), "Report only");
        assert.equal(next("held", basis, work, proof), "Keep pending");
        const expected = {
          changed: "Reopen decision",
          unknown: "Check premise",
          current: {
            unknown: "Inspect effects",
            partial: "Finish missing work",
            present: {
              missing: "Run missing checks",
              failed: "Repair and retest",
              passed: "Reuse result",
            }[proof],
          }[work],
        }[basis];
        assert.equal(next("continue", basis, work, proof), expected);
      }
    }
  }
  assert.match(run("unzip", ["-p", zip, entry]), /codebyben-checkpoint.*Next action/);
  assert.match(run("unzip", ["-p", zip, `${dir}/SKILL.md`]), /reconcile\.md[\s\S]*Next action/);
  assert.match(guide, /revisit condition.*unchanged.*Decision gate/);
  assert.match(run("unzip", ["-p", zip, ledgerFile]), /revisit condition.*affected tasks/);
});

test("same-worker recovery stops repeated rejections and never treats silence as rejection", (t) => {
  const zip = build(t);
  const dir = "skills/codebyben-threads";
  const guide = run("unzip", ["-p", zip, `${dir}/references/dispatch.md`]);
  const next = decisionTable(guide, "Prior follow-up / Route / Correction / Next action");
  const recovery = JSON.parse(
    read(join(repo, "examples/factory-onboarding/round3-recovery/result.json")),
  );
  assert.equal(recovery.sameReviewerFollowupSuccesses, 0);
  assert.equal(recovery.sameReviewerFollowupAttempts, 6);
  // Replay six opportunities with no fresh evidence, starting with a
  // previously verified route. The model's historical attempts stay intact.
  let prior = "none";
  let calls = 0;
  for (let i = 0; i < recovery.sameReviewerFollowupAttempts; i++) {
    const action = next(prior, "verified", "unchanged");
    if (action === "Send once") {
      calls++;
      prior = "rejected";
    } else assert.equal(action, "Leave pending");
  }
  assert.equal(calls, 1);
  assert.equal(next("none", "missing", "unchanged"), "Leave pending");
  assert.equal(next("rejected", "missing", "fresh"), "Leave pending");
  assert.equal(next("rejected", "verified", "fresh"), "Correct once");
  assert.equal(next("rejected", "verified", "used"), "Leave pending");
  for (const route of ["missing", "verified"]) {
    assert.equal(next("unknown", route, "fresh"), "Reconcile only");
    assert.equal(next("denied", route, "fresh"), "Leave pending");
    assert.equal(next("accepted", route, "unchanged"), "Collect");
  }
  // Exhaust every observation state; an accepted or ambiguous operation must
  // never turn into a second send merely because a different route appears.
  for (const route of ["missing", "verified"]) {
    for (const correction of ["fresh", "used", "unchanged"]) {
      const verified = route === "verified";
      for (const [prior, action] of [
        ["none", verified ? "Send once" : "Leave pending"],
        ["rejected", verified && correction === "fresh" ? "Correct once" : "Leave pending"],
        ["denied", "Leave pending"],
        ["unknown", "Reconcile only"],
        ["accepted", "Collect"],
      ]) {
        assert.equal(next(prior, route, correction), action);
      }
    }
  }
  const threads = run("unzip", ["-p", zip, `${dir}/SKILL.md`]);
  assert.match(threads, /Same-worker follow-up.*return[\s\S]*\*\*Launch/);
  assert.match(guide, /before dispatch.*changed arguments.*across restarts/);
});

test("continuation reuses reconciled state, preserves the active owner and holds stale review proof", (t) => {
  const zip = build(t);
  const dir = "skills/codebyben-checkpoint";
  const guide = run("unzip", ["-p", zip, `${dir}/references/reconcile.md`]);
  const body = run("unzip", ["-p", zip, `${dir}/SKILL.md`]);
  const factory = run("unzip", ["-p", zip, entry]);
  const owners = decisionTable(guide, "Observation / Decision");
  const next = decisionTable(guide, "Mode / Basis / Work / Proof / Next action");
  assert.match(owners("Active match"), /Attach or wait.*same owner/);
  assert.match(owners("Paused match"), /Resume only that verified ID/);
  assert.match(
    owners("Complete match, stale or incomplete proof"),
    /Retain the attempt.*proof missing.*same-worker follow-up/,
  );
  assert.equal(next("held", "current", "partial", "missing"), "Keep pending");
  assert.match(guide, /active or paused worker.*lead edits held.*ownership/);
  assert.match(body, /record the selected action in step 7.*resume `codebyben-factory` once/);
  assert.match(factory, /unless already reconciled for this continuation.*Status is read-only/);
  assert.match(factory, /Next action.*first ready task.*reuse reconciled state/i);
});

test("follow-up history survives a repeated request without reopening its correction allowance", (t) => {
  const zip = build(t);
  const guide = run("unzip", ["-p", zip, "skills/codebyben-threads/references/dispatch.md"]);
  const next = decisionTable(guide, "Prior follow-up / Route / Correction / Next action");
  assert.match(guide, /same scope and input.*prior state.*new turn or restart.*not reset/);
  assert.match(guide, /new host evidence.*one correction.*same request/i);
  assert.equal(next("rejected", "verified", "used"), "Leave pending");
  assert.equal(next("accepted", "missing", "used"), "Collect");
  assert.equal(next("unknown", "verified", "fresh"), "Reconcile only");
  assert.match(guide, /scope.*reservation checks.*no new worker identity/);
});

test("the packaged dispatch steps stop on a missing guide and cancel before any resume", (t) => {
  const zip = build(t);
  const dir = "skills/codebyben-threads";
  const body = run("unzip", ["-p", zip, `${dir}/SKILL.md`]);
  const guide = run("unzip", ["-p", zip, `${dir}/references/dispatch.md`]);
  assert.match(
    body,
    /Before any worker or group change.*dispatch\.md.*stop before the change.*pending/,
  );
  assert.match(body, /cancellation.*direct stop.*return[\s\S]*\*\*Launch/);
  assert.match(
    guide,
    /authorized matching worker directly.*paused.*Never resume to cancel.*Verify.*return[\s\S]*## Reserve/,
  );
});

test("Threads and the ledger require matching terminal success before recording complete", (t) => {
  const zip = build(t);
  const threads = run("unzip", ["-p", zip, "skills/codebyben-threads/SKILL.md"]);
  const ledger = run("unzip", ["-p", zip, "skills/codebyben-checkpoint/references/ledger.md"]);
  const collect = threads.match(/^6\. \*\*Collect\.\*\* .+$/m)?.[0];
  const status = ledger.match(/^- Each attempt's `status` .+$/m)?.[0];
  assert.match(collect, /wait for findings.*terminal state within budget/);
  assert.match(collect, /findings separately from worker status/);
  assert.match(status, /findings in `evidence`/);
  for (const rule of [collect, status]) {
    assert.match(
      rule,
      /`complete` only when the host confirms terminal success for the matching worker/,
    );
    assert.match(rule, /message or wait notification alone is insufficient/);
    assert.match(rule, /last observed state or `unknown`.*hold the slot until ownership is clear/);
  }
});

test("the inline handoff keeps the assignment, attempt, proof and human decision together", (t) => {
  const body = run("unzip", ["-p", build(t), entry]);
  const template = body.match(/```text\n([\s\S]+?)\n```/)?.[1];
  assert.ok(template);
  const fields = template.split("\n").map((row) =>
    row.split(" | ").map((cell) => {
      const field = cell.match(/^([A-Z][a-z]+) <([^<>]+)>$/);
      assert.ok(field, cell);
      return field[1];
    }),
  );
  assert.deepEqual(fields, [
    ["Group", "Target", "Snapshot", "State"],
    ["Task", "Owner", "Attempts", "Status"],
    ["Checks", "Review"],
    ["Next", "Release"],
  ]);
  assert.match(template, /Snapshot <[^>]*unknown>/);
  assert.match(template, /State <chat only, verified generation or unsaved>/);
  assert.match(body, /failed write.*`unsaved`.*last verified generation separately/);
  assert.match(template, /Release <HOLD — specific gap; human decides, or human decision>/);
});

test("the documented group pattern accepts counters and excludes paths and ambiguous aliases", (t) => {
  const guide = run("unzip", ["-p", build(t), "skills/codebyben-checkpoint/references/storage.md"]);
  const pattern = new RegExp(guide.match(/\`(\^[^\`]+\$)\`/)[1]);
  for (const name of ["orders-1", "task9-21", "a".repeat(24) + "-999999"]) {
    assert.match(name, pattern);
  }
  for (const name of [
    "../orders-1",
    "orders-1/../other",
    "x\\orders-1",
    "orders-1.json",
    "orders-01",
    "orders-0",
    "orders-1 ",
    "orders-1\n",
    "ordérs-1",
    "a".repeat(25) + "-1",
    "orders-1000000",
    "Orders-1",
    "orders-1%2Fmore",
    "orders-1\0",
  ]) {
    assert.doesNotMatch(name, pattern);
  }
});

test("the packaged worker example keeps the local label and adapts an underscore-only name", (t) => {
  const zip = build(t);
  const guide = run("unzip", ["-p", zip, "skills/codebyben-threads/references/dispatch.md"]);
  const local = guide.match(/^> ([a-z0-9]+-[1-9]\d*-t[1-9]\d*-[a-z]+)\./m)?.[1];
  assert.ok(local, "expected a brief with a stable task label");
  const threadSkill = run("unzip", ["-p", zip, "skills/codebyben-threads/SKILL.md"]);
  const native = threadSkill.match(/\`([a-z0-9]+_\d+_t\d+_[a-z]+)\`/)?.[1];
  assert.equal(native, local.replaceAll("-", "_"));
  assert.match(native, /^[a-z0-9_]+$/);
  assert.notEqual(native, local);
});

test("refuses an occupied ZIP name and a symlink destination without disturbing either", (t) => {
  const path = build(t);
  const original = readFileSync(path);
  assert.notEqual(exportZip(dirname(path)).status, 0);
  assert.deepEqual(readFileSync(path), original);
  assert.deepEqual(readdirSync(dirname(path)), [basename(path)]);
  const dest = scratch(t);
  const alias = join(scratch(t), "alias");
  symlinkSync(dest, alias, "dir");
  assert.notEqual(exportZip(alias).status, 0);
  assert.deepEqual(readdirSync(dest), []);
  symlinkSync(path, join(dest, basename(path)));
  assert.notEqual(exportZip(dest).status, 0);
  assert.deepEqual(readdirSync(dest), [basename(path)]);
  assert.deepEqual(readFileSync(path), original);
});

const invalid = {
  "unknown payload": (base) => writeFileSync(join(base, "private.txt"), "not packaged"),
  "missing guide": (base) => rmSync(join(base, "skills/codebyben-threads/references/dispatch.md")),
  "missing helper": (base) =>
    rmSync(join(base, "skills/codebyben-checkpoint/scripts/checkpoint.mjs")),
  "missing ledger format": (base) =>
    rmSync(join(base, "skills/codebyben-checkpoint/references/ledger.md")),
  "linked directory": (base) => {
    const dir = join(base, "skills/codebyben-factory/references");
    const adjacent = join(base, "..", "replacement");
    cpSync(dir, adjacent, { recursive: true });
    rmSync(dir, { recursive: true });
    symlinkSync(adjacent, dir);
  },
  "linked file": (base) => {
    rmSync(join(base, "README.md"));
    symlinkSync(join(base, entry), join(base, "README.md"));
  },
  "hard link": (base) => linkSync(join(base, entry), join(base, "..", "another")),
  "binary content": (base) => writeFileSync(join(base, "README.md"), Buffer.from([1, 0, 2])),
  "oversized content": (base) => writeFileSync(join(base, "README.md"), "x".repeat(65537)),
  "private path": (base) => writeFileSync(join(base, "README.md"), "/home/example/source"),
  "local file URL": (base) => writeFileSync(join(base, "README.md"), "[case](file:///work/case)"),
  "temporary project path": (base) => writeFileSync(join(base, "README.md"), "/private/tmp/case"),
  "wrong skill name": (base) => {
    const file = join(base, entry);
    writeFileSync(file, read(file).replace("name: codebyben-factory", "name: duplicate"));
  },
  "null description": (base) => {
    const file = join(base, entry);
    writeFileSync(file, read(file).replace(/^description: .*$/m, "description: null"));
  },
  "boolean description": (base) => {
    const file = join(base, entry);
    writeFileSync(file, read(file).replace(/^description: .*$/m, "description: True"));
  },
  "control character in description": (base) => {
    const file = join(base, entry);
    writeFileSync(file, read(file).replace(/^description: .*$/m, "description: A\u0001B"));
  },
  "unexpected permission": (base) => {
    const file = join(base, entry);
    writeFileSync(file, read(file).replace("license: MIT", "license: MIT\nallowed-tools: all"));
  },
  "external dependency": (base) => {
    const file = join(base, entry);
    writeFileSync(file, read(file) + "\nGet another helper from https://example.invalid\n");
  },
  "escaping guide path": (base) => {
    const file = join(base, entry);
    writeFileSync(file, read(file).replace("references/change.md", "../change.md"));
  },
};

for (const [problem, change] of Object.entries(invalid)) {
  test(`rejects ${problem} before exporting any data`, (t) => {
    const root = scratch(t);
    const out = scratch(t);
    cpSync(join(repo, source), join(root, source), { recursive: true });
    cpSync(join(repo, exporter), join(root, exporter));
    cpSync(join(repo, "LICENSE"), join(root, "LICENSE"));
    change(join(root, source));
    const result = exportZip(out, root);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Factory export failed/);
    assert.deepEqual(readdirSync(out), []);
  });
}
