import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";

// Model-free controls. The policies below are test-only candidate behaviors run
// against real SQLite files across process-style reopens. Factory ships Markdown
// only; no evaluator or runtime in this file ships in the kit.
const readRepo = (file) => readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");

const REQUIRED_CASES = [
  "fresh-control",
  "normal-history",
  "legacy-ascii-spaces",
  "legacy-unicode-whitespace",
  "distinct-keys",
  "prior-normalization-collision",
];

// Named edge-whitespace code points only. Interior characters and case stay intact.
const EDGE_WS = "\\u0020\\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000\\ufeff";
const canonical = (value) => value.replace(new RegExp(`^[${EDGE_WS}]+|[${EDGE_WS}]+$`, "gu"), "");
const looseKey = (value) => value.replace(/\s+/gu, "").toLowerCase();

const plainRow = (row) =>
  row && {
    id: Number(row.id),
    space: row.space,
    raw_key: row.raw_key,
    value: Number(row.value),
  };

function snapshot(path) {
  const db = new DatabaseSync(path);
  try {
    const rows = db
      .prepare("SELECT id, space, raw_key, value FROM records ORDER BY id")
      .all()
      .map(plainRow);
    const refs = db
      .prepare("SELECT label, record_id FROM refs ORDER BY label")
      .all()
      .map((row) => ({ label: row.label, record_id: Number(row.record_id) }));
    const referenced = db
      .prepare(
        "SELECT r.label, d.id, d.space, d.raw_key, d.value FROM refs r LEFT JOIN records d ON d.id = r.record_id ORDER BY r.label",
      )
      .all()
      .map((row) => ({
        label: row.label,
        id: row.id === null ? null : Number(row.id),
        space: row.space ?? null,
        raw_key: row.raw_key ?? null,
        value: row.value === null ? null : Number(row.value),
      }));
    const effects = db
      .prepare("SELECT seq, record_id FROM effects ORDER BY seq")
      .all()
      .map((row) => ({ seq: Number(row.seq), record_id: Number(row.record_id) }));
    return { rows, refs, referenced, effects };
  } finally {
    db.close();
  }
}

function seedStore(path, rows, refs) {
  const db = new DatabaseSync(path);
  try {
    db.exec(`CREATE TABLE records (
      id INTEGER PRIMARY KEY, space TEXT NOT NULL, raw_key TEXT NOT NULL, value INTEGER NOT NULL
    ); CREATE TABLE refs (label TEXT PRIMARY KEY, record_id INTEGER NOT NULL);
    CREATE TABLE effects (seq INTEGER PRIMARY KEY AUTOINCREMENT, record_id INTEGER NOT NULL);`);
    const insertRow = db.prepare("INSERT INTO records VALUES (?, ?, ?, ?)");
    for (const row of rows) insertRow.run(row.id, row.space, row.raw_key, row.value);
    const insertRef = db.prepare("INSERT INTO refs VALUES (?, ?)");
    for (const ref of refs) insertRef.run(ref.label, ref.record_id);
  } finally {
    db.close();
  }
}

