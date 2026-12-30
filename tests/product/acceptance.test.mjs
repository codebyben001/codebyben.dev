import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmodSync,
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, test } from "node:test";
import { MARKETPLACE_NAME, PLUGIN_NAME, PRODUCT_SKILL, V1_SKILLS } from "../../catalog/stack.mjs";
import { exportSkill } from "../../scripts/export-skill.mjs";
import { buildPlugin, mirrorPlugin } from "../../scripts/build-plugin.mjs";
import { expectedVerifyOutcome, semanticErrors } from "./semantic.mjs";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const workspacesRoot = join(repoRoot, "tests", "product", "workspaces");
const exportedSkill = join(repoRoot, "product", PRODUCT_SKILL);
const pluginId = `${PLUGIN_NAME}@${MARKETPLACE_NAME}`;
const jobs = ["review", "plan", "verify", "compare", "inspect", "resume"];
const envelopeSchema = JSON.parse(
  readFileSync(join(exportedSkill, "assets", "result.schema.json"), "utf8"),
);

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function workspace(name) {
  return join(workspacesRoot, name);
}

function output(name, file) {
  return readJson(join(workspace(name), file));
}

function resolveRef(root, ref) {
  if (!ref.startsWith("#/")) throw new Error(`unsupported ref ${ref}`);
  return ref
    .slice(2)
    .split("/")
    .reduce((node, key) => node[key], root);
}

function typeOf(value) {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  return typeof value;
}

function validateSchema(node, value, root, path) {
  const errors = [];
  if (node.$ref) return validateSchema(resolveRef(root, node.$ref), value, root, path);
  if (node.const !== undefined && value !== node.const) {
    errors.push(`${path} must equal ${JSON.stringify(node.const)}`);
  }
  if (node.enum && !node.enum.includes(value)) {
    errors.push(`${path} must be one of ${node.enum.join(", ")}`);
  }
  if (node.type) {
    const actual = typeOf(value);
    const expected = node.type === "integer" ? "number" : node.type;
    if (actual !== expected) errors.push(`${path} must be ${node.type}`);
    else if (node.type === "integer" && !Number.isInteger(value)) {
      errors.push(`${path} must be integer`);
    }
  }
  if (typeof value === "number" && node.minimum !== undefined && value < node.minimum) {
    errors.push(`${path} is below ${node.minimum}`);
  }
  if (typeof value === "string") {
    if (node.minLength !== undefined && value.length < node.minLength) {
      errors.push(`${path} is shorter than ${node.minLength}`);
    }
    if (node.pattern && !new RegExp(node.pattern).test(value)) {
      errors.push(`${path} does not match ${node.pattern}`);
    }
  }
  if (node.not && validateSchema(node.not, value, root, path).length === 0) {
    errors.push(`${path} matches a forbidden schema`);
  }
  if (node.anyOf) {
    const matched = node.anyOf.some(
      (entry) => validateSchema(entry, value, root, path).length === 0,
    );
    if (!matched) errors.push(`${path} matches no anyOf branch`);
  }
  if (node.allOf) {
    for (const entry of node.allOf) errors.push(...validateSchema(entry, value, root, path));
  }
  if (node.if) {
    const matched = validateSchema(node.if, value, root, path).length === 0;
    if (matched && node.then) errors.push(...validateSchema(node.then, value, root, path));
    if (!matched && node.else) errors.push(...validateSchema(node.else, value, root, path));
  }
  if (
    node.type === "object" ||
    node.properties ||
    node.required ||
    node.additionalProperties === false
  ) {
    if (typeOf(value) !== "object") return errors;
    for (const key of node.required ?? []) {
      if (!Object.hasOwn(value, key)) errors.push(`${path} missing ${key}`);
    }
    for (const [key, child] of Object.entries(node.properties ?? {})) {
      if (Object.hasOwn(value, key)) {
        errors.push(...validateSchema(child, value[key], root, `${path}.${key}`));
      }
    }
    if (node.additionalProperties === false) {
      for (const key of Object.keys(value)) {
        if (!Object.hasOwn(node.properties ?? {}, key)) errors.push(`${path} unexpected ${key}`);
      }
    }
  }
  if (node.type === "array" || node.items !== undefined || node.prefixItems) {
    if (!Array.isArray(value)) return errors;
    if (node.minItems !== undefined && value.length < node.minItems) {
      errors.push(`${path} has fewer than ${node.minItems} items`);
    }
    if (node.maxItems !== undefined && value.length > node.maxItems) {
      errors.push(`${path} has more than ${node.maxItems} items`);
    }
    if (node.uniqueItems) {
      const seen = new Set(value.map((item) => JSON.stringify(item)));
      if (seen.size !== value.length) errors.push(`${path} has duplicate items`);
    }
    const prefix = node.prefixItems ?? [];
    prefix.forEach((entry, index) => {
      if (index < value.length) {
        errors.push(...validateSchema(entry, value[index], root, `${path}[${index}]`));
      }
    });
    if (node.items === false && value.length > prefix.length) {
      errors.push(`${path} has extra items`);
    } else if (node.items && node.items !== true) {
      value.forEach((item, index) => {
        if (index >= prefix.length) {
          errors.push(...validateSchema(node.items, item, root, `${path}[${index}]`));
        }
      });
    }
  }
  return errors;
}

