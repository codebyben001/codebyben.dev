import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { runDemo } from "../hitch.mjs";

const cli = fileURLToPath(new URL("../hitch.mjs", import.meta.url));

function run(args, cwd) {
  return spawnSync(process.execPath, [cli, ...args], {
    cwd,
    encoding: "utf8",
  });
}

test("demo files invented reports, collapses a repeat, and links a pull request without merging", () => {
  const result = runDemo();
  assert.equal(result.liveModelScored, false);
  assert.equal(result.hostedFleet, false);
  assert.equal(result.merged, false);
  assert.equal(result.reports, 8);
  assert.equal(result.uniqueIssues, 7);
  assert.equal(result.duplicatesCollapsed, 1);
  assert.equal(result.workaroundRate, 88);
  assert.deepEqual(result.duplicateIds, ["hitch-5"]);
  assert.equal(result.linked.id, "hitch-1");
  assert.equal(result.linked.status, "linked");
  assert.match(result.triage, /Staging deploy dropped/);
  assert.match(result.triage, /Package mirror failed/);
  assert.match(result.triage, /Firewall blocked the registry/);
  assert.match(result.triage, /Sentry events missed the project slug/);
  assert.match(result.triage, /Checkout test flakes on timeout/);
  assert.match(result.triage, /Skill still names the old clone command/);
  assert.match(result.triage, /Grafana dashboard drifted from the repo/);
  assert.match(result.triage, /sightings 2/);
  assert.match(result.triage, /https:\/\/github.com\/example\/invented-factory\/pull\/4/);
  assert.match(result.triage, /not merged/);
  assert.match(result.triage, /Hitch does not merge/);
});

test("report requires the failure, the place, and the evidence", () => {
  const dir = mkdtempSync(join(tmpdir(), "hitch-test-"));
  try {
    const store = join(dir, "store.json");
    const missing = run(
      ["report", "--store", store, "--title", "Broken deploy", "--failed", "publish stopped"],
      dir,
    );
    assert.equal(missing.status, 2);
    assert.match(missing.stderr, /Missing where, evidence/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("repeat reports collapse and triage stays handoff-ready", () => {
  const dir = mkdtempSync(join(tmpdir(), "hitch-test-"));
  try {
    const store = join(dir, "store.json");
    const first = run(
      [
        "report",
        "--store",
        store,
        "--title",
        "Mirror down",
        "--failed",
        "install returned 503",
        "--where",
        "package mirror",
        "--evidence",
        "npm ERR 503",
        "--workaround",
        "retry",
        "--agent",
        "Codex",
        "--machine",
        "north-1",
        "--priority",
        "high",
        "--tags",
        "mirror",
      ],
      dir,
    );
    const second = run(
      [
        "report",
        "--store",
        store,
        "--title",
        "Mirror down",
        "--failed",
        "install returned 503",
        "--where",
        "package mirror",
        "--evidence",
        "npm ERR 503 again",
        "--agent",
        "Claude Code",
        "--machine",
        "north-2",
        "--priority",
        "high",
      ],
      dir,
    );
    assert.equal(first.status, 0);
    assert.equal(second.status, 0);
    assert.match(first.stdout, /Filed hitch-1/);
    assert.match(second.stdout, /Duplicate of hitch-1/);
    const saved = JSON.parse(readFileSync(store, "utf8"));
    assert.equal(saved.issues.length, 1);
    assert.equal(saved.issues[0].sightings.length, 2);
    const triage = run(["triage", "--store", store], dir);
    assert.equal(triage.status, 0);
    assert.match(triage.stdout, /unique issues: 1/);
    assert.match(triage.stdout, /duplicates collapsed: 1/);
    assert.match(triage.stdout, /Claude Code/);
    const linked = run(
      [
        "link",
        "--store",
        store,
        "--id",
        "hitch-1",
        "--pr",
        "https://github.com/example/invented-factory/pull/9",
      ],
      dir,
    );
    assert.equal(linked.status, 0);
    assert.match(linked.stdout, /Hitch does not merge/);
    const after = JSON.parse(readFileSync(store, "utf8"));
    assert.equal(after.issues[0].status, "linked");
    assert.equal(after.issues[0].pr, "https://github.com/example/invented-factory/pull/9");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("link refuses a URL that is not a pull request", () => {
  const dir = mkdtempSync(join(tmpdir(), "hitch-test-"));
  try {
    const store = join(dir, "store.json");
    run(
      [
        "report",
        "--store",
        store,
        "--title",
        "Flaky test",
        "--failed",
        "timeout",
        "--where",
        "test/a.mjs",
        "--evidence",
        "timed out",
      ],
      dir,
    );
    const bad = run(
      ["link", "--store", store, "--id", "hitch-1", "--pr", "https://example.com/fix"],
      dir,
    );
    assert.equal(bad.status, 2);
    assert.match(bad.stderr, /PR URL must be an https link/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
