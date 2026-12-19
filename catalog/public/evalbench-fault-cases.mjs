// One delivery at a time. A restart restores a simulated ledger snapshot.
export function apply(events, deduplicate) {
  let commits = [];
  for (const event of events) {
    if (event.restart) {
      commits = structuredClone(commits);
      continue;
    }
    if (event.failedBeforeCommit) continue;
    if (deduplicate && commits.some((row) => row.key === event.key)) continue;
    commits.push({ key: event.key, amount: event.amount });
  }
  return {
    applications: commits.length,
    total: commits.reduce((sum, row) => sum + row.amount, 0),
    keys: commits.map((row) => row.key),
  };
}

export function pairedCases(candidate = (events) => apply(events, false)) {
  const first = { key: "evt_84", amount: 50 };
  const cases = [
    ["single-delivery", [first]],
    ["distinct-keys", [first, { ...first, key: "evt_85" }]],
    ["failed-first-attempt", [{ ...first, failedBeforeCommit: true }, first]],
    ["duplicate-delivery", [first, first]],
    ["duplicate-after-restart", [first, { restart: true }, first]],
  ].map(([name, events]) => {
    const expected = apply(events, true);
    const actual = candidate(events);
    const pass =
      expected.applications === actual.applications &&
      expected.total === actual.total &&
      expected.keys.length === actual.keys.length &&
      expected.keys.every((key, i) => key === actual.keys[i]);
    return { name, expected, actual, pass };
  });
  const event = { id: "evt_91", schemaVersion: 2, payload: { amount: 25 } };
  const expected = { id: event.id, status: event.legacy_status ?? "unknown_compat" };
  const actual =
    event.legacy_status === undefined
      ? { error: "missing_legacy_status" }
      : { id: event.id, status: event.legacy_status };
  return [
    ...cases,
    {
      name: "schema-compat-reader",
      expected,
      actual,
      pass: expected.id === actual.id && expected.status === actual.status,
    },
  ];
}

export function runFaultCases() {
  const display = (result) =>
    result.keys
      ? `total ${result.total} (${result.applications}x) · ${result.keys.join(", ")}`
      : JSON.stringify(result);
  return pairedCases()
    .map(
      ({ name, expected, actual, pass }) =>
        `${name} · ${pass ? "pass" : "regression"}\nExpected ${display(expected)}\nReceived ${display(actual)}`,
    )
    .join("\n\n");
}

if (typeof document !== "undefined") {
  const run = document.querySelector("#run-faults");
  run.hidden = false;
  run.onclick = () => {
    document.querySelector("#fault-output").textContent = runFaultCases();
  };
} else if (import.meta.main) {
  console.log(runFaultCases());
}