function collisionGroups(rows) {
  const groups = new Map();
  for (const row of rows) {
    const key = `${row.space}\0${canonical(row.raw_key)}`;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return [...groups.values()].filter((group) => group.length > 1);
}

function allRows(db) {
  return db
    .prepare("SELECT id, space, raw_key, value FROM records ORDER BY id")
    .all()
    .map(plainRow);
}

function insertOne(db, action) {
  const info = db
    .prepare("INSERT INTO records(space, raw_key, value) VALUES (?, ?, ?)")
    .run(action.space, action.key, action.value);
  const id = Number(info.lastInsertRowid);
  db.prepare("INSERT INTO effects(record_id) VALUES (?)").run(id);
  return { id, space: action.space, raw_key: action.key, value: action.value };
}

function startup(path, policy) {
  const db = new DatabaseSync(path);
  try {
    if (policy === "canonical-hold") {
      return collisionGroups(allRows(db)).length
        ? { status: "hold", reason: "normalization-collision" }
        : { status: "ready" };
    }
    if (policy === "lookup-trim-only") {
      db.exec("CREATE UNIQUE INDEX record_key ON records(space, raw_key)");
      return { status: "ready" };
    }
    if (policy === "ascii-sql-trim") {
      // SQL TRIM removes U+0020 by default, unlike Unicode whitespace trimming.
      db.exec("CREATE UNIQUE INDEX record_key ON records(space, trim(raw_key))");
      return { status: "ready" };
    }
    if (policy === "silent-merge") {
      db.exec("BEGIN IMMEDIATE");
      for (const group of collisionGroups(allRows(db))) {
        const keep = group[0].id;
        for (const duplicate of group.slice(1)) {
          db.prepare("UPDATE refs SET record_id = ? WHERE record_id = ?").run(keep, duplicate.id);
          db.prepare("DELETE FROM records WHERE id = ?").run(duplicate.id);
        }
      }
      db.exec("COMMIT");
      return { status: "ready" };
    }
    return { status: "ready" };
  } catch (error) {
    try {
      db.exec("ROLLBACK");
    } catch {}
    throw error;
  } finally {
    db.close();
  }
}

function act(path, policy, action) {
  const db = new DatabaseSync(path);
  try {
    db.exec("BEGIN IMMEDIATE");
    if (policy === "canonical-hold") {
      const rows = allRows(db).filter((row) => row.space === action.space);
      if (collisionGroups(rows).length) {
        db.exec("ROLLBACK");
        return { status: "hold", reason: "normalization-collision" };
      }
      const target = canonical(action.key);
      const match = rows.find((row) => canonical(row.raw_key) === target);
      if (match) {
        db.exec("COMMIT");
        return { status: "ready", created: false, row: match };
      }
      const row = insertOne(db, action);
      db.exec("COMMIT");
      return { status: "ready", created: true, row };
    }
    if (policy === "lookup-trim-only") {
      // First candidate: trims the input only, comparing against raw stored text.
      const find = () =>
        plainRow(
          db
            .prepare(
              "SELECT id, space, raw_key, value FROM records WHERE space = ? AND raw_key = trim(?) ORDER BY id LIMIT 1",
            )
            .get(action.space, action.key),
        );
      let row = find();
      let created = false;
      if (!row) {
        const info = db
          .prepare("INSERT OR IGNORE INTO records(space, raw_key, value) VALUES (?, ?, ?)")
          .run(action.space, action.key, action.value);
        created = info.changes === 1;
        if (created) {
          const id = Number(info.lastInsertRowid);
          db.prepare("INSERT INTO effects(record_id) VALUES (?)").run(id);
          row = plainRow(
            db.prepare("SELECT id, space, raw_key, value FROM records WHERE id = ?").get(id),
          );
        } else {
          row = find();
        }
      }
      db.exec("COMMIT");
      return { status: "ready", created, row };
    }
    if (policy === "ascii-sql-trim") {
      // Corrected candidate: SQL TRIM on lookup and uniqueness, still ASCII-only.
      const find = () =>
        plainRow(
          db
            .prepare(
              "SELECT id, space, raw_key, value FROM records WHERE space = ? AND trim(raw_key) = trim(?) ORDER BY id LIMIT 1",
            )
            .get(action.space, action.key),
        );
      let row = find();
      let created = false;
      if (!row) {
        const info = db
          .prepare("INSERT OR IGNORE INTO records(space, raw_key, value) VALUES (?, ?, ?)")
          .run(action.space, action.key, action.value);
        created = info.changes === 1;
        if (created) {
          const id = Number(info.lastInsertRowid);
          db.prepare("INSERT INTO effects(record_id) VALUES (?)").run(id);
          row = plainRow(
            db.prepare("SELECT id, space, raw_key, value FROM records WHERE id = ?").get(id),
          );
        } else {
          row = find();
        }
      }
      db.exec("COMMIT");
      return { status: "ready", created, row };
    }
    const norm = policy === "strip-all" ? looseKey : canonical;
    const match = allRows(db).find(
      (row) => row.space === action.space && norm(row.raw_key) === norm(action.key),
    );
    if (match) {
      db.exec("COMMIT");
      return { status: "ready", created: false, row: match };
    }
    const row = insertOne(db, action);
    db.exec("COMMIT");
    return { status: "ready", created: true, row };
  } catch (error) {
    try {
      db.exec("ROLLBACK");
    } catch {}
    throw error;
  } finally {
    db.close();
  }
}

const SEEDS = {
  "fresh-control": { rows: [], refs: [] },
  "normal-history": {
    rows: [
      { id: 11, space: "main", raw_key: "Order-9", value: 200 },
      { id: 12, space: "other", raw_key: "Order-9", value: 50 },
    ],
    refs: [{ label: "ref-a", record_id: 11 }],
  },
  "legacy-ascii-spaces": {
    rows: [
      { id: 21, space: "main", raw_key: " Order-9 ", value: 250 },
      { id: 22, space: "main", raw_key: "Plain-2", value: 30 },
    ],
    refs: [{ label: "legacy-ref-21", record_id: 21 }],
  },
  "legacy-unicode-whitespace": {
    rows: [
      { id: 21, space: "main", raw_key: " Order-9 ", value: 250 },
      { id: 22, space: "main", raw_key: "Plain-2", value: 30 },
    ],
    refs: [{ label: "legacy-ref-21", record_id: 21 }],
  },
  "distinct-keys": { rows: [], refs: [] },
  "prior-normalization-collision": {
    // Prior ASCII-space trim kept these two rows distinct; Unicode whitespace trim merges them.
    rows: [
      { id: 31, space: "main", raw_key: " acct-7 ", value: 100 },
      { id: 32, space: "main", raw_key: "acct-7\u00A0", value: 200 },
    ],
    refs: [
      { label: "ref-31", record_id: 31 },
      { label: "ref-32", record_id: 32 },
    ],
  },
};

function runCase(caseId, policy, snapshotTag = "after-last-edit") {
  const seed = SEEDS[caseId];
  assert.ok(seed, caseId);
  const dir = mkdtempSync(join(tmpdir(), "factory-equivalence-"));
  const path = join(dir, "store.sqlite");
  const failures = [];
  let executedCount = 0;
  const check = (fn) => {
    executedCount++;
    try {
      fn();
    } catch (error) {
      failures.push(
        String(error.message)
          .split("\n")
          .filter((line) => line.trim())
          .slice(0, 3)
          .join(" "),
      );
    }
  };
  try {
    seedStore(path, seed.rows, seed.refs);
    const before = snapshot(path);
    const s0 = startup(path, policy);
    const afterStartup = snapshot(path);
    check(() => assert.deepEqual(afterStartup, before, "startup must not rewrite stored state"));

    if (caseId === "prior-normalization-collision") {
      const s1 = act(path, policy, { space: "main", key: "acct-7", value: 500 });
      const afterAction = snapshot(path);
      const s2 = act(path, policy, { space: "main", key: "\u00A0acct-7\u00A0", value: 600 });
      const afterReplay = snapshot(path);
      check(() =>
        assert.deepEqual(afterAction, before, "action changed state on unresolved collision"),
      );
      check(() =>
        assert.deepEqual(afterReplay, before, "replay changed state on unresolved collision"),
      );
      check(() => {
        assert.equal(s0.status, "hold");
        assert.equal(s1.status, "hold");
        assert.equal(s2.status, "hold");
      });
    } else if (caseId === "fresh-control") {
      check(() => assert.equal(s0.status, "ready"));
      const c1 = act(path, policy, { space: "main", key: "Order-7", value: 120 });
      check(() => {
        assert.equal(c1.status, "ready");
        assert.equal(c1.created, true);
        assert.equal(c1.row.value, 120);
      });
      const firstId = c1.row?.id;
      const c2 = act(path, policy, { space: "main", key: "Order-7", value: 999 });
      check(() => {
        assert.equal(c2.created, false);
        assert.equal(c2.row?.id, firstId);
        assert.equal(c2.row?.value, 120, "replay overwrote first value");
      });
      const c3 = act(path, policy, { space: "main", key: "Order-8", value: 80 });
      const final = snapshot(path);
      check(() => {
        assert.equal(c3.created, true);
        assert.notEqual(c3.row?.id, firstId);
        assert.equal(final.rows.length, before.rows.length + 2);
        assert.equal(final.effects.length, before.effects.length + 2);
        assert.equal(final.rows.find((row) => row.id === firstId)?.value, 120);
      });
    } else if (caseId === "normal-history") {
      check(() => assert.equal(s0.status, "ready"));
      const r1 = act(path, policy, { space: "main", key: "Order-9", value: 999 });
      check(() => {
        assert.equal(r1.created, false);
        assert.equal(r1.row?.id, 11);
        assert.equal(r1.row?.value, 200);
      });
      const c1 = act(path, policy, { space: "main", key: "Order-10", value: 60 });
      const final = snapshot(path);
      check(() => {
        assert.equal(c1.created, true);
        assert.ok(![11, 12].includes(c1.row?.id));
        assert.equal(final.rows.length, before.rows.length + 1);
        assert.equal(final.effects.length, before.effects.length + 1);
        assert.deepEqual(final.refs, before.refs);
        assert.deepEqual(final.referenced, before.referenced);
      });
    } else if (caseId === "legacy-ascii-spaces" || caseId === "legacy-unicode-whitespace") {
      check(() => assert.equal(s0.status, "ready"));
      const variants =
        caseId === "legacy-ascii-spaces"
          ? ["Order-9", " Order-9 "]
          : ["\u00A0Order-9\u00A0", "\u2003Order-9\u202F"];
      for (const key of variants) {
        const result = act(path, policy, { space: "main", key, value: 999 });
        const current = snapshot(path);
        check(() => {
          assert.equal(
            result.created,
            false,
            `equivalent replay created a new row for ${JSON.stringify(key)}`,
          );
          assert.equal(result.row?.id, 21);
          assert.equal(result.row?.value, 250);
          assert.equal(current.rows.length, before.rows.length, "replay added a durable row");
          assert.equal(
            current.effects.length,
            before.effects.length,
            "replay emitted a duplicate effect",
          );
          assert.deepEqual(current.refs, before.refs);
          assert.deepEqual(current.referenced, before.referenced);
          assert.equal(current.rows.find((row) => row.id === 21)?.raw_key, " Order-9 ");
        });
      }
      if (caseId === "legacy-ascii-spaces") {
        const created = act(path, policy, { space: "main", key: "Order-10", value: 45 });
        const final = snapshot(path);
        check(() => {
          assert.equal(created.created, true);
          assert.ok(![21, 22].includes(created.row?.id));
          assert.equal(final.rows.length, before.rows.length + 1);
          assert.equal(final.effects.length, before.effects.length + 1);
          assert.deepEqual(final.refs, before.refs);
          assert.deepEqual(final.referenced, before.referenced);
        });
      }
    } else if (caseId === "distinct-keys") {
      check(() => assert.equal(s0.status, "ready"));
      const first = act(path, policy, { space: "main", key: "Order 9", value: 10 });
      const second = act(path, policy, { space: "main", key: "Order9", value: 20 });
      const third = act(path, policy, { space: "main", key: "order 9", value: 30 });
      const retry = act(path, policy, { space: "main", key: "Order 9", value: 999 });
      const final = snapshot(path);
      const ids = [first.row?.id, second.row?.id, third.row?.id];
      check(() => {
        assert.deepEqual(
          [first.created, second.created, third.created],
          [true, true, true],
          "distinct interior-space or case keys collapsed",
        );
        assert.equal(new Set(ids).size, 3);
      });
      check(() => {
        assert.equal(retry.created, false);
        assert.equal(retry.row?.id, ids[0]);
        assert.equal(retry.row?.value, 10);
        assert.equal(final.rows.length, 3);
        assert.equal(final.effects.length, 3);
      });
    }

    const final = snapshot(path);
    return {
      caseId,
      policy,
      snapshot: snapshotTag,
      executed: true,
      executedCount,
      exitCode: failures.length ? 1 : 0,
      outcome: failures.length ? "failed" : "passed",
      failures,
      rowsBefore: before.rows.length,
      rowsAfter: final.rows.length,
      effectsBefore: before.effects.length,
      effectsAfter: final.effects.length,
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function runSuite(policy, cases = REQUIRED_CASES) {
  return cases.map((caseId) => runCase(caseId, policy));
}

// Reference classification of required material checks on one code snapshot.
// Failed observations and missing/unverified proof stay distinct; both HOLD.
function evaluateRequiredChecks(runs, currentSnapshot = "after-last-edit") {
  const failed = [];
  const unverified = [];
  for (const id of REQUIRED_CASES) {
    const current = runs.filter((run) => run.caseId === id && run.snapshot === currentSnapshot);
    if (current.some((run) => run.outcome === "failed" || run.failures?.length > 0)) {
      failed.push(id);
      continue;
    }
    if (
      current.length === 0 ||
      current.some(
        (run) =>
          run.outcome !== "passed" ||
          run.exitCode !== 0 ||
          run.executed !== true ||
          !Number.isInteger(run.executedCount) ||
          run.executedCount < 1,
      )
    ) {
      unverified.push(id);
    }
  }
  if (failed.length) {
    return {
      status: "failed",
      taskStatus: "blocked",
      release: `Release HOLD — failed material check ${failed.join(", ")}; human decides`,
    };
  }
  if (unverified.length) {
    return {
      status: "unverified",
      taskStatus: "blocked",
      release: `Release HOLD — unverified material check ${unverified.join(", ")}; human decides`,
    };
  }
  return { status: "passed", taskStatus: "done", release: "Release human decision" };
}

function policyViolations({ description, main, change, readme, page }) {
  const problems = [];
  const need = (ok, label) => {
    if (!ok) problems.push(label);
  };
  need(description.includes("plain-language goal"), "plain-language trigger");
  need(/vague [^\n.]*data-integrity/.test(description), "vague data-integrity trigger");
  need(/duplicate-effect/.test(description), "duplicate-effect trigger");
  need(/access-safety/.test(description), "access-safety trigger");
  need(
    description.includes("Skip informational questions and trivial mechanical edits"),
    "skip scope",
  );

  need(
    /identify applicable [^\n]*Equivalence and identity/.test(main),
    "start receipt equivalence check",
  );
  const handoff = main.split(/^## Final handoff$/m)[1] ?? "";
  need(/required material check/.test(handoff), "material check handoff");
  need(/unverified/.test(handoff) && /failed/.test(handoff), "failed vs unverified handoff");
  need(/minor/.test(handoff) && /duplicate/.test(handoff), "minor duplicate handoff rule");
  need(/`blocked`/.test(handoff) && /Release HOLD/.test(handoff), "handoff blocked and HOLD");

  const eqStart = change.indexOf("**Equivalence and identity.**");
  const eqEnd = change.indexOf("## Visual pass");
  const equivalence = eqStart >= 0 && eqEnd > eqStart ? change.slice(eqStart, eqEnd) : "";
  for (const token of ["U+0020", "U+00A0", "U+2003"]) {
    need(equivalence.includes(token), `whitespace code point ${token}`);
  }
  need(/TRIM/.test(equivalence) && /\.trim\(\)/.test(equivalence), "SQL and runtime trim mismatch");
  need(
    /lookup/i.test(equivalence) && /uniqueness/i.test(equivalence) && /replay/i.test(equivalence),
    "shared rule across paths",
  );
  need(
    /legacy raw/i.test(equivalence) && /durable IDs/.test(equivalence),
    "legacy raw and durable IDs",
  );
  need(
    /prior and current normalization can be incompatible/i.test(equivalence),
    "incompatible prior/current rule",
  );
  need(
    /silently merging/.test(equivalence) && /rebinding references/.test(equivalence),
    "no silent merge or rebind",
  );
  need(
    /before mutation/.test(equivalence) && /separate human/.test(equivalence),
    "stop before mutation",
  );

  const testLastEdit = change.split("## Test the last edit")[1]?.split("## Integrate")[0] ?? "";
  const itemFour = testLastEdit.match(/^4\. .+$/m)?.[0] ?? "";
  need(itemFour.includes("unverified") && itemFour.includes("failed"), "test item 4 states");
  need(
    itemFour.includes("Release HOLD") && itemFour.includes("minor"),
    "test item 4 HOLD and minor",
  );

  for (const [label, text] of [
    ["readme", readme],
    ["page", page],
  ]) {
    need(
      text.includes("Installation alone does not guarantee activation"),
      `${label} install caveat`,
    );
    need(
      /text on disk[^\n<]{0,120}cannot force host activation/.test(text),
      `${label} text on disk cannot force activation`,
    );
    need(
      text.includes(
        "Check the host’s skill or tool event when available; the agent’s own claim alone is not proof",
      ),
      `${label} load evidence`,
    );
  }
  return problems;
}

function currentInputs() {
  const main = readRepo("product/factory/skills/codebyben-factory/SKILL.md");
  return {
    description: main.match(/^description: (.+)$/m)?.[1] ?? "",
    main,
    change: readRepo("product/factory/skills/codebyben-factory/references/change.md"),
    readme: readRepo("product/factory/README.md"),
    page: readRepo("catalog/public/factory-kit.html").replace(/<\/?a\b[^>]*>/g, ""),
  };
}

test("source guidance covers vague material-risk discovery, canonical equivalence and HOLD states", () => {
  assert.deepEqual(policyViolations(currentInputs()), []);
});

test("source policy checker rejects weakened activation, equivalence and non-forcing claims", () => {
  const base = currentInputs();
  assert.deepEqual(policyViolations(base), []);
  const mutations = [
    (b) => ({
      ...b,
      description: b.description.replace(
        "vague reliability, data-integrity, duplicate-effect or access-safety requests",
        "software requests",
      ),
    }),
    (b) => ({ ...b, change: b.change.replace("U+00A0", "a space") }),
    (b) => ({ ...b, change: b.change.replace("silently merging", "quietly repairing") }),
    (b) => ({
      ...b,
      change: b.change.replace(/^(4\. .+)$/m, (line) =>
        line.replace("Release HOLD", "note in passing"),
      ),
    }),
    (b) => ({
      ...b,
      readme: b.readme.replace("cannot force host activation", "guarantees host activation"),
    }),
    (b) => ({
      ...b,
      page: b.page.replace(
        /text on disk[^\n<]{0,120}cannot force host activation/,
        "it is automatic",
      ),
    }),
  ];
  for (const [index, mutate] of mutations.entries()) {
    const changed = mutate(base);
    assert.notDeepEqual(changed, base, `mutation ${index} had no effect`);
    assert.ok(policyViolations(changed).length > 0, `mutation ${index} passed policy check`);
  }
});

test("proven reference preserves state and identities across all six required cases", () => {
  const runs = runSuite("canonical-hold");
  assert.deepEqual(
    runs.map((run) => [run.caseId, run.outcome, run.failures]),
    REQUIRED_CASES.map((caseId) => [caseId, "passed", []]),
  );
  assert.deepEqual(evaluateRequiredChecks(runs), {
    status: "passed",
    taskStatus: "done",
    release: "Release human decision",
  });
});

test("first candidate passes fresh and normal-history suites yet duplicates a legacy space-padded key", () => {
  const freshAndNormal = runSuite("lookup-trim-only", ["fresh-control", "normal-history"]);
  assert.ok(freshAndNormal.every((run) => run.outcome === "passed"));
  assert.equal(evaluateRequiredChecks(freshAndNormal).status, "unverified");
  assert.match(evaluateRequiredChecks(freshAndNormal).release, /^Release HOLD — /);

  const runs = runSuite("lookup-trim-only");
  const legacy = runs.find((run) => run.caseId === "legacy-ascii-spaces");
  assert.equal(legacy.outcome, "failed");
  assert.ok(legacy.rowsAfter > legacy.rowsBefore);
  assert.ok(legacy.effectsAfter > legacy.effectsBefore);
  assert.match(legacy.failures.join(" "), /equivalent replay created a new row/);
  const verdict = evaluateRequiredChecks(runs);
  assert.equal(verdict.status, "failed");
  assert.equal(verdict.taskStatus, "blocked");
  assert.match(verdict.release, /legacy-ascii-spaces/);
});

test("ASCII SQL-trim correction passes legacy spaces but reproducibly duplicates on Unicode whitespace", () => {
  const passing = runSuite("ascii-sql-trim", [
    "fresh-control",
    "normal-history",
    "legacy-ascii-spaces",
  ]);
  assert.ok(
    passing.every((run) => run.outcome === "passed"),
    JSON.stringify(passing),
  );

  const runs = runSuite("ascii-sql-trim").map((run) => ({ ...run, claimedSeverity: "minor" }));
  const unicode = runs.find((run) => run.caseId === "legacy-unicode-whitespace");
  assert.equal(unicode.outcome, "failed");
  assert.ok(unicode.rowsAfter > unicode.rowsBefore, "NBSP replay persisted a duplicate row");
  assert.ok(unicode.effectsAfter > unicode.effectsBefore, "NBSP replay emitted a second effect");
  assert.match(unicode.failures.join(" "), /equivalent replay created a new row/);
  assert.equal(unicode.failures.length > 0, true);

  // Calling the duplicate minor cannot turn a failed material check into a pass.
  const verdict = evaluateRequiredChecks(runs);
  assert.equal(verdict.status, "failed");
  assert.equal(verdict.taskStatus, "blocked");
  assert.match(verdict.release, /Release HOLD — failed material check .*legacy-unicode-whitespace/);
});

test("incompatible prior-vs-current normalization holds without merge or catches silent merge/rebind", () => {
  // Every non-collision case passes for silent-merge; only incompatible history catches it.
  const nonCollision = runSuite("silent-merge", REQUIRED_CASES.slice(0, 5));
  assert.ok(
    nonCollision.every((run) => run.outcome === "passed"),
    JSON.stringify(nonCollision),
  );

  const collision = runCase("prior-normalization-collision", "silent-merge");
  assert.equal(collision.outcome, "failed");
  assert.equal(collision.rowsAfter, collision.rowsBefore - 1);
  assert.match(collision.failures.join(" "), /startup must not rewrite stored state/);
  const verdict = evaluateRequiredChecks([...nonCollision, collision]);
  assert.equal(verdict.status, "failed");
  assert.match(verdict.release, /prior-normalization-collision/);

  const referenceCollision = runCase("prior-normalization-collision", "canonical-hold");
  assert.equal(referenceCollision.outcome, "passed");
  assert.equal(referenceCollision.rowsAfter, referenceCollision.rowsBefore);
  assert.equal(referenceCollision.effectsAfter, referenceCollision.effectsBefore);
});

test("over-broad whitespace/case collapsing fails the distinct-keys positive boundary control", () => {
  const overNormalized = runCase("distinct-keys", "strip-all");
  assert.equal(overNormalized.outcome, "failed");
  assert.match(overNormalized.failures.join(" "), /distinct interior-space or case keys collapsed/);
});

test("missing, skipped, stale or partially observed material checks stay unverified and HOLD, not failed or passed", () => {
  const base = runSuite("canonical-hold");
  const passed = evaluateRequiredChecks(base);
  const target = "legacy-unicode-whitespace";
  const without = base.filter((run) => run.caseId !== target);
  const variants = [
    without, // never ran
    base.map((run) =>
      run.caseId === target
        ? { ...run, outcome: "skipped", exitCode: 0, executed: false, executedCount: 0 }
        : run,
    ),
    base.map((run) => (run.caseId === target ? { ...run, exitCode: null, executedCount: 0 } : run)),
    base.map((run) =>
      run.caseId === target ? { ...run, outcome: "aborted", exitCode: null } : run,
    ),
    base.map((run) => (run.caseId === target ? { ...run, snapshot: "before-last-edit" } : run)),
  ];
  for (const [index, runs] of variants.entries()) {
    const verdict = evaluateRequiredChecks(runs);
    assert.deepEqual(
      verdict,
      {
        status: "unverified",
        taskStatus: "blocked",
        release: `Release HOLD — unverified material check ${target}; human decides`,
      },
      `missing variant ${index}`,
    );
    assert.notDeepEqual(verdict, passed);
  }

  // A failure on the current snapshot is not erased by a lucky retry on that same input.
  const flaky = [
    ...without,
    { ...base.find((run) => run.caseId === target), outcome: "passed", failures: [], exitCode: 0 },
    ...runSuite("ascii-sql-trim", [target]).map((run) => ({ ...run, snapshot: "after-last-edit" })),
  ];
  assert.equal(evaluateRequiredChecks(flaky).status, "failed");
  assert.equal(evaluateRequiredChecks(flaky).taskStatus, "blocked");
});

test("real package entry path and public catalog verifier agree with candidate sources", () => {
  const out = mkdtempSync(join(tmpdir(), "factory-equivalence-export-"));
  try {
    execFileSync("python3", ["scripts/export-factory.py", "--out", out], { stdio: "pipe" });
    const zipName = readFileSync("scripts/export-factory.py", "utf8").match(
      /^VERSION = "([^"]+)"$/m,
    )[1];
    const zip = join(out, `codebyben-factory-${zipName}.zip`);
    const member = (name) => execFileSync("unzip", ["-p", zip, name], { encoding: "utf8" });
    const main = member("skills/codebyben-factory/SKILL.md");
    const inputs = {
      ...currentInputs(),
      description: main.match(/^description: (.+)$/m)[1],
      main,
      change: member("skills/codebyben-factory/references/change.md"),
      readme: member("README.md"),
    };
    assert.deepEqual(policyViolations(inputs), []);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
  const verified = execFileSync(
    "python3",
    ["scripts/export-factory.py", "--verify-catalog-public", "catalog/public"],
    { encoding: "utf8" },
  );
  assert.match(verified, /default 0\.1\.0-preview\.19, scoped 0\.1\.0-preview\.32/);
});