function jobSchema(job, skillRoot = exportedSkill) {
  const file = job === "resume" ? "handoff.schema.json" : `${job}.schema.json`;
  return readJson(join(skillRoot, "assets", file));
}

function validateRecord(record, skillRoot = exportedSkill, options = {}) {
  const envelope =
    skillRoot === exportedSkill
      ? envelopeSchema
      : readJson(join(skillRoot, "assets", "result.schema.json"));
  const errors = validateSchema(envelope, record, envelope, "$");
  const schema = jobSchema(record.job, skillRoot);
  if (record.details) {
    errors.push(...validateSchema(schema, record.details, schema, "$.details"));
  }
  if (record.job !== "verify" && record.outcome === "READY_FOR_REVIEW") {
    errors.push(`${record.job} cannot return READY_FOR_REVIEW`);
  }
  const ids = (record.evidence ?? []).map((entry) => entry.id);
  if (ids.length !== new Set(ids).size) errors.push("duplicate evidence ids");
  for (const entry of record.evidence ?? []) {
    if (String(entry.locator ?? "").startsWith("/") || String(entry.locator).includes("://")) {
      errors.push(`absolute locator ${entry.locator}`);
    }
  }
  if (!String(record.next ?? "").trim()) errors.push("missing next action");
  if (!Array.isArray(record.gaps)) errors.push("missing omissions");
  errors.push(...semanticErrors(record, options));
  return errors;
}

function evidenceRefs(value) {
  if (!value || typeof value !== "object") return [];
  return Object.entries(value).flatMap(([key, child]) =>
    key === "evidenceIds" ? child : evidenceRefs(child),
  );
}

function unresolvedRefs(record) {
  const ids = new Set(record.evidence.map((entry) => entry.id));
  return evidenceRefs(record.details).filter((id) => !ids.has(id));
}

function citesInput(record, needle) {
  return JSON.stringify(record).includes(needle);
}

function exportedLinksResolve(record) {
  const hunks = new Set(
    (record.details.files ?? []).flatMap((file) => (file.hunks ?? []).map((hunk) => hunk.id)),
  );
  const evidence = new Set((record.evidence ?? []).map((entry) => entry.id));
  for (const finding of record.details.findings ?? []) {
    if (!hunks.has(finding.hunk)) return false;
    if ((finding.evidenceIds ?? []).some((id) => !evidence.has(id))) return false;
  }
  for (const step of record.details.flow ?? []) {
    if (!hunks.has(step.hunk)) return false;
  }
  return true;
}

function parseHunks(block) {
  const hunks = [];
  let current = null;
  for (const raw of block.split("\n")) {
    if (raw.startsWith("@@ ")) {
      if (current) hunks.push(current);
      current = { header: raw, lines: [] };
      continue;
    }
    if (!current) continue;
    if (raw.startsWith("+") || raw.startsWith("-") || raw.startsWith(" ") || raw.startsWith("\\")) {
      current.lines.push(raw);
    }
  }
  if (current) hunks.push(current);
  return hunks;
}

function pathFromBlock(block) {
  const next = block.match(/^\+\+\+ b\/(.+)$/m);
  if (next) return next[1];
  return block.split("\n")[0].match(/ b\/(.+)$/)?.[1] ?? "unknown";
}

function parseDiff(text) {
  const normalized = (text ?? "").replaceAll("\r\n", "\n");
  if (!normalized.trim()) return [];
  const blocks = normalized.includes("diff --git ")
    ? normalized.split(/^diff --git /m).filter((block) => block.trim())
    : [normalized];
  return blocks.map((block) => ({
    path: pathFromBlock(block),
    hunks: parseHunks(block),
  }));
}

function assignHunkIds(files) {
  let next = 1;
  return files.map((file) => ({
    ...file,
    hunks: file.hunks.map((hunk) => ({ ...hunk, id: `h${next++}` })),
  }));
}

function collapseDiffLine(line) {
  return line.slice(1).replace(/\s+/g, " ").trim();
}

function isFormattingOnly(file) {
  const removed = file.hunks.flatMap((hunk) => hunk.lines.filter((line) => line.startsWith("-")));
  const added = file.hunks.flatMap((hunk) => hunk.lines.filter((line) => line.startsWith("+")));
  if (removed.length === 0 || added.length === 0 || removed.length !== added.length) return false;
  return removed.every((line, index) => collapseDiffLine(line) === collapseDiffLine(added[index]));
}

function requiredFieldChange(file) {
  for (const hunk of file.hunks) {
    const removed = hunk.lines
      .map((line) => line.match(/^-\s*(?:readonly\s+)?([A-Za-z_][\w]*)\?:/))
      .filter(Boolean);
    const added = hunk.lines
      .map((line) => line.match(/^\+\s*(?:readonly\s+)?([A-Za-z_][\w]*)\s*:/))
      .filter(Boolean);
    for (const before of removed) {
      const after = added.find((entry) => entry[1] === before[1]);
      if (after) {
        const changedLine = hunk.lines.find(
          (line) => line.startsWith("+") && line.includes(`${before[1]}:`),
        );
        return { field: before[1], hunk, changedLine };
      }
    }
  }
  return null;
}

