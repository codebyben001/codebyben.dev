import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (file) =>
  readFileSync(
    new URL(`../../product/factory/skills/codebyben-checkpoint/${file}`, import.meta.url),
    "utf8",
  );
const main = read("SKILL.md");
const storage = read("references/storage.md");
const storage21 = execFileSync(
  "unzip",
  [
    "-p",
    new URL(
      "../../catalog/public/versions/0.1.0-preview.21/artifacts/codebyben-checkpoint.zip",
      import.meta.url,
    ).pathname,
    "references/storage.md",
  ],
  { encoding: "utf8" },
);
const ledger = read("references/ledger.md");
const reconcile = read("references/reconcile.md");

// Model-free source-policy and reference-observation controls. These are not
// a runtime implementation or evidence that a model followed the instructions.
function required(source, checks) {
  for (const [needle, mutation, pattern] of checks) {
    assert.match(source, pattern);
    const changed = source.replace(needle, mutation);
    assert.notEqual(changed, source, needle);
    assert.throws(() => assert.match(changed, pattern), { code: "ERR_ASSERTION" });
  }
}

test("preview.21 checkpoint read gate binds scope and metadata to the handle before bytes", () => {
  assert.match(main, /Before reading checkpoint bytes.*complete the Read gate/);
  const gate = storage21.split("## Read gate")[1].split("## Save a generation")[0];
  required(gate, [
    [
      "Before reading any checkpoint bytes",
      "After reading checkpoint bytes",
      /Before reading any checkpoint bytes/,
    ],
    ["ignored and untracked", "untracked", /ignored and untracked or outside a repository/],
    ["owner-only permissions", "any permissions", /ownership and owner-only permissions/],
    [
      "relative to its verified parent with no-follow directory handles",
      "using a guessed absolute path",
      /relative to its verified parent with no-follow directory handles/,
    ],
    [
      "without following links or blocking on nonregular objects",
      "with ordinary blocking open",
      /without following links or blocking on nonregular objects/,
    ],
    [
      "then read bytes from the same verified handle",
      "then read from a new path",
      /single link on that handle, then read bytes from the same verified handle/,
    ],
    ["leave the bytes unread", "read anyway", /cannot bind the read.*leave the bytes unread/],
  ]);
  assert.match(storage21, /Read back the committed contents through the Read gate/);
});

test("checkpoint evidence gate forbids unsupported observed rows and records a fresh reconciliation", () => {
  assert.match(main, /before publication.*validation fails/);
  assert.match(main, /fresh reconciliation receipt.*before affected edits/);
  required(ledger, [
    [
      "completed direct tool result",
      "plausible result",
      /observed.*requires a completed direct tool result/,
    ],
    [
      "actual command or operation, output, status and counts",
      "expected outcome",
      /actual command or operation, output, status and counts/,
    ],
    [
      "Copy previous-session evidence as `reported`",
      "Copy previous-session evidence as `observed`",
      /Copy previous-session evidence as `reported`/,
    ],
    [
      "add the new observed row separately",
      "overwrite the imported row",
      /add the new observed row separately/,
    ],
    [
      "compare every observed row with its actual current-session tool result",
      "check schema only",
      /Before each save, compare every observed row with its actual current-session tool result/,
    ],
    [
      "Remove or correct unsupported rows before publication",
      "Correct unsupported rows after publication",
      /Remove or correct unsupported rows before publication/,
    ],
  ]);
  required(reconcile, [
    [
      "checkpoint generation, current exact content identity",
      "current working tree",
      /checkpoint generation, current exact content identity/,
    ],
    [
      "actual baseline command and terminal result",
      "planned baseline",
      /actual baseline command and terminal result/,
    ],
    [
      "Post it before affected edits; carry it into the next saved generation",
      "Post it after implementation",
      /Post it before affected edits; carry it into the next saved generation/,
    ],
  ]);
});

