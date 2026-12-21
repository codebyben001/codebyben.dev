import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  CONTROL_IDS,
  FAILURE_IDS,
  TOOL_ORDER,
  assertBenchmark,
  assertDefinition,
  assertReleaseEvidence,
  loadDefinition,
} from "../catalog/check-definition.mjs";

const definition = loadDefinition("catalog/public/definition.yaml");
const benchmark = JSON.parse(readFileSync("catalog/public/benchmarks.json", "utf8"));

function clone<T>(value: T): T {
  return structuredClone(value);
}

describe("shared definition checks", () => {
  it("accepts the published definition, path evidence, and benchmark", () => {
    expect(() => assertDefinition(definition)).not.toThrow();
    expect(() =>
      assertReleaseEvidence(
        definition,
        TOOL_ORDER.map((tool) => ({ tool })),
        "BLOCK",
        false,
      ),
    ).not.toThrow();
    expect(() => assertBenchmark(definition, benchmark)).not.toThrow();
    expect(benchmark.decision).toBe("BLOCK");
    expect(benchmark.liveModelScored).toBe(false);
    expect(benchmark.failureCases).toBe(FAILURE_IDS.length);
    expect(benchmark.controlCases).toBe(CONTROL_IDS.length);
    expect(benchmark.controlsHeld).toBe(CONTROL_IDS.length);
  });

  it("rejects a missing or swapped tool", () => {
    const missing = clone(definition);
    missing.stages.research.checks = [];
    expect(() => assertDefinition(missing)).toThrow(/Tool order drifted/);

    const swapped = clone(definition);
    swapped.stages.research.checks = ["runcard"];
    swapped.stages.triage.checks = ["ctxpack", "baton"];
    expect(() => assertDefinition(swapped)).toThrow(/Tool order drifted/);
  });

  it("rejects duplicate case IDs", () => {
    const report = clone(benchmark);
    report.cases[1].id = report.cases[0].id;
    expect(() => assertBenchmark(definition, report)).toThrow(/overlap/);
  });

  it("rejects missing stop text", () => {
    const broken = clone(definition);
    broken.stages.triage.stop_when = "";
    expect(() => assertDefinition(broken)).toThrow(/stop_when/);
  });

  it("rejects a removed human gate", () => {
    const broken = clone(definition);
    delete broken.stages["migration-approval"].gate;
    expect(() => assertDefinition(broken)).toThrow(/gate: human/);
  });

  it("rejects a false staging claim and a checker that tries to approve", () => {
    const staged = clone(definition);
    staged.stages["staging-qa"].runs = true;
    expect(() => assertDefinition(staged)).toThrow(/staging-qa/);

    expect(() =>
      assertReleaseEvidence(
        definition,
        TOOL_ORDER.map((tool) => ({ tool })),
        "APPROVE",
        false,
      ),
    ).toThrow(/not approval/);

    const approved = clone(benchmark);
    approved.decision = "SHIP";
    expect(() => assertBenchmark(definition, approved)).toThrow(/not approval/);
  });
});
