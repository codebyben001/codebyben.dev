export const STAGE_ORDER: string[];
export const TOOL_ORDER: string[];
export const FAILURE_IDS: string[];
export const CONTROL_IDS: string[];

export type DefinitionStage = {
  question?: string;
  checks?: string[];
  runs?: boolean;
  gate?: string;
  continue_when?: string;
  stop_when?: string;
  result?: string;
};

export type Definition = {
  stages: Record<string, DefinitionStage>;
};

export type ReleaseStep = {
  tool: string;
  job?: string;
  evidence?: string;
};

export type BenchmarkCase = {
  id: string;
  kind: string;
  pathStopped: boolean;
};

export type BenchmarkReport = {
  liveModelScored: boolean;
  failureCases: number;
  controlCases: number;
  controlsHeld: number;
  pathStoppedFailures: number;
  decision: string;
  cases: BenchmarkCase[];
};

export function loadDefinition(path: string): Definition;
export function definitionPath(from?: string): string;
export function normalizeTool(name: string): string;
export function assertDefinition(definition: Definition): Definition;
export function assertReleaseEvidence(
  definition: Definition,
  steps: ReleaseStep[],
  decision: string,
  liveModelScored: boolean,
): void;
export function assertBenchmark(definition: Definition, report: BenchmarkReport): void;
export function assertDefinitionFile(path?: string): Definition;
