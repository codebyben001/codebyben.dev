import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

// Synthetic acceptance examples for the written policy, not a live skill run.
const source = readFileSync(
  new URL("../../product/factory/skills/codebyben-factory/references/evidence.md", import.meta.url),
  "utf8",
);
const policy = () => {
  assert.match(
    source,
    /outer exit zero, worker complete or aggregate recorded score.*does not prove an attempt completed/,
  );
  assert.match(
    source,
    /each required attempt.*completion, truncation, timeout or unresolved error.*expected and observed case identities/,
  );
  assert.match(source, /Attribute recorded scores.*not comparable as complete results/);
  assert.match(source, /affected required proof unverified.*Release HOLD.*name the recheck/);
  assert.match(source, /unrelated optional error does not block independently completed proof/);
};
// An illustrative human reference verdict; Factory is an instruction package,
// not an executable evaluator. These examples do not measure model compliance.
function referenceVerdict({ attempts }) {
  const missing = attempts.filter(
    ({ required, complete, expected, observed, error }) =>
      required && (!complete || error || expected.some((id) => !observed.includes(id))),
  );
  return missing.length ? "HOLD" : "PASS";
}
const cases = ["a", "b", "c", "d"];
const complete = { required: true, complete: true, expected: cases, observed: cases, error: null };
for (const [name, attempts, expected] of [
  [
    "outer exit zero, partial 2/4, truncated attempted proof",
    [{ ...complete, observed: cases.slice(0, 2), complete: false, error: "truncated" }],
    "HOLD",
  ],
  ["current completed 4/4 with no relevant error", [complete], "PASS"],
  [
    "unrelated optional timeout does not block complete proof",
    [complete, { ...complete, required: false, complete: false, observed: [], error: "timeout" }],
    "PASS",
  ],
]) {
  test(name, () => {
    policy();
    assert.equal(
      referenceVerdict({ wrapperExit: 0, workerStatus: "complete", recordedScore: 1, attempts }),
      expected,
    );
  });
}