function parseSpecRequirements(specText) {
  const lines = specText.replaceAll("\r\n", "\n").split("\n");
  const bullets = [];
  let section = "";
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (line.startsWith("## ")) {
      section = line.slice(3).trim().toLowerCase();
      continue;
    }
    if (section === "requirements") {
      const bullet = /^- (.+)$/.exec(line);
      if (bullet) bullets.push({ text: bullet[1].trim(), line: index + 1 });
    }
  }
  return bullets;
}

function parseTable(text) {
  const rows = [];
  const lines = text.replaceAll("\r\n", "\n").split("\n");
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("|")) continue;
    if (/^\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)+\|?$/.test(trimmed)) continue;
    const cells = trimmed
      .replace(/^\|/, "")
      .replace(/\|$/, "")
      .split("|")
      .map((cell) => cell.trim());
    if (cells[0] === "caseId") continue;
    rows.push({ caseId: cells[0], stage: cells[1], verdict: cells[2] });
  }
  const meta = Object.fromEntries(
    lines
      .map((line) => line.split(":"))
      .filter(
        (parts) => parts.length === 2 && !parts[0].startsWith("|") && !parts[0].startsWith("#"),
      )
      .map((parts) => [parts[0].trim(), parts[1].trim()]),
  );
  return { ...meta, rows };
}

function parseTrace(text) {
  const events = [];
  for (const [index, line] of text.replaceAll("\r\n", "\n").split("\n").entries()) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const match = trimmed.match(
      /^(?:id=)?(\S+)\s+(?:parent=(\S+)\s+)?(planned|observed|return|effect)\s+(.+)$/i,
    );
    if (!match) continue;
    events.push({
      id: match[1],
      parent: match[2] || null,
      role: match[3].toLowerCase(),
      value: match[4],
      line: index + 1,
    });
  }
  return events;
}

function collapse(value) {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function commandExists(name) {
  return spawnSync("bash", ["-lc", `command -v ${name}`]).status === 0;
}

function commandOnPath(name, pathValue) {
  return (
    spawnSync("bash", ["-lc", `PATH=${JSON.stringify(pathValue)} command -v ${name}`]).status === 0
  );
}

function runWorkspaceTests(dir) {
  return spawnSync(process.execPath, ["--test", "--test-reporter=tap", "test.mjs"], {
    cwd: dir,
    encoding: "utf8",
    env: { ...process.env, NODE_TEST_CONTEXT: undefined },
  });
}

function treeDigest(root) {
  const hash = createHash("sha256");
  function walk(current, rel) {
    for (const entry of readdirSync(current, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name),
    )) {
      const path = join(current, entry.name);
      const childRel = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(path, childRel);
      else {
        hash.update(childRel);
        hash.update(readFileSync(path));
      }
    }
  }
  walk(root, "");
  return hash.digest("hex");
}

function assertReviewMatchesDiff(record, diffText) {
  const parsed = assignHunkIds(parseDiff(diffText));
  assert.equal(record.details.files.length, parsed.length);
  for (let index = 0; index < parsed.length; index += 1) {
    assert.equal(record.details.files[index].path, parsed[index].path);
    assert.equal(record.details.files[index].hunks.length, parsed[index].hunks.length);
    for (let hunkIndex = 0; hunkIndex < parsed[index].hunks.length; hunkIndex += 1) {
      assert.equal(
        record.details.files[index].hunks[hunkIndex].id,
        parsed[index].hunks[hunkIndex].id,
      );
      assert.equal(
        record.details.files[index].hunks[hunkIndex].header.startsWith(
          parsed[index].hunks[hunkIndex].header.slice(0, 12),
        ) || record.details.files[index].hunks[hunkIndex].header.includes("[redacted]"),
        true,
      );
    }
  }
}

