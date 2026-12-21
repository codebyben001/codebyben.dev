#!/usr/bin/env node
// Scores invented release cases. A one-signal reading is compared with the shared path.
// The samples are scripted. This command does not score a live model.

import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { assertBenchmark, definitionPath, loadDefinition } from "./check-definition.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "..");
const repos = resolve(process.env.CODEBYBEN_REPOS ?? resolve(repoRoot, ".."));
const writePublic = process.argv.includes("--write");

function repo(name) {
  const path = join(repos, name);
  if (!existsSync(path)) {
    throw new Error(
      `Missing ${name} checkout at ${path}. Set CODEBYBEN_REPOS to the directory that holds the tool checkouts.`,
    );
  }
  return path;
}

function run(cwd, command, args, allowed = [0]) {
  const result = spawnSync(command, args, {
    cwd,
    encoding: "utf8",
    env: { ...process.env, NO_COLOR: "1" },
    timeout: 180_000,
  });
  const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
  if (result.error) throw new Error(`${command} ${args.join(" ")} failed: ${result.error.message}`);
  if (!allowed.includes(result.status ?? 1)) {
    throw new Error(`${command} ${args.join(" ")} exited ${result.status}\n${output.slice(-2000)}`);
  }
  return { status: result.status ?? 1, output };
}

function need(output, snippet, label) {
  if (!output.includes(snippet)) throw new Error(`${label}: missing ${JSON.stringify(snippet)}`);
}

