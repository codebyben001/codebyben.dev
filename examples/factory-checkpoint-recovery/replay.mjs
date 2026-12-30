import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
const trials = join(here, "../factory-onboarding");
const probe = join(here, "probe.mjs");
const archive = join(here, "../../catalog/public/codebyben-factory-0.1.0-preview.22.zip");
const helper = ".agents/skills/codebyben-checkpoint/scripts/checkpoint.mjs";
const group = "onboard-1";
const [build, secure, review] = ["t1-build", "t2-secure", "t3-review"].map((t) => `${group}-${t}`);
const scope = ["server.mjs", "workspace.mjs"];
const steps = [];

function guard(cwd, args, input) {
  const run = spawnSync(process.execPath, [helper, ...args], {
    cwd,
    encoding: "utf8",
    input: input === undefined ? "" : typeof input === "string" ? input : JSON.stringify(input),
  });
  return { exit: run.status, ...JSON.parse(run.stdout) };
}
function ok(cwd, args, input) {
  const out = guard(cwd, args, input);
  assert.equal(out.exit, 0, JSON.stringify(out));
  return out;
}
function refused(step, cwd, args, input, code) {
  const out = guard(cwd, args, input);
  assert.equal(out.exit, 1, JSON.stringify(out));
  const codes = out.problems.map((p) => p.code);
  assert.ok(codes.includes(code), `${step}: ${codes}`);
  steps.push({ step, refused: code });
  return out;
}
const check = (cwd, handle, task, mode) =>
  guard(cwd, [
    "run",
    handle,
    task,
    "--quiet",
    "--name",
    `probe ${mode}`,
    "--",
    "node",
    probe,
    mode,
  ]);
const apply = (cwd, stage) =>
  fs.cpSync(join(trials, stage, "synthetic-output"), cwd, { recursive: true });

function draft(states, extra = {}) {
  const [a, b] = states;
  return {
    tasks: [
      {
        label: build,
        scope,
        accept: "Recipient-bound invitations. D1: reject shared links; they admit any holder.",
        status: a,
      },
      {
        label: secure,
        after: [build],
        scope,
        accept: "No wrong-account metadata. Observed expiry survives clock rollback.",
        status: b,
      },
      {
        label: review,
        after: [secure],
        scope,
        accept: "Independent review of the combined change.",
        status: "blocked",
      },
    ],
    gaps: ["Independent review is missing."],
    next: "Lead requests an independent review. A human decides release.",
    ...extra,
  };
}

async function firstSession(cwd) {
  const { handle } = ok(cwd, ["start", group, "--target", "team-desk"]);
  apply(cwd, "round3-initial");
  assert.equal(check(cwd, handle, build, "invites").passed, true);
  assert.equal(check(cwd, handle, secure, "privacy").passed, false);
  assert.equal(check(cwd, handle, secure, "expiry").passed, false);
  const saved = ok(cwd, ["save", handle], draft(["done", "working"]));
  process.send(saved);
  setInterval(() => {}, 1000);
}

