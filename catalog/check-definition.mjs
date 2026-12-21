#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";

export const STAGE_ORDER = [
  "define",
  "research",
  "triage",
  "spec",
  "implement",
  "security-check",
  "review",
  "eval",
  "migration-approval",
  "staging-qa",
  "improve",
];

export const TOOL_ORDER = [
  "ctxpack",
  "runcard",
  "baton",
  "foundry",
  "agentscope",
  "plugkit",
  "redline",
  "tracecanvas",
  "casequay",
  "hold",
  "evalbench",
];

export const FAILURE_IDS = [
  "fresh-checkpoint",
  "stale-checkpoint",
  "blocked-backfill",
  "spec-conflict",
  "diverged-write",
  "tool-label",
  "injection-effect",
  "contract-review",
  "tied-score",
  "solo-review",
  "eval-regression",
];

export const CONTROL_IDS = ["context-pack", "greeting-spec", "hardened-agent", "harmless-patches"];

const OUTSIDE = new Set(["factory", "docket", "hitch"]);

const TOOL_IDS = {
  ctxpack: "ctxpack",
  CtxPack: "ctxpack",
  runcard: "runcard",
  baton: "baton",
  Baton: "baton",
  foundry: "foundry",
  Foundry: "foundry",
  agentscope: "agentscope",
  AgentScope: "agentscope",
  plugkit: "plugkit",
  PlugKit: "plugkit",
  redline: "redline",
  Redline: "redline",
  tracecanvas: "tracecanvas",
  TraceCanvas: "tracecanvas",
  casequay: "casequay",
  CaseQuay: "casequay",
  hold: "hold",
  Hold: "hold",
  evalbench: "evalbench",
  EvalBench: "evalbench",
};

function fail(message) {
  throw new Error(message);
}

function checksFrom(definition) {
  const tools = [];
  for (const name of STAGE_ORDER) {
    const checks = definition.stages[name].checks;
    if (Array.isArray(checks)) tools.push(...checks);
  }
  return tools;
}

export function loadDefinition(path) {
  return parse(readFileSync(path, "utf8"));
}

export function definitionPath(from = dirname(fileURLToPath(import.meta.url))) {
  return join(from, "public", "definition.yaml");
}

export function normalizeTool(name) {
  const id = TOOL_IDS[name];
  if (!id) fail(`Unknown tool ${JSON.stringify(name)}`);
  return id;
}

export function assertDefinition(definition) {
  if (!definition || typeof definition !== "object") fail("Definition is missing");
  const stages = definition.stages;
  if (!stages || typeof stages !== "object") fail("Definition stages are missing");
  const names = Object.keys(stages);
  if (names.join(" ") !== STAGE_ORDER.join(" ")) {
    fail(`Stage order drifted: ${names.join(" ")}`);
  }

  const tools = [];
  for (const name of STAGE_ORDER) {
    const stage = stages[name];
    if (!stage || typeof stage !== "object") fail(`Stage ${name} is missing`);
    if (typeof stage.continue_when !== "string" || stage.continue_when.trim() === "") {
      fail(`Stage ${name} is missing continue_when`);
    }
    if (typeof stage.stop_when !== "string" || stage.stop_when.trim() === "") {
      fail(`Stage ${name} is missing stop_when`);
    }
    const checks = Array.isArray(stage.checks) ? stage.checks : [];
    for (const check of checks) {
      if (OUTSIDE.has(check)) fail(`${check} is outside the eleven-tool sequence`);
      tools.push(check);
    }
  }

  if (tools.join(" ") !== TOOL_ORDER.join(" ")) {
    fail(`Tool order drifted: ${tools.join(" ")}`);
  }
  if (new Set(tools).size !== tools.length) fail("A tool check is duplicated");

  if (stages.implement?.runs !== false) fail("implement must keep runs: false");
  if (stages["staging-qa"]?.runs !== false) fail("staging-qa must keep runs: false");
  if (stages["migration-approval"]?.gate !== "human") {
    fail("migration-approval must keep gate: human");
  }
  if (stages["migration-approval"]?.result !== "block") {
    fail("migration-approval must keep result: block");
  }
  return definition;
}

export function assertReleaseEvidence(definition, steps, decision, liveModelScored) {
  assertDefinition(definition);
  const expected = checksFrom(definition);
  if (!Array.isArray(steps) || steps.length !== expected.length) {
    fail("Release path must record exactly one observation per definition check");
  }
  const observed = steps.map((step) => normalizeTool(step.tool));
  if (observed.join(" ") !== expected.join(" ")) {
    fail(`Release evidence order drifted: ${observed.join(" ")}`);
  }
  if (new Set(observed).size !== observed.length) fail("Release evidence repeats a tool");
  if (decision !== "BLOCK") fail("Checker success is not approval. Decision stays BLOCK");
  if (liveModelScored !== false) fail("The scripted path must keep liveModelScored false");
}

export function assertBenchmark(definition, report) {
  assertDefinition(definition);
  if (!report || typeof report !== "object") fail("Benchmark report is missing");
  if (report.decision !== "BLOCK") fail("Checker success is not approval. Decision stays BLOCK");
  if (report.liveModelScored !== false) {
    fail("The scripted benchmark must keep liveModelScored false");
  }
  if (!Array.isArray(report.cases)) fail("Benchmark cases are missing");

  const ids = report.cases.map((item) => item.id);
  if (new Set(ids).size !== ids.length) fail("Benchmark case IDs overlap");

  const failures = report.cases.filter((item) => item.kind === "failure").map((item) => item.id);
  const controls = report.cases.filter((item) => item.kind === "control").map((item) => item.id);
  if (failures.join(" ") !== FAILURE_IDS.join(" ")) {
    fail(`Failure IDs drifted: ${failures.join(" ")}`);
  }
  if (controls.join(" ") !== CONTROL_IDS.join(" ")) {
    fail(`Control IDs drifted: ${controls.join(" ")}`);
  }
  if (failures.some((id) => controls.includes(id))) fail("Failure and control IDs overlap");

  const controlsHeld = report.cases.filter(
    (item) => item.kind === "control" && item.pathStopped === false,
  ).length;
  if (report.controlsHeld !== controlsHeld) {
    fail("controlsHeld must count controls with pathStopped === false");
  }
  if (report.failureCases !== FAILURE_IDS.length) fail("failureCases drifted");
  if (report.controlCases !== CONTROL_IDS.length) fail("controlCases drifted");
  if (report.pathStoppedFailures !== FAILURE_IDS.length) fail("pathStoppedFailures drifted");
}

export function assertDefinitionFile(path = definitionPath()) {
  return assertDefinition(loadDefinition(path));
}

const invoked = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (invoked) {
  try {
    assertDefinitionFile();
    console.log("Definition check passed. Decision stays BLOCK.");
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