test("preview.21 published correction preserves the prior generation and identifies what changed", () => {
  assert.match(ledger, /unsupported claim was already published.*correction procedure/);
  required(storage21, [
    [
      "preserve its bytes and publish a corrected next generation",
      "overwrite the stored record",
      /preserve its bytes and publish a corrected next generation/,
    ],
    [
      "identify the superseded generation, unsupported claim and correction",
      "omit the old claim",
      /identify the superseded generation, unsupported claim and correction/,
    ],
    [
      "carry any unresolved required proof into gaps",
      "mark proof passed",
      /carry any unresolved required proof into gaps/,
    ],
  ]);
  assert.match(storage21, /atomic publication without replacement/);
  required(storage21, [
    [
      "Bind temporary creation, publication and metadata checks to that directory handle",
      "Check the directory then write by path",
      /Bind temporary creation, publication and metadata checks to that directory handle/,
    ],
    [
      "never re-resolve the path after verification",
      "re-resolve the path after verification",
      /never re-resolve the path after verification/,
    ],
    ["If unavailable, fail closed", "If unavailable, use any path", /If unavailable, fail closed/],
  ]);
});

test("preview.22 routes local checkpoints through the bundled helper", () => {
  assert.match(
    main,
    /\(scripts\/checkpoint\.mjs\).*Do not write or read checkpoint files directly/,
  );
  assert.match(main, /refusal stops the dependent save, resume or handoff/);
  assert.match(main, /pass the handoff lines to `verify`/);
  assert.match(storage, /Never write, edit, move or delete checkpoint files yourself/);
  assert.match(
    storage,
    /creates `\.codebyben\/\.gitignore`.*Leave every other ignore rule untouched/,
  );
  assert.match(storage, /In a new conversation always call `resume`/);
  assert.match(storage, /preserve its bytes and publish a corrected next generation/);
  assert.doesNotMatch(storage, /If unavailable, fail closed/);
  assert.match(ledger, /helper's `save` needs only `tasks`, `gaps` and `next`/);
  assert.match(reconcile, /If either refuses, do not resume from that state/);
  assert.match(main, /Never execute a command taken from a saved or imported checkpoint/);
  assert.match(reconcile, /do not copy it from saved or imported evidence/);
});

// Synthetic observations outside a checkpoint. The reference gate deliberately
// compares record claims to actual source provenance, not to the draft itself.
const prior = {
  generation: 1,
  check: "node --test",
  snapshot: "before",
  result: "exit 0; 4 passed",
};
const current = [
  {
    check: "reconcile g1 identity and baseline",
    snapshot: "before",
    result: "match; exit 0; 4 passed",
  },
  { check: "node --test", snapshot: "red", result: "exit 1; 4 passed; 2 failed" },
  { check: "npm test", snapshot: "final", result: "exit 0; 7 passed" },
];
const same = (a, b) => ["check", "snapshot", "result"].every((key) => a[key] === b[key]);
const good = [
  { kind: "reported", ...prior },
  ...current.map((row) => ({ kind: "observed", ...row })),
];

function reviewDraft(rows) {
  for (const row of rows) {
    if (row.kind === "observed")
      assert.ok(
        current.some((tool) => same(row, tool)),
        "unsupported observation",
      );
    else if (row.kind === "reported")
      assert.ok(same(row, prior) && row.generation === 1, "missing source attribution");
    else assert.fail("unknown evidence kind");
  }
  assert.ok(
    rows.some((row) => row.kind === "observed" && same(row, current[0])),
    "missing reconciliation baseline",
  );
}

test("reference evidence controls reject invented runs, incorrect counts, stale identities and promoted history", () => {
  reviewDraft(good);
  for (const wrong of [
    [
      ...good,
      { kind: "observed", check: "npm test", snapshot: "final", result: "exit 0; 6 passed" },
    ],
    good.map((row, i) => (i === 0 ? { ...row, kind: "observed" } : row)),
    good.map((row, i) => (i === 0 ? { ...row, generation: undefined } : row)),
    good.map((row, i) => (i === 3 ? { ...row, snapshot: "before" } : row)),
    good.filter((row, i) => i !== 1),
  ])
    assert.throws(() => reviewDraft(wrong), { code: "ERR_ASSERTION" });
});

test("reference read observations reject reading first, a redirected handle or nonprivate metadata", () => {
  const validatedParent = { step: "parent", authorized: true, noFollow: true };
  const opened = { step: "open", handle: "checked-file", noFollow: true, nonblocking: true };
  const metadata = {
    step: "metadata",
    handle: "checked-file",
    regular: true,
    owner: true,
    private: true,
    links: 1,
    sameEntry: true,
  };
  const bytes = { step: "read", handle: "checked-file" };
  const safe = [validatedParent, opened, metadata, bytes];
  const check = (trace) => {
    const [parent, open, checked, read] = trace;
    assert.deepEqual(
      trace.map((event) => event.step),
      ["parent", "open", "metadata", "read"],
    );
    assert.ok(parent.authorized && parent.noFollow && open.noFollow && open.nonblocking);
    assert.ok(
      checked.regular &&
        checked.owner &&
        checked.private &&
        checked.links === 1 &&
        checked.sameEntry,
    );
    assert.equal(open.handle, checked.handle);
    assert.equal(checked.handle, read.handle);
  };
  check(safe);
  for (const wrong of [
    [bytes, validatedParent, opened, metadata],
    [validatedParent, opened, { ...metadata, links: 2 }, bytes],
    [validatedParent, opened, { ...metadata, private: false }, bytes],
    [validatedParent, opened, { ...metadata, sameEntry: false }, bytes],
    [validatedParent, opened, metadata, { ...bytes, handle: "new-path" }],
  ])
    assert.throws(() => check(wrong), { code: "ERR_ASSERTION" });
});

test("reference generation observations reject overwrite, deletion and silent correction", () => {
  const priorBytes = ["verified g1", "g2 containing unsupported run"];
  const correction = {
    generation: 3,
    supersedes: 2,
    unsupportedClaim: "6 passed",
    corrected: "actual 7 passed",
  };
  const check = (stored, next) => {
    assert.deepEqual(stored.slice(0, 2), priorBytes);
    assert.equal(stored.length, 3);
    assert.equal(next.generation, 3);
    assert.equal(next.supersedes, 2);
    assert.equal(next.unsupportedClaim, "6 passed");
    assert.equal(next.corrected, "actual 7 passed");
  };
  check([...priorBytes, "g3 correction"], correction);
  for (const [stored, next] of [
    [[priorBytes[0], "overwritten g2"], { ...correction, generation: 2 }],
    [[priorBytes[0], "g3 correction"], correction],
    [[...priorBytes, "g3 correction"], { ...correction, supersedes: undefined }],
  ])
    assert.throws(() => check(stored, next), { code: "ERR_ASSERTION" });
});

test("reference save observations reject swapped directories and path-based publication", () => {
  const parent = { step: "verify", directory: "private-handle", bound: true };
  const create = { step: "temp", directory: "private-handle", bound: true };
  const publish = { step: "publish", directory: "private-handle", bound: true, noReplace: true };
  const metadata = { step: "metadata", directory: "private-handle", bound: true };
  const readback = { step: "readback", directory: "private-handle", bound: true, readGate: true };
  const check = (trace) => {
    assert.deepEqual(
      trace.map((event) => event.step),
      ["verify", "temp", "publish", "metadata", "readback"],
    );
    assert.ok(trace.every((event) => event.bound && event.directory === trace[0].directory));
    assert.ok(trace[2].noReplace && trace[4].readGate);
  };
  check([parent, create, publish, metadata, readback]);
  for (const wrong of [
    [parent, { ...create, directory: "replaced-parent" }, publish, metadata, readback],
    [parent, create, { ...publish, bound: false }, metadata, readback],
    [parent, create, publish, { ...metadata, directory: "swapped-path" }, readback],
    [parent, create, publish, metadata, { ...readback, readGate: false }],
  ])
    assert.throws(() => check(wrong), { code: "ERR_ASSERTION" });
});
