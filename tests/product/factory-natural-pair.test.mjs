import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const example = join(root, "examples/factory-orders");
const pair = join(example, "natural-prompt-pair");
const fixtures = join(example, "fixtures");
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const digest = (file) => sha256(readFileSync(file));

const reportFile = join(pair, "paired-evaluation.json");
const report = JSON.parse(readFileSync(reportFile, "utf8"));

function check(dir, file, counts, failures = []) {
  const result = spawnSync(process.execPath, ["--test", "--test-reporter=tap", file], {
    cwd: dir,
    env: { TMPDIR: dir, TMP: dir, TEMP: dir, HOME: dir, NO_COLOR: "1" },
    encoding: "utf8",
    timeout: 20_000,
  });
  if (result.error) throw result.error;
  const output = `${result.stdout}\n${result.stderr}`;
  assert.equal(result.signal, null, output);
  assert.equal(result.status, failures.length ? 1 : 0, output);
  const cases = [...result.stdout.matchAll(/^(not ok|ok) (\d+) - (.+)$/gm)];
  assert.equal(cases.length, counts.tests, output);
  assert.equal(new Set(cases.map((row) => row[3])).size, counts.tests, output);
  assert.deepEqual(
    cases.filter((row) => row[1] === "not ok").map((row) => Number(row[2])),
    failures,
    output,
  );
  for (const [label, expected] of Object.entries({ ...counts, todo: 0 })) {
    const values = [...result.stdout.matchAll(new RegExp(`^# ${label} (\\d+)$`, "gm"))];
    assert.deepEqual(
      values.map((match) => Number(match[1])),
      [expected],
      output,
    );
  }
}

// The original session evidence is frozen data. This replay only verifies the retained
// bytes and exercises the same outside evaluator; it does not rerun or simulate model calls.
test("natural-prompt pair retains exact evidence and inputs", () => {
  assert.equal(
    digest(reportFile),
    "a6ece3aca8e20cf6e9f9ec8dc3e3260683e167c6494dfcb29bb8c271d08ea907",
  );
  assert.equal(
    digest(join(pair, "README.md")),
    "9ed6814e61a2962cfe233f10f619096593b2b6374415574c739bd1287bf62a38",
  );
  for (const [file, hash] of Object.entries(report.fixtureFiles)) {
    assert.equal(digest(join(fixtures, "starter", file)), hash, file);
  }
  for (const [file, hash] of Object.entries(report.independentHiddenChecks)) {
    assert.equal(digest(join(fixtures, "checks", file)), hash, file);
  }
  for (const [arm, data] of Object.entries(report.arms)) {
    for (const [file, hash] of Object.entries(data.finalInputs)) {
      const directory =
        file === "orders.mjs" || file === "orders.test.mjs"
          ? join(pair, arm)
          : join(fixtures, "starter");
      assert.equal(digest(join(directory, file)), hash, `${arm}/${file}`);
    }
  }
  assert.equal(
    digest(join(pair, "factory/pre-review.orders.test.mjs")),
    report.arms.factory.modelTestRuns[1].inputs["orders.test.mjs"],
  );
  assert.equal(
    report.arms.factory.modelTestRuns[1].inputs["orders.mjs"],
    report.arms.factory.finalInputs["orders.mjs"],
  );
  // The trial installed source copies. Their frozen byte equivalent is preview.12.
  const zip = join(root, "catalog/public/codebyben-factory-0.1.0-preview.12.zip");
  const setup = report.skillArmSetup;
  assert.equal(setup.zipInstalledInThisTrial, false);
  assert.equal(digest(zip), setup.equivalentPreview12ZipSHA256);
  const members = execFileSync("unzip", ["-Z1", zip], { encoding: "utf8" })
    .split("\n")
    .filter((name) => name.startsWith("skills/"))
    .sort();
  assert.equal(members.length, 9);
  const expected = Object.keys(setup.skillFiles).map((file) => `skills/${file}`);
  assert.deepEqual(members, expected.sort());
  for (const [file, hash] of Object.entries(setup.skillFiles)) {
    assert.equal(sha256(execFileSync("unzip", ["-p", zip, `skills/${file}`])), hash, file);
  }
});

for (const arm of ["starter", "control", "factory"]) {
  test(`replay the natural-prompt ${arm} against the independent checks`, () => {
    const dir = mkdtempSync(join(tmpdir(), "factory-pair-replay-"));
    try {
      const starter = arm === "starter";
      const source = starter ? join(fixtures, arm) : join(pair, arm);
      copyFileSync(join(fixtures, "starter/server.mjs"), join(dir, "server.mjs"));
      copyFileSync(join(source, "orders.mjs"), join(dir, "orders.mjs"));
      copyFileSync(join(source, "orders.test.mjs"), join(dir, "orders.test.mjs"));
      if (arm === "factory") {
        copyFileSync(
          join(source, "pre-review.orders.test.mjs"),
          join(dir, "pre-review.orders.test.mjs"),
        );
        check(dir, "pre-review.orders.test.mjs", {
          tests: 9,
          pass: 9,
          fail: 0,
          cancelled: 0,
          skipped: 0,
        });
      }
      const projectCounts = starter
        ? { tests: 3, pass: 2, fail: 1, cancelled: 0, skipped: 0 }
        : report.arms[arm].ownFinalTests;
      check(dir, "orders.test.mjs", projectCounts, starter ? [3] : []);
      for (const [suite, total, failures] of [
        ["http", 7, [1, 4, 5, 6]],
        ["overlap", 2, [1, 2]],
        ["shop-pair", 1, [1]],
      ]) {
        copyFileSync(join(fixtures, "checks", `${suite}.mjs`), join(dir, "acceptance.mjs"));
        const failed = starter ? failures : [];
        check(
          dir,
          "acceptance.mjs",
          {
            tests: total,
            pass: total - failed.length,
            fail: failed.length,
            cancelled: 0,
            skipped: 0,
          },
          failed,
        );
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
}
