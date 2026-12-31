import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (file) =>
  readFileSync(
    new URL(`../../product/factory/skills/codebyben-checkpoint/${file}`, import.meta.url),
    "utf8",
  );
const main = read("SKILL.md");
const storage = read("references/storage.md");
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

test("checkpoint read gate checks scope and metadata before bytes", () => {
  assert.match(main, /Before reading checkpoint bytes.*complete the Read gate/);
  const gate = storage.split("## Read gate")[1].split("## Save a generation")[0];
  required(gate, [
    [
      "Before reading any checkpoint bytes",
      "After reading checkpoint bytes",
      /Before reading any checkpoint bytes/,
    ],
    ["ignored and untracked", "untracked", /ignored and untracked or outside a repository/],
    ["owner-only permissions", "any permissions", /own the folders.*owner-only permissions/],
    ["Nothing is a symlink", "Symlinks are fine", /Nothing is a symlink.*hard links/],
    ["leave the bytes unread", "read anyway", /check fails, leave the bytes unread/],
  ]);
  assert.match(storage, /Read the new file back and confirm it matches/);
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

test("published correction preserves the prior generation and identifies what changed", () => {
  assert.match(ledger, /unsupported claim was already published.*correction procedure/);
  required(storage, [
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
  required(storage, [
    [
      "only under a free name",
      "over the old file",
      /same folder and publish it only under a free name/,
    ],
    ['link "$t"', 'mv "$t"', /link "\$t" "\$g"/],
    ["Never overwrite", "You may overwrite", /Never overwrite, edit or delete a saved generation/],
    ["Continue in chat, marked unsaved", "Try another path", /Continue in chat, marked unsaved/],
  ]);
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
