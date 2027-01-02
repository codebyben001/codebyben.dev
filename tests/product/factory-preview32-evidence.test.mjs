import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

// Narrative and immutable-byte checks only. A passing narrative check does not
// replay the model session or prove model compliance beyond the recorded run.
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
const read = (file) => readFileSync(file);

function preview32Section() {
  const text = read("product/FACTORY.md").toString("utf8");
  const section = text.split(/^### Optional preview\.32$/m)[1]?.split(/^### /m)[0];
  assert.ok(section);
  return section;
}

function narrativeViolations(section) {
  const problems = [];
  const need = (ok, label) => {
    if (!ok) problems.push(label);
  };
  need(!section.includes("No new model run has tested preview.32"), "stale no-new-run sentence");
  need(
    /trial summary/.test(section) && /observed run trace/.test(section),
    "report vs trace distinction",
  );
  for (const token of [
    "Gemini Hydrogen High",
    "identical fictional baseline",
    "one-line vague request",
    "change and evidence",
    "Threads",
    "dispatch",
    "checkpoint",
    "capability event",
    "same-harness",
    "follow-up",
    "11/11",
    "ASCII",
    "NBSP",
    "em-space",
    "tabs",
    "case",
    "IDs, amounts and references",
    "colliding legacy replay",
    "refused",
  ]) {
    need(section.includes(token), `missing fact: ${token}`);
  }
  need(
    /`Snapshot unknown`[\s\S]*`done`[\s\S]*independent exact source verification passed/.test(
      section,
    ) && section.includes("compliance was not complete"),
    "residual snapshot gap and source check",
  );
  need(
    section.includes("for that one run only") &&
      section.includes("not causal proof") &&
      section.includes("not universal discovery, activation or instruction compliance") &&
      /hosted CLI installation for preview\.32 remains unverified/.test(section),
    "one-run and non-hosted bounds",
  );
  need(
    !/hosted CLI installation[^.\n]*\bis verified\b/i.test(section) &&
      !/proves? (?:universal|automatic|causal)/i.test(section),
    "overclaim wording",
  );
  return problems;
}

test("preview.32 narrative separates the .31 report, the one observed .32 trace and general claims", () => {
  const section = preview32Section();
  assert.deepEqual(narrativeViolations(section), []);
  assert.ok(section.includes("source-preview32-manifest.sha256"));
  assert.ok(
    section.includes("npx skills add https://factory.codebyben.dev/versions/0.1.0-preview.32"),
  );
});

test("narrative check rejects stale, overstated or incomplete summaries", () => {
  const base = preview32Section();
  const mutations = [
    (s) => s + "\nNo new model run has tested preview.32.\n",
    (s) => s.replace("`Snapshot unknown`", "`Snapshot current`"),
    (s) => s.replace("NBSP, ", ""),
    (s) => s.replace("not causal proof", "causal proof"),
    (s) =>
      s.replace(
        "hosted CLI installation for preview.32 remains unverified",
        "hosted CLI installation for preview.32 is verified",
      ),
    (s) => s.replace("for that one run only", "for all hosts and models"),
  ];
  for (const [index, mutate] of mutations.entries()) {
    const changed = mutate(base);
    assert.notEqual(changed, base, `mutation ${index} had no effect`);
    assert.ok(narrativeViolations(changed).length > 0, `mutation ${index} passed`);
  }
});

test("the narrative update leaves preview.32 package bytes, re-export and defaults unchanged", () => {
  const archiveName = "codebyben-factory-0.1.0-preview.32.zip";
  const archivePath = join("catalog/public", archiveName);
  assert.equal(
    sha(read(archivePath)),
    "7a7aaf5403224591ee85da4bb79f0f90083aad8b616bcd160169df949bdb7e4a",
  );
  assert.equal(
    sha(read("examples/factory-onboarding/source-preview32-manifest.sha256")),
    "6c5f1e2dcce9a7fe229abe4c983fd236bae3091951531ba5a26f9c9128d26452",
  );
  assert.equal(
    sha(read("catalog/public/.well-known/skills/index.json")),
    "8792814ed254ada08c3d6faed87f89f49b9437adeb12c29a055560756ea3eac0",
  );
  assert.equal(
    sha(read("catalog/public/.well-known/agent-skills/index.json")),
    "2340ac9d1e5442a28ceef71810cd0d488f32baf2cbc40b67918dab33a2c8c5e2",
  );

  // Canonical skill files still match the pinned nine-file manifest byte for byte.
  const lines = read("examples/factory-onboarding/source-preview32-manifest.sha256")
    .toString("utf8")
    .trim()
    .split("\n");
  assert.equal(lines.length, 9);
  for (const line of lines) {
    const [, hash, file] = /^([a-f0-9]{64})  (product\/factory\/skills\/\S+)$/.exec(line) ?? [];
    assert.ok(hash && file, line);
    assert.equal(sha(read(file)), hash, file);
  }

  // Fresh export is a single .32 ZIP identical to the staged archive.
  const out = mkdtempSync(join(tmpdir(), "factory-preview32-reexport-"));
  try {
    execFileSync("python3", ["scripts/export-factory.py", "--out", out], { stdio: "pipe" });
    assert.deepEqual(readdirSync(out), [archiveName]);
    assert.deepEqual(read(join(out, archiveName)), read(archivePath));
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
