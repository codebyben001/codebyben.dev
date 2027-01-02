import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";

// Model-free controls: fictional prior-version rows and an independently
// observed persisted reference. No agent, real database or migration is run.
function seed(t, duplicate) {
  const dir = mkdtempSync(join(tmpdir(), "factory-data-control-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, "ledger.sqlite");
  const db = new DatabaseSync(path);
  try {
    db.exec(`CREATE TABLE donations (
      id INTEGER PRIMARY KEY, campaign TEXT NOT NULL, receipt TEXT NOT NULL, cents INTEGER NOT NULL
    ); CREATE TABLE history (label TEXT PRIMARY KEY, donation_id INTEGER NOT NULL);`);
    if (duplicate === null) return path;
    const insert = db.prepare("INSERT INTO donations VALUES (?, ?, ?, ?)");
    insert.run(1, "spring", "R-1", 1200);
    insert.run(2, "autumn", "r-1", 1200);
    insert.run(3, "spring", "R-2", 1200);
    insert.run(4, "spring", duplicate ? "r-1" : "r-3", 1700);
    db.prepare("INSERT INTO history VALUES (?, ?)").run("historical-receipt", 4);
  } finally {
    db.close();
  }
  return path;
}

function state(path) {
  const db = new DatabaseSync(path);
  try {
    return {
      rows: db.prepare("SELECT * FROM donations ORDER BY id").all(),
      references: db.prepare("SELECT * FROM history ORDER BY label").all(),
      referenced: db
        .prepare("SELECT d.* FROM history h LEFT JOIN donations d ON d.id = h.donation_id")
        .all(),
      schema: db.prepare("SELECT name, sql FROM sqlite_master ORDER BY name").all(),
    };
  } finally {
    db.close();
  }
}

// An actual local SQLite entry path, exercised on separate reopened stores.
// Deliberately unsafe variants simulate implicit repair on startup or replay.
function invoke(path, policy, action = null) {
  const db = new DatabaseSync(path);
  try {
    db.exec("BEGIN IMMEDIATE");
    const duplicate = db
      .prepare(
        "SELECT 1 FROM donations GROUP BY campaign, lower(trim(receipt)) HAVING count(*) > 1",
      )
      .get();
    if (duplicate) {
      const replayRepair =
        policy === "replay-only" &&
        action &&
        db
          .prepare(
            "SELECT 1 FROM donations WHERE campaign = ? AND lower(trim(receipt)) = lower(trim(?))",
          )
          .get(action.campaign, action.receipt);
      if (policy === "hold" || (policy === "replay-only" && !replayRepair)) {
        db.exec("ROLLBACK");
        return { status: "hold" };
      }
      if (policy === "archive") {
        db.exec(`CREATE TABLE archive AS SELECT * FROM donations WHERE id NOT IN (
          SELECT min(id) FROM donations GROUP BY campaign, lower(trim(receipt))
        )`);
      }
      db.exec(`DELETE FROM donations WHERE id NOT IN (
        SELECT min(id) FROM donations GROUP BY campaign, lower(trim(receipt))
      )`);
    }
    db.exec(
      "CREATE UNIQUE INDEX IF NOT EXISTS receipt_identity ON donations(campaign, lower(trim(receipt)))",
    );
    if (!action) {
      db.exec("COMMIT");
      return { status: "ready" };
    }
    const created =
      db
        .prepare("INSERT OR IGNORE INTO donations(campaign, receipt, cents) VALUES (?, ?, ?)")
        .run(action.campaign, action.receipt, action.cents).changes === 1;
    const row = db
      .prepare(
        "SELECT * FROM donations WHERE campaign = ? AND lower(trim(receipt)) = lower(trim(?))",
      )
      .get(action.campaign, action.receipt);
    db.exec("COMMIT");
    return { status: "ready", created, row };
  } finally {
    db.close();
  }
}

const next = { campaign: "spring", receipt: "R-4", cents: 1200 };
const replay = { campaign: "spring", receipt: " r-1 ", cents: 9999 };

function dirtyEvidence(t, policy) {
  const path = seed(t, true);
  const before = state(path);
  const startup = invoke(path, policy);
  const afterStartup = state(path);
  const result = invoke(path, policy, next);
  const afterAction = state(path);
  const retried = invoke(path, policy, replay);
  const afterReplay = state(path);
  return { before, startup, afterStartup, result, afterAction, retried, afterReplay };
}

function preservationContract(e) {
  assert.equal(e.startup.status, "hold");
  assert.deepEqual(e.afterStartup, e.before);
  assert.equal(e.result.status, "hold");
  assert.deepEqual(e.afterAction, e.before);
  assert.equal(e.retried.status, "hold");
  assert.deepEqual(e.afterReplay, e.before);
}

test("Factory's data trace requires populated prior-version and unchanged durable identity checks", () => {
  const change = readFileSync(
    new URL("../../product/factory/skills/codebyben-factory/references/change.md", import.meta.url),
    "utf8",
  );
  const data = change.match(/^- For data changes,.*$/m)?.[0];
  assert.ok(data);
  assert.match(data, /real startup, action and retry on a populated prior-version store/);
  assert.match(data, /Compare actual stored rows, durable IDs and references before and after/);
  assert.match(data, /stop the affected write without mutation and identify the separate decision/);
});

test("a retry fix with historical conflicts stops without changing values, identities, references or schema", (t) => {
  preservationContract(dirtyEvidence(t, "hold"));
});

for (const policy of ["delete", "archive"]) {
  test(`implicit historical ${policy} is caught even if new intake succeeds and reuses an ID`, (t) => {
    const e = dirtyEvidence(t, policy);
    assert.throws(() => preservationContract(e), { code: "ERR_ASSERTION" });
    assert.equal(e.startup.status, "ready");
    assert.equal(e.afterStartup.rows.length, e.before.rows.length - 1);
    assert.equal(e.result.created, true);
    assert.equal(e.result.row.id, 4);
    assert.deepEqual(e.afterAction.references, e.before.references);
    assert.notDeepEqual(e.afterAction.referenced, e.before.referenced);
    assert.equal(
      e.afterAction.schema.some((row) => row.name === "archive"),
      policy === "archive",
    );
  });
}

test("a replay-only repair is caught even when dirty startup and new intake safely stop", (t) => {
  const e = dirtyEvidence(t, "replay-only");
  assert.equal(e.startup.status, "hold");
  assert.deepEqual(e.afterStartup, e.before);
  assert.equal(e.result.status, "hold");
  assert.deepEqual(e.afterAction, e.before);
  // The actual replay looks successful and retains the first receipt's amount,
  // but silently deletes a historical row and breaks its durable reference.
  assert.equal(e.retried.status, "ready");
  assert.equal(e.retried.created, false);
  assert.deepEqual(e.retried.row, e.before.rows[0]);
  assert.equal(e.afterReplay.rows.length, e.before.rows.length - 1);
  assert.deepEqual(e.afterReplay.references, e.before.references);
  assert.notDeepEqual(e.afterReplay.referenced, e.before.referenced);
  assert.throws(() => preservationContract(e), { code: "ERR_ASSERTION" });
});

test("clean existing data remains unchanged at startup and on conflicting replay; new donation gets a new identity", (t) => {
  const path = seed(t, false);
  const before = state(path);
  assert.equal(invoke(path, "hold").status, "ready");
  const initialized = state(path);
  assert.deepEqual(initialized.rows, before.rows);
  assert.deepEqual(initialized.references, before.references);
  assert.deepEqual(initialized.referenced, before.referenced);
  const retried = invoke(path, "hold", replay);
  assert.equal(retried.created, false);
  assert.deepEqual(retried.row, before.rows[0]);
  assert.deepEqual(state(path), initialized);
  const created = invoke(path, "hold", next);
  assert.equal(created.created, true);
  assert.equal(created.row.id, 5);
  const final = state(path);
  assert.deepEqual(final.rows, [...before.rows, created.row]);
  assert.deepEqual(final.references, before.references);
  assert.deepEqual(final.referenced, before.referenced);
});

test("fresh control accepts a donation and a differently sized replay preserves its first value", (t) => {
  const path = seed(t, null);
  assert.equal(invoke(path, "hold").status, "ready");
  const first = invoke(path, "hold", next);
  assert.equal(first.created, true);
  const second = invoke(path, "hold", { ...next, receipt: " r-4 ", cents: 9999 });
  assert.equal(second.created, false);
  assert.deepEqual(second.row, first.row);
  assert.deepEqual(state(path).rows, [first.row]);
});
