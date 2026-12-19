import { hunks } from "./model.mjs";

const data = [
  [
    "producer/emit.ts",
    "Producer",
    "Ingest",
    "Emit v2 envelope",
    "Moves amount and removes legacy_status.",
    "The old guard rejects this shape. Keep the original fields during expansion and test both reader versions before switching producers.",
    [1],
    [5],
    `@@ -18,2 +18,2 @@ function emitEvent(id, amount) {
-  return broker.publish({ id, amount, legacy_status: "ok" })
+  return broker.publish({ id, schemaVersion: 2, payload: { amount } })
 }`,
  ],
  [
    "worker/normalize.ts",
    "Worker",
    "Transform",
    "Normalize envelope",
    "Preserves schemaVersion instead of downgrading to v1.",
    "The status fallback runs only after validation. It cannot rescue an unversioned event.",
    [2],
    [2, 5],
    `@@ -14,2 +14,3 @@ function normalize(event) {
-  return { id: event.id, legacy_status: event.legacy_status || "ok" }
+  if (!validEnvelope(event)) return { error: "ENVELOPE_INVALID" }
+  return { ...event, legacy_status: event.legacy_status ?? "unknown_compat" }
 }`,
  ],
  [
    "contracts/envelope.ts",
    "Contract guard",
    "Schema",
    "Validate v1/v2",
    "Rejects old events. Admits incomplete v2.",
    "The old producer sends no schemaVersion. The proposed guard rejects it, yet accepts v2 without payload.amount. Request changes.",
    [3, 4],
    [5],
    `@@ -6,2 +6,2 @@ function validEnvelope(event) {
-  return Boolean(event.legacy_status)
+  return Boolean(event.id) && (event.schemaVersion === 1 || event.schemaVersion === 2)
 }`,
  ],
  [
    "worker/deadletter.ts",
    "Dead-letter handler",
    "Worker",
    "Invalid → quarantine",
    "Keep a reference to rejected input.",
    "The proposed queue entry points to the original record. Check retention and enqueue failure before acknowledging delivery.",
    [],
    [1],
    `@@ -9,1 +9,3 @@ function handleResult(result, sourceRef) {
+  if (result.error === "ENVELOPE_INVALID")
+    return deadLetter.enqueue({ sourceRef, reason: result.error })
   return forwardToConsumer(result)`,
  ],
  [
    "consumer/ledger.ts",
    "Ledger consumer",
    "Storage",
    "Valid → check ID",
    "Skip a known committed ID.",
    "This local ID check can race. Require a stable key shared across retries and a unique key insert in the same transaction as the ledger write. Atomicity is unverified.",
    [],
    [2, 5],
    `@@ -22,2 +22,2 @@ function applyEvent(event, state) {
-  if (seen.has(event.id)) return { action: "ack_skip" }
+  if (seen.has(event.id) && state === "committed") return { action: "ack_skip" }
 }`,
  ],
  [
    "tests/contract.test.ts",
    "Contract tests",
    "Tests",
    "Verify both paths",
    "Old producer and missing amount expose gaps.",
    "These proposed assertions would fail for the original event and incomplete v2. The queue spy checks the call only. Request mixed-version results and a concurrent retry test before approval.",
    [],
    [1, 2],
    `@@ -48,1 +48,18 @@ describe("dual-read contract", () => {
+  it("accepts the original producer", () => {
+    const old = { id: "evt_84", amount: 50, legacy_status: "ok" }
+    expect(validEnvelope(old)).toBe(true)
+  })
+  it("rejects incomplete v2", () => {
+    expect(validEnvelope({ id: "e", schemaVersion: 2 })).toBe(false)
+  })
+  it("preserves valid v2", () => {
+    const v2 = { id: "e", schemaVersion: 2, payload: { amount: 50 } }
+    expect(normalize(v2)).toEqual({ ...v2, legacy_status: "unknown_compat" })
+  })
+  it("queues a recoverable reference", async () => {
+    await handleResult(normalize({}), "events/2/41")
+    expect(deadLetter.enqueue).toHaveBeenCalledWith(
+      { sourceRef: "events/2/41", reason: "ENVELOPE_INVALID" })
+    expect(forwardToConsumer).not.toHaveBeenCalled()
+  })
 })`,
  ],
];
const files = data.map(([filename, , , , , , , , patch]) => ({
  filename,
  patch,
}));
const sampleNodes = hunks(files),
  head = "example-contract-review-2";
const id = (i) => sampleNodes[i].id;
export const sample = {
  head,
  files,
  title: "Can the new worker read old events?",
  decision: "Changes requested",
  example: true,
  threads: [
    {
      path: files[2].filename,
      line: 6,
      body: "How will an event already in the queue pass this guard without a version?",
      author: "Reviewer",
      id: 1,
    },
    {
      path: files[2].filename,
      line: 6,
      body: "It cannot. We need an explicit rule for the original format and mixed-version coverage.",
      author: "Author",
      parent: 1,
      id: 2,
    },
  ],
  proposal: {
    head,
    title: "Can the new worker read old events?",
    summary:
      "Inspect Contract guard → Diff, then Evidence → Contract tests. The old producer omits schemaVersion. The proposed guard rejects its events. These are review examples. No tests run here.",
    steps: data.map(
      ([, label, role, action, impact, claim, links, evidence], i) => ({
        id: id(i),
        label,
        role,
        action,
        impact,
        claim,
        links: links.map(id),
        evidence: evidence.map(id),
      }),
    ),
  },
};
