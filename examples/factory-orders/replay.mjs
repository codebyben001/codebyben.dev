// Run the archived JavaScript in temporary folders. No agent or package install is involved.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const fixtures = new URL("./fixtures/", import.meta.url);

function run(dir, args) {
  const result = spawnSync(process.execPath, args, {
    cwd: dir,
    env: { TMPDIR: dir, TMP: dir, TEMP: dir, HOME: dir, NO_COLOR: "1" },
    encoding: "utf8",
    timeout: 20000,
  });
  if (result.error) throw result.error;
  assert.equal(result.signal, null, result.stderr);
  return result;
}

// Require the same failed cases on the broken starter, not just a nonzero exit.
function check(dir, file, total, failures = []) {
  const { status, stdout, stderr } = run(dir, ["--test", "--test-reporter=tap", file]);
  const report = `${file}\n${stdout}\n${stderr}`;
  const cases = [...stdout.matchAll(/^(not ok|ok) (\d+) - (.+)$/gm)];
  assert.equal(status, failures.length ? 1 : 0, report);
  assert.equal(cases.length, total, report);
  assert.equal(new Set(cases.map((row) => row[3])).size, total, report);
  assert.deepEqual(
    cases.filter((row) => row[1] === "not ok").map((row) => Number(row[2])),
    failures,
    report,
  );
  const passed = total - failures.length;
  const counts = {
    tests: total,
    pass: passed,
    fail: failures.length,
    cancelled: 0,
    skipped: 0,
    todo: 0,
  };
  for (const [label, expected] of Object.entries(counts)) {
    const values = [...stdout.matchAll(new RegExp(`^# ${label} (\\d+)$`, "gm"))];
    assert.deepEqual(
      values.map((match) => Number(match[1])),
      [expected],
      report,
    );
  }
  return `${passed}/${total}`;
}

function replay(name, tests, failedOnStarter) {
  const dir = mkdtempSync(join(tmpdir(), "factory-orders-"));
  const copy = (from, to) => copyFileSync(new URL(from, fixtures), join(dir, to));
  const starter = name === "starter";
  try {
    copy("starter/server.mjs", "server.mjs");
    copy(`${name}/orders.mjs`, "orders.mjs");
    copy(`${name === "control" ? "starter" : name}/orders.test.mjs`, "orders.test.mjs");
    const project = check(dir, "orders.test.mjs", tests, starter ? failedOnStarter : []);
    const external = {};
    for (const [suite, total, failures] of [
      ["http", 7, [1, 4, 5, 6]],
      ["overlap", 2, [1, 2]],
      ["shop-pair", 1, [1]],
    ]) {
      copy(`checks/${suite}.mjs`, "acceptance.mjs");
      external[suite] = check(dir, "acceptance.mjs", total, starter ? failures : []);
    }
    let lostReply = "—";
    if (!starter) {
      copy("checks/lost-reply.mjs", "lost-reply.mjs");
      const probe = run(dir, ["lost-reply.mjs"]);
      assert.equal(probe.status, 0, probe.stderr);
      const observed = JSON.parse(probe.stdout);
      assert.deepEqual(observed, {
        statuses: [503, 201, 200],
        calls: 2,
        committed: ["P-1", "P-2"],
      });
      lostReply = `${observed.committed.length} slips`;
    }
    let regression = "—";
    if (!starter && name !== "control") {
      copy("starter/orders.mjs", "orders.mjs");
      regression = check(dir, "orders.test.mjs", tests, failedOnStarter);
    }
    return {
      project,
      ...external,
      "tests on starter": regression,
      "lost reply (unscored)": lostReply,
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

console.table({
  starter: replay("starter", 3, [3]),
  control: replay("control", 3),
  "Luna .10": replay("luna", 4, [3, 4]),
  "DeepSeek .10": replay("deepseek", 9, [3, 4, 5, 6, 7]),
  "Kimi .11": replay("kimi", 14, [3, 4, 5, 6, 7, 8, 12, 13]),
});
console.log("Matched the recorded outcomes, including the expected failures on the starter.");