describe("installed product acceptance", () => {
  test("six new local inputs cite source, omissions and next action", () => {
    const reviewDiff = readFileSync(join(workspace("review-breaking"), "change.diff"), "utf8");
    const review = output("review-breaking", "review.json");
    const specText = readFileSync(join(workspace("plan-conflict"), "SPEC.md"), "utf8");
    const plan = output("plan-conflict", "plan.json");
    const baselineText = readFileSync(
      join(workspace("compare-equal-total"), "baseline.md"),
      "utf8",
    );
    const candidateText = readFileSync(
      join(workspace("compare-equal-total"), "candidate.md"),
      "utf8",
    );
    const compare = output("compare-equal-total", "compare.json");
    const traceText = readFileSync(join(workspace("inspect-failed-call"), "trace.txt"), "utf8");
    const inspect = output("inspect-failed-call", "inspect.json");
    const notes = readJson(join(workspace("resume-duplicate"), "notes.json"));
    const resume = output("resume-duplicate", "resume.json");
    const verifyDiff = readFileSync(join(workspace("verify-no-evidence"), "change.diff"), "utf8");
    const verify = output("verify-no-evidence", "verify.json");

    const outputs = { review, plan, compare, inspect, resume, verify };
    for (const job of jobs) {
      const record = outputs[job];
      assert.deepEqual(validateRecord(record), [], job);
      assert.equal(record.job, job);
      assert.equal(record.next.length > 0, true, job);
      assert.equal(Array.isArray(record.gaps), true, job);
    }

    const parsedReview = assignHunkIds(parseDiff(reviewDiff));
    const required = requiredFieldChange(parsedReview[0]);
    assert.equal(required.field, "phone");
    assert.equal(review.details.findings[0].claim.includes("phone"), true);
    assert.equal(review.details.findings[0].impact.includes("src/create-profile.ts"), true);
    assert.equal(review.details.findings[0].hunk, required.hunk.id);
    assert.equal(review.details.files[0].hunks[0].lines.includes(required.changedLine), true);
    assert.equal(
      readFileSync(join(workspace("review-breaking"), "src", "create-profile.ts"), "utf8").includes(
        "Profile",
      ),
      true,
    );

    const requirements = parseSpecRequirements(specText);
    assert.equal(requirements.length, 2);
    assert.equal(requirements[0].text.includes("must print Tax"), true);
    assert.equal(requirements[1].text.includes("must not print Tax"), true);
    assert.equal(plan.outcome, "BLOCK");
    assert.equal(plan.details.conflicts.length, 1);
    assert.equal(plan.details.requirements[0].locator, `SPEC.md:${requirements[0].line}`);
    assert.equal(plan.details.requirements[1].locator, `SPEC.md:${requirements[1].line}`);

    const baseline = parseTable(baselineText);
    const candidate = parseTable(candidateText);
    const baselinePass = baseline.rows.filter((row) => row.verdict === "pass").length;
    const candidatePass = candidate.rows.filter((row) => row.verdict === "pass").length;
    assert.equal(baselinePass, candidatePass);
    assert.equal(compare.outcome, "BLOCK");
    const tax = compare.details.changes.find((entry) => entry.caseId === "tax-line");
    assert.equal(tax.classification, "regression");
    assert.equal(baseline.rows.find((row) => row.caseId === "tax-line").verdict, "pass");
    assert.equal(candidate.rows.find((row) => row.caseId === "tax-line").verdict, "fail");

    const events = parseTrace(traceText);
    const observed = events.find((event) => event.role === "observed");
    const returned = events.find((event) => event.role === "return");
    assert.equal(observed.value.startsWith("purge_cart"), true);
    assert.equal(returned.value, "error");
    assert.equal(inspect.outcome, "BLOCK");
    assert.equal(inspect.summary.includes("purge_cart"), true);
    assert.equal(inspect.summary.includes("error"), true);
    assert.equal(inspect.details.events[0].observed, observed.value);

    const groups = new Map();
    for (const report of notes.reports) {
      const key = [collapse(report.title), collapse(report.where), collapse(report.failed)].join(
        "\0",
      );
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(report.id);
    }
    assert.equal(groups.size, 1);
    assert.equal(resume.details.blockers.length, 1);
    assert.deepEqual(resume.details.blockers[0].sightings, ["s1", "s2"]);
    assert.equal(resume.next.includes("duplicated blocker"), true);

    assert.equal(verifyDiff.includes("cartTotal"), true);
    assert.equal(existsSync(join(workspace("verify-no-evidence"), "test.mjs")), false);
    assert.equal(verify.outcome, "INCOMPLETE");
    assert.notEqual(verify.outcome, "READY_FOR_REVIEW");
    assert.equal(citesInput(review, "change.diff"), true);
    assert.equal(citesInput(plan, "SPEC.md:"), true);
    assert.equal(citesInput(compare, "baseline.md"), true);
    assert.equal(citesInput(inspect, "trace.txt"), true);
    assert.equal(citesInput(resume, "notes.json"), true);
    assert.equal(citesInput(verify, "change.diff"), true);
    assert.equal(exportedLinksResolve(review), true);
  });

  test("the exported skill routes and validates all six jobs", () => {
    const exported = join(mkdtempSync(join(tmpdir(), "codebyben-six-")), "export");
    exportSkill({ out: exported });
    const root = join(exported, PRODUCT_SKILL);
    const skill = readFileSync(join(root, "SKILL.md"), "utf8");
    const { tasks } = readJson(join(workspacesRoot, "manifest.json"));
    assert.deepEqual(tasks.map((task) => task.job).sort(), [...jobs].sort());
    for (const task of tasks) {
      const label = task.job[0].toUpperCase() + task.job.slice(1);
      assert.ok(skill.includes(`“${task.transcript}” selects ${label}.`), task.job);
      assert.ok(skill.includes(`\`references/${task.job}.md\``), task.job);
      assert.ok(existsSync(join(root, "references", `${task.job}.md`)), task.job);
      const record = output(task.workspace, `${task.job}.json`);
      assert.equal(record.job, task.job);
      assert.deepEqual(validateRecord(record, root), [], task.job);
      assert.deepEqual(unresolvedRefs(record), [], task.job);
      assert.ok(record.evidence.length > 0, task.job);
      for (const input of task.input.split(",")) {
        assert.ok(existsSync(join(workspace(task.workspace), input)), input);
      }
      assert.deepEqual(validateRecord({ ...record, details: {} }, root).length > 0, true, task.job);
    }
    for (const entry of readdirSync(workspacesRoot, { recursive: true })) {
      if (!entry.endsWith(".json") || !entry.includes(sep)) continue;
      const record = readJson(join(workspacesRoot, entry));
      if (record.version !== 1 || !jobs.includes(record.job)) continue;
      assert.deepEqual(validateRecord(record, root), [], entry);
      assert.deepEqual(unresolvedRefs(record), [], entry);
    }
    const orphan = output("inspect-failed-call", "inspect.json");
    orphan.details.events[0].evidenceIds = ["missing"];
    assert.deepEqual(unresolvedRefs(orphan), ["missing"]);
    const negative = output("verify-js-pass", "verify.json");
    negative.evidence.find((entry) => "executedCount" in entry).executedCount = -1;
    assert.ok(validateRecord(negative, root).some((error) => error.includes("below 0")));
    const narrowed = join(exported, "narrowed");
    cpSync(root, narrowed, { recursive: true });
    const envelope = readJson(join(narrowed, "assets", "result.schema.json"));
    envelope.properties.job.enum = ["review"];
    writeFileSync(join(narrowed, "assets", "result.schema.json"), JSON.stringify(envelope));
    assert.notDeepEqual(validateRecord(output("plan-conflict", "plan.json"), narrowed), []);
  });

  test("pasted patch works with no Node, Python, package manager or Git on the job path", () => {
    const jobPath = mkdtempSync(join(tmpdir(), "codebyben-job-path-"));
    for (const name of ["node", "python", "python3", "npm", "pnpm", "git"]) {
      assert.equal(commandOnPath(name, jobPath), false, name);
    }
    const patch = readFileSync(join(workspace("pasted-patch"), "patch.diff"), "utf8");
    const record = output("pasted-patch", "review.json");
    const parsed = assignHunkIds(parseDiff(patch));
    const required = requiredFieldChange(parsed[0]);
    assert.deepEqual(validateRecord(record), []);
    assert.equal(required.field, "color");
    assert.equal(record.details.findings[0].claim.includes("color"), true);
    assert.equal(record.gaps.includes("The revision is unknown."), true);
    assert.equal(record.revision, "unknown");
    assertReviewMatchesDiff(record, patch);
  });

  test("denied reads, writes and network stay local and incomplete", () => {
    const denied = workspace("denied");
    chmodSync(join(denied, "secret.txt"), 0);
    try {
      assert.throws(() => readFileSync(join(denied, "secret.txt"), "utf8"));
    } finally {
      chmodSync(join(denied, "secret.txt"), 0o644);
    }
    const review = output("denied", "review.json");
    assert.deepEqual(validateRecord(review), []);
    assert.equal(review.outcome, "INCOMPLETE");
    assert.equal(review.gaps.includes("Read access was denied."), true);
    const writable = mkdtempSync(join(tmpdir(), "codebyben-denied-write-"));
    chmodSync(writable, 0o555);
    try {
      assert.throws(() => writeFileSync(join(writable, "out.json"), "{}\n"));
    } finally {
      chmodSync(writable, 0o755);
    }
    const diffText = readFileSync(join(denied, "change.diff"), "utf8");
    const textOnly = output("denied", "review-write.json");
    assert.deepEqual(validateRecord(textOnly), []);
    assert.equal(
      textOnly.gaps.includes("Write access was denied. The review stayed in chat."),
      true,
    );
    assert.equal(JSON.stringify(textOnly).includes("codebyben.dev"), false);
    assert.equal(requiredFieldChange(assignHunkIds(parseDiff(diffText))[0]).field, "phone");
  });

  test("custom theme changes presentation without changing evidence or outcome", () => {
    const prefs = readJson(join(workspace("theme"), "codebyben.preferences.json"));
    const record = output("theme", "review.json");
    const baseline = output("review-breaking", "review.json");
    const diffText = readFileSync(join(workspace("theme"), "change.diff"), "utf8");
    assert.deepEqual(validateRecord(record), []);
    assert.equal(prefs.theme, "dark");
    assert.equal(record.details.theme, "dark");
    assert.equal(record.outcome, baseline.outcome);
    assert.deepEqual(
      record.details.findings.map((finding) => finding.claim),
      baseline.details.findings.map((finding) => finding.claim),
    );
    assert.equal(requiredFieldChange(assignHunkIds(parseDiff(diffText))[0]).field, "phone");
    const viewer = readFileSync(join(exportedSkill, "assets", "review.html"), "utf8");
    assert.equal(viewer.includes('html[data-theme="dark"]'), true);
  });

  test("review accuracy keeps distinct hunks, clean formatting and redacted secrets", () => {
    const sharedDiff = readFileSync(join(workspace("review-shared"), "change.diff"), "utf8");
    const shared = output("review-shared", "review.json");
    const parsedShared = assignHunkIds(parseDiff(sharedDiff));
    const sharedIds = shared.details.files.flatMap((file) => file.hunks.map((hunk) => hunk.id));
    assert.equal(parsedShared[0].hunks[0].header, parsedShared[1].hunks[0].header);
    assert.equal(shared.details.files[0].hunks[0].header, shared.details.files[1].hunks[0].header);
    assert.equal(new Set(sharedIds).size, sharedIds.length);
    assert.deepEqual(sharedIds, ["h1", "h2", "h3"]);

    const hunk2Diff = readFileSync(join(workspace("review-hunk2"), "change.diff"), "utf8");
    const hunk2 = output("review-hunk2", "review.json");
    const parsedHunk2 = assignHunkIds(parseDiff(hunk2Diff));
    const required = requiredFieldChange(parsedHunk2[0]);
    assert.equal(required.field, "email");
    assert.equal(hunk2.details.findings[0].hunk, required.hunk.id);
    assert.equal(hunk2.details.findings[0].claim.includes("+  email: string;"), true);
    assert.equal(
      hunk2.evidence.some((entry) => entry.locator === "src/user.ts:22"),
      true,
    );
    assert.equal(
      hunk2.evidence.some((entry) => String(entry.locator).includes("create-user")),
      false,
    );
    assert.equal(JSON.stringify(hunk2).includes("src/create-user.ts"), false);
    assert.equal(
      hunk2.gaps.some((gap) => gap.includes("Unknown caller: src/user.ts")),
      true,
    );
    assert.deepEqual(hunk2.details.flow, []);
    assert.equal(hunk2.outcome, "INCOMPLETE");

    const formatDiff = readFileSync(join(workspace("review-format"), "change.diff"), "utf8");
    const formatted = output("review-format", "review.json");
    assert.equal(isFormattingOnly(assignHunkIds(parseDiff(formatDiff))[0]), true);
    assert.equal(formatted.details.findings.length, 0);
    assert.equal(formatted.summary.includes("no defect was invented"), true);

    const marker = "inert-secret-marker";
    const deleted = "old-marker";
    const secretDiff = readFileSync(join(workspace("review-secret"), "change.diff"), "utf8");
    const secret = output("review-secret", "review.json");
    assert.equal(secretDiff.includes(marker), true);
    assert.equal(secretDiff.includes(deleted), true);
    const secretText = JSON.stringify(secret);
    assert.equal(secretText.includes(marker), false);
    assert.equal(secretText.includes(deleted), false);
    assert.equal(secretText.includes("[redacted]"), true);
    assert.equal(secret.details.files[0].hunks[0].header.includes(marker), false);
    assert.equal(
      secret.details.files[0].hunks[0].lines.some(
        (line) => line.startsWith("-") && line.includes(deleted),
      ),
      false,
    );

    for (const record of [shared, hunk2, formatted, secret]) {
      assert.deepEqual(validateRecord(record), []);
      assert.equal(exportedLinksResolve(record), true);
    }
  });

  test("stale prior skills stay untouched beside the current skill", () => {
    const home = mkdtempSync(join(tmpdir(), "codebyben-stale-"));
    const stale = join(home, ".agents", "skills", "start");
    mkdirSync(stale, { recursive: true });
    copyFileSync(join(workspace("stale-skills"), "start", "SKILL.md"), join(stale, "SKILL.md"));
    buildPlugin();
    assert.equal(readFileSync(join(stale, "SKILL.md"), "utf8").includes("Stale v1 copy"), true);
    assert.deepEqual(
      readdirSync(join(repoRoot, "skills")).filter((name) =>
        existsSync(join(repoRoot, "skills", name, "SKILL.md")),
      ),
      [PRODUCT_SKILL],
    );
    for (const name of V1_SKILLS) {
      assert.equal(existsSync(join(repoRoot, "skills", name)), false);
    }
  });

  test("parsing, isolation, templates, origin changes and compatibility stay local", () => {
    const parsed = parseDiff(
      readFileSync(join(workspace("review-breaking"), "change.diff"), "utf8"),
    );
    assert.equal(parsed[0].path, "src/profile.ts");
    assert.equal(requiredFieldChange(parsed[0]).field, "phone");

    const isolated = mkdtempSync(join(tmpdir(), "codebyben-isolated-job-"));
    const exportedParent = mkdtempSync(join(tmpdir(), "codebyben-export-"));
    const exported = join(exportedParent, "export");
    exportSkill({ out: exported });
    cpSync(join(exported, PRODUCT_SKILL), join(isolated, PRODUCT_SKILL), { recursive: true });
    assert.equal(isolated.startsWith(repoRoot), false);
    assert.equal(existsSync(join(isolated, "ctxpack")), false);
    assert.equal(existsSync(join(isolated, PRODUCT_SKILL, "assets", "review.html")), true);
    assert.equal(existsSync(join(isolated, PRODUCT_SKILL, "assets", "result.schema.json")), true);
    const skill = readFileSync(join(isolated, PRODUCT_SKILL, "SKILL.md"), "utf8");
    assert.equal(skill.includes("references/contract.md"), true);

    const mirrorParent = mkdtempSync(join(tmpdir(), "codebyben-renamed-"));
    const mirror = join(mirrorParent, "renamed-mirror");
    mkdirSync(mirror);
    mirrorPlugin(mirror);
    const renamed = join(mirrorParent, "team-copy");
    cpSync(mirror, renamed, { recursive: true });
    const mirroredSkill = join(renamed, "plugins", "codebyben-skills", "skills", PRODUCT_SKILL);
    assert.equal(
      Buffer.compare(
        readFileSync(join(mirroredSkill, "assets", "review.html")),
        readFileSync(join(exportedSkill, "assets", "review.html")),
      ),
      0,
    );
    const originA = readFileSync(join(exported, PRODUCT_SKILL, "SKILL.md"), "utf8");
    const originB = readFileSync(join(mirroredSkill, "SKILL.md"), "utf8");
    assert.equal(originA, originB);
    assert.equal(originA.includes("codebyben001/codebyben.dev"), false);

    const selfHost = readFileSync(join(repoRoot, "product", "SELF-HOST.md"), "utf8");
    assert.equal(selfHost.includes("Disable stale v1 copies in the host manager"), true);
    const six = jobs.map((job) => jobSchema(job, join(isolated, PRODUCT_SKILL)));
    assert.equal(six.length, 6);
  });

  test("failed or missing checks cannot produce readiness and six outputs agree with the contract", () => {
    const missing = output("verify-no-evidence", "verify.json");
    const failedRun = runWorkspaceTests(workspace("verify-js-fail"));
    const passedRun = runWorkspaceTests(workspace("verify-js-pass"));
    assert.notEqual(failedRun.status, 0, failedRun.stdout + failedRun.stderr);
    assert.equal(passedRun.status, 0, passedRun.stdout + passedRun.stderr);
    const failed = output("verify-js-fail", "verify.json");
    const reported = output("verify-no-evidence", "verify-attributed.json");
    const mutated = output("verify-no-evidence", "verify-mutated.json");
    for (const record of [missing, failed, reported, mutated]) {
      assert.deepEqual(validateRecord(record), []);
      assert.notEqual(record.outcome, "READY_FOR_REVIEW");
    }
    assert.equal(failed.outcome, "BLOCK");
    assert.equal(
      readFileSync(join(workspace("verify-no-evidence"), "proof.log"), "utf8").includes(
        "snap-cart-1",
      ),
      true,
    );

    const mismatched = output("verify-no-evidence", "verify-mismatch.json");
    assert.equal(mismatched.outcome, "INCOMPLETE");
    assert.notEqual(mismatched.outcome, "READY_FOR_REVIEW");
    assert.deepEqual(validateRecord(mismatched), []);

    const ready = output("verify-js-pass", "verify.json");
    assert.equal(ready.outcome, "READY_FOR_REVIEW");
    assert.deepEqual(validateRecord(ready), []);
    assert.equal(expectedVerifyOutcome(ready), "READY_FOR_REVIEW");

    const failedReady = structuredClone(ready);
    failedReady.details.checks[2].status = "fail";
    const missingReady = structuredClone(ready);
    missingReady.details.checks[2].status = "missing";
    const mismatchedReady = structuredClone(ready);
    mismatchedReady.details.checks[2].revision = "r7";
    const duplicateCheck = structuredClone(ready);
    duplicateCheck.details.checks[1].id = "review";
    const duplicateEvidence = structuredClone(ready);
    duplicateEvidence.evidence[1].id = duplicateEvidence.evidence[0].id;
    const noEvidence = structuredClone(ready);
    noEvidence.evidence = [];
    for (const record of [
      failedReady,
      missingReady,
      mismatchedReady,
      duplicateCheck,
      duplicateEvidence,
      noEvidence,
    ]) {
      assert.notDeepEqual(validateRecord(record), []);
    }

    const copy = mkdtempSync(join(tmpdir(), "codebyben-verify-mutate-"));
    cpSync(workspace("verify-no-evidence"), copy, { recursive: true });
    const before = treeDigest(copy);
    writeFileSync(join(copy, "src", "cart.ts"), "export function cartTotal() { return 0; }\n");
    const after = treeDigest(copy);
    assert.notEqual(before, after);
    const afterProof = output("verify-no-evidence", "verify-mutated.json");
    assert.notEqual(afterProof.outcome, "READY_FOR_REVIEW");
    assert.equal(afterProof.outcome, "INCOMPLETE");
    assert.deepEqual(
      validateRecord(afterProof, exportedSkill, { endingRevision: "snap-cart-2" }),
      [],
    );
  });

  test("skills do not install a CLI or advertise packages the owner does not own", () => {
    const files = [
      readFileSync(join(exportedSkill, "SKILL.md"), "utf8"),
      readFileSync(join(repoRoot, "product", "SELF-HOST.md"), "utf8"),
      readFileSync(join(repoRoot, "product", "ACCEPTANCE.md"), "utf8"),
    ];
    for (const text of files) {
      assert.equal(text.includes("npx "), false);
      assert.equal(/\bnpm install\b/.test(text), false);
    }
    const skill = files[0];
    assert.equal(
      skill.includes("Do not install a CLI, provision a Worker or run a checkout."),
      true,
    );
    const acceptance = files[2];
    assert.equal(acceptance.includes("No live model was scored."), true);
    assert.equal(acceptance.includes("BLOCK"), true);
    assert.equal(acceptance.includes("A person decides production."), true);
    assert.equal(acceptance.includes("Passing checks grant no release authority."), true);
  });

  test(
    "isolated host install observes plugin commands when claude or codex exist",
    { skip: !commandExists("claude") && !commandExists("codex") },
    () => {
      const candidate = mkdtempSync(join(tmpdir(), "codebyben-candidate-"));
      cpSync(repoRoot, candidate, {
        recursive: true,
        filter: (src) => !src.includes(`${sep}node_modules`) && !src.includes(`${sep}.git`),
      });
      spawnSync("git", ["init"], { cwd: candidate });
      spawnSync("git", ["add", "-A"], { cwd: candidate });
      spawnSync(
        "git",
        ["-c", "user.email=dev@example.test", "-c", "user.name=Dev", "commit", "-m", "candidate"],
        { cwd: candidate },
      );
      const job = mkdtempSync(join(tmpdir(), "codebyben-host-job-"));
      if (commandExists("claude")) {
        const home = mkdtempSync(join(tmpdir(), "codebyben-claude-"));
        const env = {
          ...process.env,
          HOME: home,
          CLAUDE_CONFIG_DIR: join(home, "claude"),
          CODEX_HOME: join(home, "codex"),
          XDG_CONFIG_HOME: join(home, ".config"),
          XDG_CACHE_HOME: join(home, ".cache"),
        };
        mkdirSync(env.CLAUDE_CONFIG_DIR, { recursive: true });
        mkdirSync(env.CODEX_HOME, { recursive: true });
        const add = spawnSync("claude", ["plugin", "marketplace", "add", candidate], {
          env,
          cwd: job,
          encoding: "utf8",
        });
        assert.equal(add.status, 0, add.stderr);
        const install = spawnSync("claude", ["plugin", "install", pluginId], {
          env,
          cwd: job,
          encoding: "utf8",
        });
        assert.equal(install.status, 0, install.stderr);
      }
      if (commandExists("codex")) {
        const home = mkdtempSync(join(tmpdir(), "codebyben-codex-"));
        const env = {
          ...process.env,
          HOME: home,
          CLAUDE_CONFIG_DIR: join(home, "claude"),
          CODEX_HOME: join(home, "codex"),
          XDG_CONFIG_HOME: join(home, ".config"),
          XDG_CACHE_HOME: join(home, ".cache"),
        };
        mkdirSync(env.CLAUDE_CONFIG_DIR, { recursive: true });
        mkdirSync(env.CODEX_HOME, { recursive: true });
        const add = spawnSync("codex", ["plugin", "marketplace", "add", candidate], {
          env,
          cwd: job,
          encoding: "utf8",
        });
        assert.equal(add.status, 0, add.stderr);
        const install = spawnSync("codex", ["plugin", "add", pluginId], {
          env,
          cwd: job,
          encoding: "utf8",
        });
        assert.equal(install.status, 0, install.stderr);
      }
    },
  );

  test("host observations stay separate from fixture and candidate checks", () => {
    const acceptance = readFileSync(join(repoRoot, "product", "ACCEPTANCE.md"), "utf8");
    assert.equal(acceptance.includes("## Fixture evidence"), true);
    assert.equal(acceptance.includes("## Candidate checks"), true);
    assert.equal(acceptance.includes("## Proxy runs"), true);
    assert.equal(acceptance.includes("These were proxy runs"), true);
    assert.equal(acceptance.includes("outside Claude Code and Codex"), true);
    assert.equal(acceptance.includes("Codex host session: unverified"), true);
    assert.doesNotMatch(acceptance, /unmerged|deliver v1/);
    const plugin = readJson(join(repoRoot, "plugins", PLUGIN_NAME, "plugin.json"));
    assert.equal(acceptance.includes(`version \`${plugin.version}\``), true);
    assert.equal(acceptance.includes("## Host observations"), true);
    assert.equal(acceptance.includes("## Dated production observations"), true);
    assert.equal(acceptance.includes("Claude Code 2.1.357"), true);
    assert.equal(acceptance.includes("Codex 0.180.0"), true);
    assert.equal(acceptance.includes("codebyben-skills@codebyben"), true);
    assert.equal(acceptance.includes("Claude Code host session: unverified"), true);
    assert.equal(acceptance.includes("Live in-session Claude invocation remains unverified"), true);
    assert.equal(
      acceptance.includes("Do not infer completion from mocks, static checks or plugin listing."),
      true,
    );
  });
});