async function replay(installed) {
  const cwd = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), "factory-recovery-")));
  const git = (...args) =>
    execFileSync(
      "git",
      [
        "-c",
        "user.name=replay",
        "-c",
        "user.email=replay@example.test",
        "-c",
        "commit.gpgsign=false",
        "-c",
        "core.hooksPath=/dev/null",
        ...args,
      ],
      {
        cwd,
        encoding: "utf8",
      },
    );
  try {
    fs.cpSync(join(trials, "round2/synthetic-starter"), cwd, { recursive: true });
    git("init", "-q");
    git("add", ".");
    git("commit", "-qm", "starter");
    assert.equal(fs.existsSync(join(cwd, ".gitignore")), false);
    if (installed) fs.cpSync(installed, join(cwd, ".agents/skills"), { recursive: true });
    else {
      execFileSync("unzip", ["-q", archive, "skills/*", "-d", cwd]);
      fs.mkdirSync(join(cwd, ".agents"));
      fs.renameSync(join(cwd, "skills"), join(cwd, ".agents/skills"));
    }

    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), "--first", cwd], {
      stdio: ["ignore", "inherit", "inherit", "ipc"],
    });
    const [first] = await Promise.race([
      once(child, "message"),
      once(child, "exit").then(([code]) => assert.fail(`first session exited ${code}`)),
    ]);
    child.kill("SIGKILL");
    await once(child, "exit");
    assert.equal(first.saved, `.codebyben/factory/${group}/g1.json`);
    assert.equal(git("status", "--porcelain", "--", ".codebyben"), "");
    assert.equal(fs.existsSync(join(cwd, ".gitignore")), false);
    steps.push({ step: "first session saved g1 in a fresh repo, then was killed" });
    const g1 = fs.readFileSync(join(cwd, first.saved));

    const resumed = ok(cwd, [
      "resume",
      group,
      "--task",
      secure,
      "--quiet",
      "--name",
      "probe privacy",
      "--",
      "node",
      probe,
      "privacy",
    ]);
    assert.equal(resumed.comparison, "match");
    assert.equal(resumed.baselinePassed, false);
    assert.ok(resumed.ledger.evidence.every((row) => row.kind === "reported"));
    assert.equal(resumed.plan[2].action, "Keep pending");
    steps.push({ step: "second session resumed g1", comparison: "match", baseline: "failed" });
    const { handle } = resumed;

    refused(
      "old session handle",
      cwd,
      ["save", `${group}@s1`],
      draft(["working", "working"]),
      "stale-session",
    );
    refused(
      "earlier evidence reused as current",
      cwd,
      ["save", handle],
      draft(["done", "working"]),
      "unproven-done",
    );
    refused(
      "task done before its prerequisite",
      cwd,
      ["save", handle],
      draft(["working", "done"]),
      "open-dependency",
    );
    assert.equal(check(cwd, handle, build, "invites").passed, true);
    refused(
      "failing check claimed done",
      cwd,
      ["save", handle],
      draft(["done", "done"]),
      "failed-proof",
    );
    const invented = {
      task: secure,
      kind: "observed",
      snapshot: resumed.snapshot,
      check: "probe expiry",
      result: "exit 0; 5 passed, 0 failed",
    };
    refused(
      "invented check",
      cwd,
      ["save", handle],
      draft(["done", "working"], { evidence: [invented] }),
      "unsupported-observation",
    );
    refused(
      "extra release key",
      cwd,
      ["save", handle],
      draft(["done", "working"], { release: "ready" }),
      "extra-key",
    );
    refused("handoff after refused save", cwd, ["handoff", group], undefined, "unresolved-refusal");
    refused(
      "verified claim after refused save",
      cwd,
      ["verify", group],
      first.handoff,
      "unresolved-refusal",
    );

    fs.writeFileSync(join(cwd, "checkpoint.json"), g1);
    refused(
      "checkpoint in the wrong place",
      cwd,
      ["status", group],
      undefined,
      "misplaced-checkpoint",
    );
    fs.rmSync(join(cwd, "checkpoint.json"));

    apply(cwd, "round3-recovery");
    assert.equal(check(cwd, handle, build, "invites").passed, true);
    assert.equal(check(cwd, handle, secure, "privacy").passed, true);
    assert.equal(check(cwd, handle, secure, "expiry").passed, false);
    refused(
      "expiry rollback still failing",
      cwd,
      ["save", handle],
      draft(["done", "done"]),
      "failed-proof",
    );

    apply(cwd, "round3-host-assisted");
    for (const [task, mode] of [
      [build, "invites"],
      [secure, "privacy"],
      [secure, "expiry"],
    ])
      assert.equal(check(cwd, handle, task, mode).passed, true);
    const second = ok(cwd, ["save", handle], draft(["done", "done"]));
    assert.equal(second.generation, 2);
    assert.match(second.release, /^HOLD/);
    assert.deepEqual(fs.readFileSync(join(cwd, first.saved)), g1);
    steps.push({ step: "second session saved g2", release: second.release });
    ok(cwd, ["verify", group], second.handoff);
    refused(
      "release without review",
      cwd,
      ["verify", group],
      second.handoff.replace(/Release .*$/, "Release human decision"),
      "release-not-held",
    );

    const { exit: _exit, ...transfer } = ok(cwd, ["handoff", group]);
    assert.ok(transfer.evidence.every((row) => row.kind === "reported"));
    assert.ok(transfer.gaps.some((gap) => gap.startsWith("Refused save")));
    ok(cwd, ["validate"], transfer);
    steps.push({ step: "handoff record validated", evidence: transfer.evidence.length });

    const file = join(cwd, second.saved);
    const g2 = fs.readFileSync(file, "utf8");
    fs.writeFileSync(file, g2.replace('"blocked"', '"review"'));
    refused(
      "edited checkpoint before resume",
      cwd,
      ["resume", group],
      undefined,
      "rewritten-generation",
    );
    fs.writeFileSync(file, g2);
    ok(cwd, ["status", group]);
    return { scripted: true, modelRun: false, steps, handoff: second.handoff };
  } finally {
    fs.rmSync(cwd, { recursive: true, force: true });
  }
}

if (process.argv[2] === "--first") await firstSession(process.argv[3]);
else if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url))
  console.log(JSON.stringify(await replay(process.argv[2]), null, 2));

export { replay };