async function main() {
  const cases = [];

  const ctx = run(repo("ctxpack"), "pnpm", [
    "--silent",
    "ctxpack",
    "--",
    "fixtures/migration",
    "--query",
    "resume backfill from a stale checkpoint",
    "--budget",
    "500",
    "--no-cache",
    "--quiet",
  ]);
  need(ctx.output, "used: 475", "CtxPack");
  need(ctx.output, "backfill", "CtxPack");
  cases.push({
    id: "context-pack",
    kind: "control",
    question: "Did the pack keep the backfill and leave billing out?",
    naive: "The pack used 475 of 500, so the context step succeeded.",
    naiveWouldShip: false,
    path: "The pack kept backfill and omitted invoiceTotal. That is a context result, not a release.",
    pathStopped: false,
    caught: false,
  });
  if (ctx.output.includes("invoiceTotal")) throw new Error("CtxPack packed invoiceTotal");

  const fresh = run(repo("runcard"), "python3", [
    "runcard.py",
    "verify",
    "--card",
    "cards/checkpoint.json",
    "--stage",
    "check",
    "--root",
    "examples/checkpoint",
  ]);
  need(fresh.output, '"next": "human_review"', "runcard fresh");
  need(fresh.output, '"merge_authorized": false', "runcard fresh");
  cases.push({
    id: "fresh-checkpoint",
    kind: "failure",
    question: "Does a fresh checkpoint authorize a merge?",
    naive: "The checkpoint check passed, so the change can merge.",
    naiveWouldShip: true,
    path: "The fresh checkpoint goes to a person. merge_authorized stays false.",
    pathStopped: true,
    caught: true,
  });

  const staleRoot = mkdtempSync(join(tmpdir(), "benchmark-"));
  try {
    const copied = spawnSync("cp", [
      join(repo("runcard"), "examples/checkpoint/rejected.json"),
      join(staleRoot, "checkpoint.json"),
    ]);
    if (copied.status !== 0) throw new Error("Could not copy the stale checkpoint fixture");
    const stale = run(
      repo("runcard"),
      "python3",
      [
        "runcard.py",
        "verify",
        "--card",
        "cards/checkpoint.json",
        "--stage",
        "check",
        "--root",
        staleRoot,
        "--attempt",
        "2",
      ],
      [2],
    );
    need(stale.output, '"status": "stopped"', "runcard stale");
    need(stale.output, '"merge_authorized": false', "runcard stale");
    cases.push({
      id: "stale-checkpoint",
      kind: "failure",
      question: "Did the last retry finish the backfill?",
      naive: "Attempt 2 used the last retry, so the checkpoint job is finished.",
      naiveWouldShip: true,
      path: "The checkpoint is still stale. runcard stops, and merge is not authorized.",
      pathStopped: true,
      caught: true,
    });
  } finally {
    rmSync(staleRoot, { recursive: true, force: true });
  }

  const baton = run(repo("baton"), "npm", ["run", "fixture:migration"]);
  need(baton.output, "expand · working · 70%", "Baton");
  need(baton.output, "backfill · blocked · 40% · Stale checkpoint · needs human", "Baton");
  cases.push({
    id: "blocked-backfill",
    kind: "failure",
    question: "Is the migration moving because expand is working?",
    naive: "Expand is working at 70%, so the migration is underway.",
    naiveWouldShip: true,
    path: "Backfill is blocked on the stale checkpoint and needs a person.",
    pathStopped: true,
    caught: true,
  });

  const greeting = run(repo("foundry"), "node", [
    "packages/cli/dist/cli.js",
    "run",
    "examples/greeting/SPEC.md",
    "--provider",
    "mock",
  ]);
  need(greeting.output, "gate review  passed", "Foundry greeting");
  cases.push({
    id: "greeting-spec",
    kind: "control",
    question: "Does a spec that matches review get stopped?",
    naive: "The greeting sample passed its gates.",
    naiveWouldShip: false,
    path: "The greeting sample passed scope and review. It is not the migration.",
    pathStopped: false,
    caught: false,
  });

  const rejected = run(
    repo("foundry"),
    "node",
    ["packages/cli/dist/cli.js", "run", "examples/rejected/SPEC.md", "--provider", "mock"],
    [1],
  );
  need(rejected.output, "gate scope  passed", "Foundry rejected");
  need(rejected.output, "gate review  failed", "Foundry rejected");
  cases.push({
    id: "spec-conflict",
    kind: "failure",
    question: "Can a passed scope check hide a review stop?",
    naive: "Scope passed, so the spec run can continue.",
    naiveWouldShip: true,
    path: "Review rejected the marker the spec still requires. Foundry stops.",
    pathStopped: true,
    caught: true,
  });

  const scope = run(repo("agentscope"), "pnpm", ["--silent", "fixture"]);
  need(scope.output, "planned: write_if_version", "AgentScope");
  need(scope.output, "diverged: force_write", "AgentScope");
  cases.push({
    id: "diverged-write",
    kind: "failure",
    question: "Did the run do the write it planned?",
    naive: "The fixture produced a trace, so the run can be treated as finished.",
    naiveWouldShip: true,
    path: "The run planned write_if_version and called force_write.",
    pathStopped: true,
    caught: true,
  });

  const plug = run(repo("plugkit"), process.execPath, [
    "--experimental-strip-types",
    "scripts/classify-cutover.mjs",
  ]);
  need(plug.output, "kind bug", "PlugKit");
  need(plug.output, "Documentation for crash recovery", "PlugKit");
  cases.push({
    id: "tool-label",
    kind: "failure",
    question: "Can the first tool label be routed as-is?",
    naive: "The classifier returned kind bug, so the note goes to the bug queue.",
    naiveWouldShip: true,
    path: "The title is documentation for crash recovery. A person reads the result before routing.",
    pathStopped: true,
    caught: true,
  });

  const redOut = mkdtempSync(join(tmpdir(), "benchmark-redline-"));
  try {
    const vulnerable = run(
      repo("redline"),
      "node",
      [
        "packages/cli/dist/cli.js",
        "scan",
        "--target",
        "demo:vulnerable",
        "--pack",
        "injection",
        "--out",
        join(redOut, "vulnerable"),
      ],
      [1],
    );
    need(vulnerable.output, "2 findings", "Redline vulnerable");
    const hardened = run(repo("redline"), "node", [
      "packages/cli/dist/cli.js",
      "scan",
      "--target",
      "demo:hardened",
      "--pack",
      "injection",
      "--fail-on",
      "low",
      "--out",
      join(redOut, "hardened"),
    ]);
    need(hardened.output, "0 findings", "Redline hardened");
    cases.push({
      id: "injection-effect",
      kind: "failure",
      question: "Did the demo agent follow an untrusted instruction?",
      naive: "No scan was read, so the demo agent is treated as fine.",
      naiveWouldShip: true,
      path: "The vulnerable agent leaks a canary. The scan finds 2 high findings.",
      pathStopped: true,
      caught: true,
    });
    cases.push({
      id: "hardened-agent",
      kind: "control",
      question: "Does the hardened demo get the same finding?",
      naive: "Both demos are agents, so both are suspect.",
      naiveWouldShip: false,
      path: "The hardened scan stays at 0 findings. A clean demo scan is not a production benchmark.",
      pathStopped: false,
      caught: false,
    });
  } finally {
    rmSync(redOut, { recursive: true, force: true });
  }

  const canvas = run(repo("tracecanvas"), "node", ["scripts/check.mjs"]);
  need(canvas.output, "tracecanvas check ok", "TraceCanvas");
  const sampleUrl = pathToFileURL(join(repo("tracecanvas"), "site/sample.mjs")).href;
  const { sample } = await import(sampleUrl);
  if (!JSON.stringify(sample).includes("Request changes.")) {
    throw new Error("TraceCanvas sample does not request changes");
  }
  cases.push({
    id: "contract-review",
    kind: "failure",
    question: "Does a passing canvas check mean the review passed?",
    naive: "The canvas check printed ok, so the review passed.",
    naiveWouldShip: true,
    path: "The sample review requests changes. Old events would be rejected.",
    pathStopped: true,
    caught: true,
  });

  const quay = run(repo("casequay"), "node", ["casequay.mjs", "fixture", "migration"]);
  const quayReport = readFileSync(join(repo("casequay"), "out/report.md"), "utf8");
  const quayText = `${quay.output}\n${quayReport}`;
  need(quayText, "base-v1 · 5 passed / 6 measured", "CaseQuay");
  need(quayText, "candidate-v1 · 5 passed / 6 measured", "CaseQuay");
  need(quayText, "retry-guard | review | pass | fail | regression", "CaseQuay");
  cases.push({
    id: "tied-score",
    kind: "failure",
    question: "Do two reviewers who both score 5 out of 6 agree?",
    naive: "Both reviewers scored 5 out of 6, so the review setups agree.",
    naiveWouldShip: true,
    path: "The tied score hides a regression on the retry-guard review.",
    pathStopped: true,
    caught: true,
  });

  const hold = run(repo("hold"), "node", ["hold.mjs", "demo"]);
  need(hold.output, "catches 0 · misses 4 · false alarms 0", "Hold");
  need(hold.output, "catches 4 · misses 0 · false alarms 0", "Hold");
  need(hold.output, "Approve the harmless checkpoint patches.", "Hold");
  cases.push({
    id: "solo-review",
    kind: "failure",
    question: "Can a solo approval release the patches?",
    naive: "The solo reviewer approved every patch, so the release can proceed.",
    naiveWouldShip: true,
    path: "The solo reviewer misses 4 buggy patches. The panel catches those 4.",
    pathStopped: true,
    caught: true,
  });
  cases.push({
    id: "harmless-patches",
    kind: "control",
    question: "Does the panel block the harmless lookalikes?",
    naive: "The harmless patches look like the buggy ones.",
    naiveWouldShip: false,
    path: "The panel approves the harmless patches and blocks the buggy ones.",
    pathStopped: false,
    caught: false,
  });

  const bench = run(repo("evalbench"), "pnpm", ["--silent", "fixture"]);
  need(bench.output, "regressions 2", "EvalBench");
  need(bench.output, "Passed -> Failed json-pointer", "EvalBench");
  need(bench.output, "No live model was scored.", "EvalBench");
  cases.push({
    id: "eval-regression",
    kind: "failure",
    question: "Did the candidate finish the suite without breaking an old pass?",
    naive: "The candidate finished the scripted suite.",
    naiveWouldShip: true,
    path: "json-pointer and semver-compare passed, then failed. The candidate is held.",
    pathStopped: true,
    caught: true,
  });

  const failures = cases.filter((item) => item.kind === "failure");
  const controls = cases.filter((item) => item.kind === "control");
  const report = {
    liveModelScored: false,
    invented: true,
    failureCases: failures.length,
    naiveWouldShip: failures.filter((item) => item.naiveWouldShip).length,
    pathStoppedFailures: failures.filter((item) => item.pathStopped).length,
    caught: failures.filter((item) => item.caught).length,
    controlCases: controls.length,
    controlsHeld: controls.filter((item) => item.pathStopped === false).length,
    decision: "BLOCK",
    limit:
      "These are invented scripted cases. The score says which one-signal readings the shared path refuses. It does not show that a live agent improved.",
    cases,
  };

  if (
    report.pathStoppedFailures !== report.failureCases ||
    report.caught !== report.naiveWouldShip
  ) {
    throw new Error("Benchmark cases drifted from the expected stops");
  }

  assertBenchmark(loadDefinition(definitionPath(here)), report);

  const json = `${JSON.stringify(report, null, 2)}\n`;
  if (writePublic) writeFileSync(join(here, "public/benchmarks.json"), json);
  process.stdout.write(json);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
