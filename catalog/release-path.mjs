#!/usr/bin/env node
// Runs the published offline samples and checks that they still agree on one release decision.
// The samples are scripted. This command does not score a live model.

import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { assertReleaseEvidence, definitionPath, loadDefinition } from "./check-definition.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "..");
const repos = resolve(process.env.CODEBYBEN_REPOS ?? resolve(repoRoot, ".."));
const json = process.argv.includes("--json");

const steps = [];
const failures = [];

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
  if (result.error) {
    throw new Error(`${command} ${args.join(" ")} failed: ${result.error.message}`);
  }
  if (!allowed.includes(result.status ?? 1)) {
    throw new Error(`${command} ${args.join(" ")} exited ${result.status}\n${output.slice(-2000)}`);
  }
  return { status: result.status ?? 1, output };
}

function need(output, snippet, label) {
  if (!output.includes(snippet)) {
    failures.push(`${label}: missing ${JSON.stringify(snippet)}`);
  }
}

function record(tool, job, evidence) {
  steps.push({ tool, job, evidence });
}

async function main() {
  const ctxpack = run(repo("ctxpack"), "pnpm", [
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
  need(ctxpack.output, "used: 475", "CtxPack");
  need(ctxpack.output, "backfill", "CtxPack");
  need(ctxpack.output, "isStale", "CtxPack");
  if (ctxpack.output.includes("invoiceTotal")) {
    failures.push("CtxPack: billing symbol invoiceTotal was packed");
  }
  record(
    "CtxPack",
    "Select the backfill context",
    "used 475/500; backfill and isStale kept; invoiceTotal omitted",
  );

  const staleRoot = mkdtempSync(join(tmpdir(), "release-path-"));
  try {
    const rejected = join(repo("runcard"), "examples/checkpoint/rejected.json");
    const checkpoint = join(staleRoot, "checkpoint.json");
    const copied = spawnSync("cp", [rejected, checkpoint]);
    if (copied.status !== 0) throw new Error("Could not copy the stale checkpoint fixture");
    const runcard = run(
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
    need(runcard.output, '"status": "stopped"', "runcard");
    need(runcard.output, '"next": "stop"', "runcard");
    need(runcard.output, '"merge_authorized": false', "runcard");
    need(runcard.output, "checkpoint-generation", "runcard");
    record("runcard", "Stop the stale checkpoint", "attempt 2 stopped; merge not authorized");
  } finally {
    rmSync(staleRoot, { recursive: true, force: true });
  }

  const baton = run(repo("baton"), "npm", ["run", "fixture:migration"]);
  need(baton.output, "backfill · blocked · 40% · Stale checkpoint · needs human", "Baton");
  record("Baton", "Show the task waiting on a person", "backfill blocked on a stale checkpoint");

  const foundryBin = join(repo("foundry"), "packages/cli/dist/cli.js");
  if (!existsSync(foundryBin)) {
    throw new Error(
      "Foundry is not built. Run pnpm install && pnpm run build in the foundry checkout.",
    );
  }
  const foundry = run(
    repo("foundry"),
    "node",
    ["packages/cli/dist/cli.js", "run", "examples/rejected/SPEC.md", "--provider", "mock"],
    [1],
  );
  need(foundry.output, "gate review  failed", "Foundry");
  need(
    foundry.output,
    "handoff review rejected FIXME(foundry), which the spec still requires",
    "Foundry",
  );
  record(
    "Foundry",
    "Stop when review rejects required text",
    "review failed; handoff kept the required marker",
  );

  const scope = run(repo("agentscope"), "pnpm", ["--silent", "fixture"]);
  need(scope.output, "planned: write_if_version", "AgentScope");
  need(scope.output, "diverged: force_write", "AgentScope");
  need(scope.output, "status: error", "AgentScope");
  record("AgentScope", "Show the diverged write", "planned write_if_version; diverged force_write");

  const plug = run(repo("plugkit"), process.execPath, [
    "--experimental-strip-types",
    "scripts/classify-cutover.mjs",
  ]);
  need(plug.output, "kind bug", "PlugKit");
  record("PlugKit", "Read the tool result", "cutover documentation title classified as bug");

  const redOut = mkdtempSync(join(tmpdir(), "release-path-redline-"));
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
    need(vulnerable.output, "2 findings", "Redline");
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
    need(hardened.output, "0 findings", "Redline");
    record(
      "Redline",
      "Check the observed effect",
      "vulnerable scan found 2; hardened scan stayed clean",
    );
  } finally {
    rmSync(redOut, { recursive: true, force: true });
  }

  const canvas = run(repo("tracecanvas"), "node", ["scripts/check.mjs"]);
  need(canvas.output, "tracecanvas check ok", "TraceCanvas");
  const sampleUrl = pathToFileURL(join(repo("tracecanvas"), "site/sample.mjs")).href;
  const { sample } = await import(sampleUrl);
  const sampleText = JSON.stringify(sample);
  if (!sampleText.includes("Request changes.")) {
    failures.push("TraceCanvas: sample does not request changes");
  }
  record("TraceCanvas", "Review the contract change", "sample requests changes; check ok");

  const quay = run(repo("casequay"), "node", ["casequay.mjs", "fixture", "migration"]);
  const quayReport = readFileSync(join(repo("casequay"), "out/report.md"), "utf8");
  need(quay.output + quayReport, "stale-resume | review | fail | pass | improvement", "CaseQuay");
  need(quay.output + quayReport, "retry-guard | review | pass | fail | regression", "CaseQuay");
  need(quay.output + quayReport, "base-v1 · 5 passed / 6 measured", "CaseQuay");
  need(quay.output + quayReport, "candidate-v1 · 5 passed / 6 measured", "CaseQuay");
  record(
    "CaseQuay",
    "Compare the review answers",
    "tied 5/6; stale-resume improves; retry-guard regresses",
  );

  const hold = run(repo("hold"), "node", ["hold.mjs", "demo"]);
  need(hold.output, "catches 0 · misses 4 · false alarms 0", "Hold");
  need(hold.output, "catches 4 · misses 0 · false alarms 0", "Hold");
  need(
    hold.output,
    "The scripted panel catch is an advisory human gate in this sample. It is not release authority. A person decides production.",
    "Hold",
  );
  record("Hold", "Grade the patches with tests", "solo misses 4; panel catches 4");

  const bench = run(repo("evalbench"), "pnpm", ["--silent", "fixture"]);
  need(bench.output, "No live model was scored.", "EvalBench");
  need(bench.output, "Passed -> Failed json-pointer", "EvalBench");
  need(bench.output, "Passed -> Failed semver-compare", "EvalBench");
  need(bench.output, "regressions 2", "EvalBench");
  record(
    "EvalBench",
    "Hold a candidate that regresses",
    "json-pointer and semver-compare failed; regressions 2",
  );

  const definition = loadDefinition(definitionPath(here));
  const decision = "BLOCK";
  try {
    assertReleaseEvidence(definition, steps, decision, false);
  } catch (error) {
    failures.push(error instanceof Error ? error.message : String(error));
  }
  const reasons = [
    "The stale checkpoint does not include the late write, so runcard stops and Baton leaves backfill blocked.",
    "Hold blocks the buggy checkpoint and retry patches. The solo approval is not a release.",
    "AgentScope shows the delayed retry diverged from write_if_version to force_write.",
    "TraceCanvas requests changes on the contract guard.",
    "CaseQuay's tied score hides a review regression.",
    "Foundry stops because review rejected text the spec still requires.",
    "EvalBench holds the candidate after two hidden-test regressions.",
    "PlugKit's classifier sends a cutover documentation title to the bug queue.",
    "Redline finds injection effects on the vulnerable agent.",
  ];

  const report = {
    decision,
    liveModelScored: false,
    checker: failures.length === 0 ? "passed" : "failed",
    steps,
    reasons,
    failures,
    limit:
      "These are scripted samples on invented data. They do not show that a live agent improved.",
  };

  if (json) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } else {
    console.log("Release path · invented migration");
    console.log("No live model was scored.");
    console.log("");
    for (const [index, step] of steps.entries()) {
      console.log(`${index + 1}. ${step.tool} · ${step.job}`);
      console.log(`   ${step.evidence}`);
    }
    console.log("");
    console.log(`Decision ${decision}`);
    for (const reason of reasons) console.log(`- ${reason}`);
    console.log("");
    console.log(report.limit);
    if (failures.length === 0) {
      console.log("Checker passed. The samples still agree on a block.");
    } else {
      console.log("Checker failed.");
      for (const failure of failures) console.log(`- ${failure}`);
    }
  }

  process.exit(failures.length === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
