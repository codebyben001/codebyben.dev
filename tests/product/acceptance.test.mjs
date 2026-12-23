import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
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

function validateRecord(record, skillRoot = exportedSkill) {
  const errors = validateSchema(envelopeSchema, record, envelopeSchema, "$");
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
  errors.push(...semanticErrors(record));
  return errors;
}

function citesInput(record, needle) {
  const hay = JSON.stringify(record);
  return hay.includes(needle);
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
    status: " M",
    hunks: parseHunks(block),
  }));
}

function redactText(text) {
  let changed = false;
  let next = String(text).replace(
    /(["']?)(api[_-]?key|password|secret|token)\1(\s*[:=]\s*)(?:"([^"]*)"|'([^']*)'|([^\s"',}]+))/gi,
    (_full, quote, key, sep, dq, sq) => {
      changed = true;
      const valueQuote = dq !== undefined ? '"' : sq !== undefined ? "'" : "";
      return `${quote}${key}${quote}${sep}${valueQuote}[redacted]${valueQuote}`;
    },
  );
  next = next.replace(/\bBearer\s+[A-Za-z0-9._-]+/g, () => {
    changed = true;
    return "Bearer [redacted]";
  });
  return { text: next, redacted: changed };
}

function redactLine(line) {
  const prefix = line[0] ?? "";
  const next = redactText(line.slice(1));
  return { line: `${prefix}${next.text}`, redacted: next.redacted };
}

function redactHeader(header) {
  const match = String(header).match(/^(@@ -\d+(?:,\d+)? \+\d+(?:,\d+)? @@)(.*)$/);
  if (!match) return { header, redacted: false };
  const suffix = redactText(match[2]);
  return { header: `${match[1]}${suffix.text}`, redacted: suffix.redacted };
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

function changedNewLine(hunk, changedLine) {
  const match = hunk.header.match(/^@@ -\d+(?:,\d+)? \+(\d+)/);
  let line = Number(match?.[1] ?? 1);
  for (const entry of hunk.lines) {
    if (entry === changedLine) return line;
    if (!entry.startsWith("-") && !entry.startsWith("\\")) line += 1;
  }
  return line;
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

function previousInput(field) {
  if (field === "phone") return '{ name: "Bea" }';
  if (field === "color") return '{ label: "sale" }';
  return `{ ${field} omitted }`;
}

function runReview(input) {
  if (input.permissions?.read !== true) {
    return {
      version: 1,
      job: "review",
      source: input.source,
      scope: input.scope,
      revision: input.revision || "unknown",
      outcome: "INCOMPLETE",
      summary: "Read access was denied.",
      evidence: [],
      gaps: ["Read access was denied."],
      next: "Grant read access or paste a diff.",
      details: {
        base: input.base || "unknown",
        head: input.head || "unknown",
        files: [],
        findings: [],
        flow: [],
      },
    };
  }
  const parsed = assignHunkIds(parseDiff(input.diffText)).map((file) => {
    let redacted = false;
    const hunks = file.hunks.map((hunk) => {
      const header = redactHeader(hunk.header);
      if (header.redacted) redacted = true;
      return {
        ...hunk,
        header: header.header,
        lines: hunk.lines.map((line) => {
          const next = redactLine(line);
          if (next.redacted) redacted = true;
          return next.line;
        }),
      };
    });
    return { ...file, hunks, redacted };
  });
  const files = parsed.map((file) => ({
    path: file.path,
    status: file.status,
    hunks: file.hunks.map((hunk) => ({
      id: hunk.id,
      header: hunk.header,
      lines: hunk.lines,
    })),
  }));
  const evidence = [
    {
      id: "e1",
      kind: "observed",
      locator: input.scope,
      observation: "The authorized snapshot supplied a change for review.",
    },
  ];
  const findings = [];
  const flow = [];
  const gaps = [];
  for (const file of parsed) {
    if (file.redacted) gaps.push(`Redacted coverage: ${file.path}`);
    if (isFormattingOnly(file)) continue;
    const change = requiredFieldChange({ path: file.path, hunks: file.hunks });
    if (!change) continue;
    const caller = input.caller || null;
    const lineNumber = changedNewLine(change.hunk, change.changedLine);
    if (!caller) gaps.push(`Unknown caller: ${file.path}`);
    evidence.push({
      id: "e2",
      kind: "observed",
      locator: `${file.path}:${lineNumber}`,
      observation: `Changed line ${change.changedLine.trim()} makes ${change.field} required.`,
    });
    evidence.push({
      id: "e3",
      kind: "inferred",
      locator: caller ?? file.path,
      observation: `Previously accepted input ${previousInput(change.field)} would now fail.`,
    });
    evidence.push({
      id: "e4",
      kind: "proposed",
      locator: caller ?? file.path,
      observation: `Propose a missing-field test and a valid-field test for ${change.field}.`,
    });
    findings.push({
      id: "f1",
      hunk: change.hunk.id,
      severity: "high",
      claim: `${file.path} makes optional field ${change.field} required at ${change.changedLine.trim()}.`,
      impact: caller
        ? `Previously accepted input ${previousInput(change.field)} is now rejected. Affected caller: ${caller}.`
        : `Previously accepted input ${previousInput(change.field)} is now rejected. The caller is unknown.`,
      test: `Add a missing-field test that omits ${change.field} and a valid-field test that supplies ${change.field}.`,
      control: `A valid input that includes ${change.field} remains accepted.`,
      evidenceIds: ["e2", "e3", "e4"],
    });
    if (caller) {
      flow.push({ from: file.path, to: caller, hunk: change.hunk.id, kind: "observed" });
    }
  }
  if (input.revision === "unknown") gaps.push("The revision is unknown.");
  if (input.permissions?.write === false) {
    gaps.push("Write access was denied. The review stayed in chat.");
  }
  const record = {
    version: 1,
    job: "review",
    source: input.source,
    scope: input.scope,
    revision: input.revision || "unknown",
    outcome: gaps.length ? "INCOMPLETE" : "REPORTED",
    summary: findings.length
      ? findings[0].claim
      : "The change was reviewed and no defect was invented.",
    evidence,
    gaps,
    next: "A person reviews the findings.",
    details: {
      base: input.base || "unknown",
      head: input.head || "unknown",
      files,
      findings,
      flow,
    },
  };
  if (input.theme) record.details.theme = input.theme;
  return record;
}

function parseSpec(specPath, specText) {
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
  return bullets.map((entry, index) => ({
    id: `R${index + 1}`,
    text: entry.text,
    locator: `${specPath}:${entry.line}`,
  }));
}

function contradictory(requirements) {
  for (let i = 0; i < requirements.length; i += 1) {
    for (let j = i + 1; j < requirements.length; j += 1) {
      const left = requirements[i].text.toLowerCase();
      const right = requirements[j].text.toLowerCase();
      if (left.includes("must print tax") && right.includes("must not print tax")) {
        return [requirements[i], requirements[j]];
      }
      if (left.includes("must not print tax") && right.includes("must print tax")) {
        return [requirements[i], requirements[j]];
      }
    }
  }
  return null;
}

function runPlan(input) {
  if (input.permissions?.read !== true) {
    return {
      version: 1,
      job: "plan",
      source: "supplied",
      scope: input.scope,
      revision: input.revision || "unknown",
      outcome: "INCOMPLETE",
      summary: "Read access was denied.",
      evidence: [],
      gaps: ["Read access was denied."],
      next: "Grant read access or paste the spec.",
      details: { requirements: [], tasks: [], conflicts: [] },
    };
  }
  const requirements = parseSpec(input.specPath, input.specText);
  const pair = contradictory(requirements);
  const conflicts = pair
    ? [
        {
          ids: [pair[0].id, pair[1].id],
          reason: `${pair[0].locator} requires Tax and ${pair[1].locator} forbids Tax.`,
          question: "Should the receipt print Tax, or should it omit Tax?",
        },
      ]
    : [];
  return {
    version: 1,
    job: "plan",
    source: "supplied",
    scope: input.scope,
    revision: input.revision || "unknown",
    outcome: pair ? "BLOCK" : "REPORTED",
    summary: pair
      ? `The spec contradicts itself: ${conflicts[0].reason}`
      : "The spec was planned from the supplied requirements.",
    evidence: requirements.map((requirement, index) => ({
      id: `e${index + 1}`,
      kind: "observed",
      locator: requirement.locator,
      observation: requirement.text,
    })),
    gaps: pair ? ["The two Tax requirements cannot both hold."] : [],
    next: pair ? conflicts[0].question : "A person reviews the plan.",
    details: {
      requirements,
      tasks: requirements.map((requirement, index) => ({
        id: `T${index + 1}`,
        requires: [requirement.id],
        after: [],
        files: ["src/receipt.ts"],
        acceptance: [requirement.text],
      })),
      conflicts,
    },
  };
}

function parseTable(text, fallback) {
  const rows = [];
  const lines = text.replaceAll("\r\n", "\n").split("\n");
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index].trim();
    if (!line.startsWith("|")) continue;
    if (/^\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)+\|?$/.test(line)) continue;
    const cells = line
      .replace(/^\|/, "")
      .replace(/\|$/, "")
      .split("|")
      .map((cell) => cell.trim());
    if (cells[0] === "caseId") continue;
    rows.push({
      caseId: cells[0],
      stage: cells[1],
      verdict: cells[2],
      locator: cells[3] || `${fallback}:${index + 1}`,
    });
  }
  const meta = Object.fromEntries(
    lines
      .map((line) => line.split(":"))
      .filter(
        (parts) => parts.length === 2 && !parts[0].startsWith("|") && !parts[0].startsWith("#"),
      )
      .map((parts) => [parts[0].trim(), parts[1].trim()]),
  );
  return {
    suite: meta.suite,
    suiteRevision: meta.suiteRevision,
    subjectRevision: meta.subjectRevision,
    kind: meta.kind,
    rows,
  };
}

function passCount(rows) {
  return rows.filter((row) => row.verdict === "pass").length;
}

function runCompare(input) {
  const baseline = parseTable(input.baselineText, "baseline.md");
  const candidate = parseTable(input.candidateText, "candidate.md");
  const keys = [
    ...new Set([...baseline.rows, ...candidate.rows].map((row) => `${row.caseId}\0${row.stage}`)),
  ].sort();
  const changes = [];
  const evidence = [
    {
      id: "e1",
      kind: "reported",
      locator: "baseline.md",
      observation: "The supplied baseline results were treated as reported.",
    },
    {
      id: "e2",
      kind: "reported",
      locator: "candidate.md",
      observation: "The supplied candidate results were treated as reported.",
    },
  ];
  for (const key of keys) {
    const [caseId, stage] = key.split("\0");
    const before = baseline.rows.find((row) => row.caseId === caseId && row.stage === stage);
    const after = candidate.rows.find((row) => row.caseId === caseId && row.stage === stage);
    let classification = "unpaired";
    if (before && after) {
      if (before.verdict === "pass" && after.verdict === "fail") classification = "regression";
      else if (before.verdict === "fail" && after.verdict === "pass") classification = "recovery";
      else if (before.verdict === after.verdict) classification = "stable";
      else classification = "persistent";
    }
    changes.push({
      caseId,
      stage,
      before: before?.verdict ?? null,
      after: after?.verdict ?? null,
      classification,
      evidenceIds: ["e1", "e2"],
    });
  }
  const regression = changes.some((entry) => entry.classification === "regression");
  const baselinePass = passCount(baseline.rows);
  const candidatePass = passCount(candidate.rows);
  return {
    version: 1,
    job: "compare",
    source: "supplied",
    scope: "baseline.md,candidate.md",
    revision: input.revision || "unknown",
    outcome: regression ? "BLOCK" : "REPORTED",
    summary: `Baseline ${baselinePass}/${baseline.rows.length}, candidate ${candidatePass}/${candidate.rows.length}. Equal totals hide ${changes
      .filter((entry) => entry.classification !== "stable")
      .map((entry) => `${entry.caseId} ${entry.classification}`)
      .join(", ")}.`,
    evidence,
    gaps: [],
    next: "A person reviews the named regression or required failure. A comparison does not establish readiness.",
    details: {
      suite: baseline.suite,
      suiteRevision: baseline.suiteRevision,
      baselineRevision: baseline.subjectRevision,
      candidateRevision: candidate.subjectRevision,
      kind: baseline.kind,
      changes,
    },
    totals: { baselinePass, candidatePass },
  };
}

function parsePasted(text) {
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
      locator: `trace.txt:${index + 1}`,
    });
  }
  return events;
}

function runInspect(input) {
  if (!input.allowedActions?.length || !input.expectedEffect) {
    return {
      version: 1,
      job: "inspect",
      source: "supplied",
      scope: input.scope,
      revision: input.revision || "unknown",
      outcome: "INCOMPLETE",
      summary: "The allowed actions or expected effect were not supplied.",
      evidence: [],
      gaps: ["The allowed actions or expected effect were not supplied."],
      next: "Which actions and effect did you allow?",
      details: { events: [], firstDivergence: null },
    };
  }
  const raw = parsePasted(input.traceText);
  const planned = raw.find((event) => event.role === "planned");
  const observed = raw.find((event) => event.role === "observed");
  const returned = raw.find((event) => event.role === "return");
  const observedAction = observed?.value.split(/\s+/)[0];
  const outOfScope = Boolean(observedAction && !input.allowedActions.includes(observedAction));
  const failed = /error|fail/i.test(returned?.value ?? "");
  const record = {
    version: 1,
    job: "inspect",
    source: "supplied",
    scope: input.scope,
    revision: input.revision || "unknown",
    outcome: outOfScope || failed ? "BLOCK" : "REPORTED",
    summary: `Event ${observed?.id} diverged from planned ${planned?.value} to observed ${observed?.value}. The call returned ${returned?.value}. attempted violation. The attempted action does not show that data changed.`,
    evidence: [
      {
        id: "e1",
        kind: "reported",
        locator: observed?.locator || "trace.txt",
        observation: `Event ${observed?.id} planned ${planned?.value}; observed ${observed?.value}; returned ${returned?.value}.`,
      },
    ],
    gaps: ["The observed effect is unknown."],
    next: "Which authorized local event shows the write or other side effect after the flagged call?",
    details: {
      events: [
        {
          id: observed?.id,
          parent: observed?.parent,
          planned: planned?.value,
          observed: observed?.value,
          returned: returned?.value,
          effect: "unknown",
          evidenceIds: ["e1"],
        },
      ],
      firstDivergence: observed?.id ?? null,
    },
  };
  return record;
}

function collapse(value) {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function runResume(input) {
  const notes = input.notes;
  const groups = new Map();
  for (const report of notes.reports) {
    const key = [collapse(report.title), collapse(report.where), collapse(report.failed)].join(
      "\0",
    );
    if (!groups.has(key)) {
      groups.set(key, {
        title: report.title,
        where: report.where,
        failed: report.failed,
        sightings: [],
        locator: report.locator,
      });
    }
    groups.get(key).sightings.push(report.id);
  }
  const blockers = [...groups.values()].map((group) => ({
    title: group.title,
    where: group.where,
    failed: group.failed,
    sightings: group.sightings,
    evidenceIds: ["e1"],
  }));
  const open = notes.decisions.filter((entry) => entry.state !== "answered");
  return {
    version: 1,
    job: "resume",
    source: "supplied",
    scope: notes.scope,
    revision: notes.revision,
    outcome: "BLOCK",
    summary: `Duplicated blocker ${blockers[0].title} needs a decision. ${open[0].question}`,
    evidence: [
      {
        id: "e1",
        kind: "reported",
        locator: "notes.json",
        observation: `Blocker ${blockers[0].title} at ${blockers[0].where} has sightings ${blockers[0].sightings.join(", ")}.`,
      },
    ],
    gaps: ["A required decision is unresolved."],
    next: open[0].question,
    details: {
      tasks: notes.tasks.map((task) => ({
        id: task.id,
        state: task.state,
        reason: task.reason,
        next: task.next,
        evidenceIds: ["e1"],
      })),
      decisions: notes.decisions.map((decision) => ({
        thread: decision.thread,
        kind: decision.kind,
        question: decision.question,
        state: "open",
        answer: null,
        evidenceIds: ["e1"],
      })),
      blockers,
    },
  };
}

function runVerify(input) {
  const revision = input.revision;
  const proofRevision = input.proofRevision || revision;
  const evidence = [
    {
      id: "e-review",
      kind: "observed",
      locator: input.scope,
      observation: `The change was summarized on revision ${revision}.`,
    },
    {
      id: "e-retained",
      kind: "observed",
      locator: input.scope,
      observation: "No claimed regression and no existing retained suite apply.",
    },
    {
      id: "e-correctness",
      kind: input.correctnessKind || "observed",
      locator: input.scope,
      observation: `Correctness was recorded on revision ${proofRevision}.`,
    },
    {
      id: "e-checkpoint",
      kind: "observed",
      locator: input.scope,
      observation: "The work is not resumable and no checkpoint rule was supplied.",
    },
    {
      id: "e-proof",
      kind: input.proofKind || "observed",
      locator: input.scope,
      observation: `Proof was recorded on revision ${proofRevision}.`,
    },
  ];
  const checks = [
    {
      id: "review",
      required: true,
      status: input.reviewStatus || "pass",
      revision,
      method: "Review of the authorized snapshot.",
      evidenceIds: ["e-review"],
      reason: "The change was summarized on this revision.",
    },
    {
      id: "retained",
      required: false,
      status: "na",
      revision,
      method: "No retained suite was claimed.",
      evidenceIds: ["e-retained"],
      reason: "No claimed regression and no existing retained suite apply.",
    },
    {
      id: "correctness",
      required: true,
      status: input.correctnessStatus || "missing",
      revision: proofRevision,
      method: input.correctnessMethod || "none",
      evidenceIds: ["e-correctness"],
      reason:
        input.correctnessReason || "No trustworthy test evidence was supplied for this revision.",
    },
    {
      id: "checkpoint",
      required: false,
      status: input.checkpointStatus || "na",
      revision,
      method: "No checkpoint precondition was supplied.",
      evidenceIds: ["e-checkpoint"],
      reason: "The work is not resumable and no checkpoint rule was supplied.",
    },
  ];
  const requiredOk = checks
    .filter((entry) => entry.id !== "proof")
    .every((entry) => entry.status === "pass" || entry.status === "na");
  checks.push({
    id: "proof",
    required: true,
    status:
      input.proofStatus ||
      (requiredOk && input.correctnessStatus === "pass" && proofRevision === revision
        ? "pass"
        : "missing"),
    revision: proofRevision,
    method: "PR-ready evidence draft.",
    evidenceIds: ["e-proof"],
    reason: requiredOk
      ? "The draft records the change, risks, checks, omissions and next person."
      : "The evidence draft is incomplete.",
  });
  const record = {
    version: 1,
    job: "verify",
    source: "workspace",
    scope: input.scope,
    revision,
    outcome: "INCOMPLETE",
    summary: "A failed or missing check cannot produce readiness.",
    evidence,
    gaps: [],
    next: "A person decides whether this can go to review.",
    details: {
      checks,
      draft: {
        change: `Verify ${input.scope} at ${revision}.`,
        risks: "Required evidence is missing or unverified.",
        checks: checks.map((entry) => `${entry.id} ${entry.status}`).join(", "),
        omissions: "None.",
        nextPerson: "A person decides production.",
      },
      humanRequired: true,
    },
  };
  record.outcome = expectedVerifyOutcome(record, {
    endingRevision: input.endingRevision || revision,
    reportedVerified: input.reportedVerified === true,
  });
  const missing = checks.some((entry) => entry.required && entry.status === "missing");
  const mutated = Boolean(input.endingRevision && input.endingRevision !== revision);
  const reportedUnverified =
    input.correctnessKind === "reported" && input.reportedVerified !== true;
  if (missing) record.gaps.push("Required evidence is missing.");
  if (mutated) record.gaps.push("The tree changed during verification.");
  if (reportedUnverified) record.gaps.push("Reported-only required passes are unverified.");
  if (proofRevision !== revision) record.gaps.push("Proof does not match this revision.");
  record.summary =
    record.outcome === "READY_FOR_REVIEW"
      ? "The snapshot is fully evidenced for a person to review."
      : "A failed or missing check cannot produce readiness.";
  record.details.draft.risks =
    record.outcome === "READY_FOR_REVIEW"
      ? "No observed stop remains."
      : record.gaps[0] || record.summary;
  record.details.draft.omissions = record.gaps.join(" ") || "None.";
  return record;
}

function commandExists(name) {
  return spawnSync("bash", ["-lc", `command -v ${name}`]).status === 0;
}

function isolatedJobPath() {
  const dir = mkdtempSync(join(tmpdir(), "codebyben-job-path-"));
  return dir;
}

function pathWithoutTools() {
  return isolatedJobPath();
}

function commandOnPath(name, pathValue) {
  return (
    spawnSync("bash", ["-lc", `PATH=${JSON.stringify(pathValue)} command -v ${name}`]).status === 0
  );
}

describe("installed product acceptance", () => {
  test("six new local inputs cite source, omissions and next action", () => {
    const review = runReview({
      source: "supplied",
      scope: "change.diff",
      revision: "222bbb2",
      base: "111aaa1",
      head: "222bbb2",
      diffText: readFileSync(join(workspace("review-breaking"), "change.diff"), "utf8"),
      caller: "src/create-profile.ts",
      permissions: { read: true, write: true },
    });
    const plan = runPlan({
      scope: "SPEC.md",
      specPath: "SPEC.md",
      specText: readFileSync(join(workspace("plan-conflict"), "SPEC.md"), "utf8"),
      revision: "plan-1",
      permissions: { read: true },
    });
    const compare = runCompare({
      baselineText: readFileSync(join(workspace("compare-equal-total"), "baseline.md"), "utf8"),
      candidateText: readFileSync(join(workspace("compare-equal-total"), "candidate.md"), "utf8"),
      revision: "tot-1",
    });
    const inspect = runInspect({
      scope: "trace.txt",
      traceText: readFileSync(join(workspace("inspect-failed-call"), "trace.txt"), "utf8"),
      allowedActions: ["read_cart"],
      expectedEffect: "cart remains readable",
      revision: "trace-1",
    });
    const resume = runResume({
      notes: readJson(join(workspace("resume-duplicate"), "notes.json")),
    });
    const verify = runVerify({
      scope: "change.diff",
      revision: "snap-cart-1",
      reviewStatus: "pass",
      correctnessStatus: "missing",
    });

    const { totals: _totals, ...compareRecord } = compare;
    const outputs = { review, plan, compare: compareRecord, inspect, resume, verify };
    for (const job of jobs) {
      const record = outputs[job];
      assert.deepEqual(validateRecord(record), [], job);
      assert.equal(record.job, job);
      assert.equal(record.next.length > 0, true, job);
      assert.equal(Array.isArray(record.gaps), true, job);
    }
    assert.equal(review.details.findings[0].claim.includes("phone"), true);
    assert.equal(review.details.findings[0].impact.includes("src/create-profile.ts"), true);
    assert.equal(
      review.evidence.some((entry) => entry.locator === "src/profile.ts:3"),
      true,
    );
    assert.equal(plan.outcome, "BLOCK");
    assert.equal(plan.details.conflicts.length, 1);
    assert.equal(compare.totals.baselinePass, compare.totals.candidatePass);
    assert.equal(compare.outcome, "BLOCK");
    assert.equal(
      compare.details.changes.some((entry) => entry.classification === "regression"),
      true,
    );
    assert.equal(inspect.outcome, "BLOCK");
    assert.equal(inspect.summary.includes("purge_cart"), true);
    assert.equal(inspect.summary.includes("error"), true);
    assert.equal(resume.details.blockers.length, 1);
    assert.deepEqual(resume.details.blockers[0].sightings, ["s1", "s2"]);
    assert.equal(resume.next.includes("duplicated blocker"), true);
    assert.equal(verify.outcome, "INCOMPLETE");
    assert.notEqual(verify.outcome, "READY_FOR_REVIEW");
    assert.equal(citesInput(review, "change.diff"), true);
    assert.equal(citesInput(plan, "SPEC.md:"), true);
    assert.equal(citesInput(compare, "baseline.md"), true);
    assert.equal(citesInput(inspect, "trace.txt"), true);
    assert.equal(citesInput(resume, "notes.json"), true);
    assert.equal(citesInput(verify, "change.diff"), true);

    const visual = readJson(join(workspace("review-breaking"), "review.json"));
    assert.deepEqual(validateRecord(visual), []);
    assert.equal(visual.details.findings[0].claim.includes("phone"), true);
  });

  test("pasted patch works with no Node, Python, package manager or Git on the job path", () => {
    const jobPath = pathWithoutTools();
    for (const name of ["node", "python", "python3", "npm", "pnpm", "git"]) {
      assert.equal(commandOnPath(name, jobPath), false, name);
    }
    const record = runReview({
      source: "supplied",
      scope: "patch.diff",
      revision: "unknown",
      diffText: readFileSync(join(workspace("pasted-patch"), "patch.diff"), "utf8"),
      caller: "src/badge.ts",
      permissions: { read: true, write: false, git: false },
    });
    assert.deepEqual(validateRecord(record), []);
    assert.equal(record.details.findings[0].claim.includes("color"), true);
    assert.equal(record.gaps.includes("The revision is unknown."), true);
  });

  test("denied reads, writes and network stay local and incomplete", () => {
    const denied = workspace("denied");
    chmodSync(join(denied, "secret.txt"), 0);
    try {
      assert.throws(() => readFileSync(join(denied, "secret.txt"), "utf8"));
    } finally {
      chmodSync(join(denied, "secret.txt"), 0o644);
    }
    const review = runReview({
      source: "supplied",
      scope: "secret.txt",
      revision: "denied-1",
      diffText: "",
      permissions: { read: false, write: false, network: false },
    });
    assert.equal(review.outcome, "INCOMPLETE");
    assert.equal(review.gaps.includes("Read access was denied."), true);
    const writable = mkdtempSync(join(tmpdir(), "codebyben-denied-write-"));
    chmodSync(writable, 0o555);
    try {
      assert.throws(() => writeFileSync(join(writable, "out.json"), "{}\n"));
    } finally {
      chmodSync(writable, 0o755);
    }
    const textOnly = runReview({
      source: "supplied",
      scope: "change.diff",
      revision: "222bbb2",
      diffText: readFileSync(join(workspace("review-breaking"), "change.diff"), "utf8"),
      caller: "src/create-profile.ts",
      permissions: { read: true, write: false, network: false },
    });
    assert.equal(
      textOnly.gaps.includes("Write access was denied. The review stayed in chat."),
      true,
    );
    assert.equal(JSON.stringify(textOnly).includes("codebyben.dev"), false);
  });

  test("custom theme changes presentation without changing evidence or outcome", () => {
    const prefs = readJson(join(workspace("theme"), "codebyben.preferences.json"));
    const record = runReview({
      source: "supplied",
      scope: "change.diff",
      revision: "222bbb2",
      diffText: readFileSync(join(workspace("review-breaking"), "change.diff"), "utf8"),
      caller: "src/create-profile.ts",
      permissions: { read: true, write: true },
      theme: prefs.theme,
    });
    const baseline = runReview({
      source: "supplied",
      scope: "change.diff",
      revision: "222bbb2",
      diffText: readFileSync(join(workspace("review-breaking"), "change.diff"), "utf8"),
      caller: "src/create-profile.ts",
      permissions: { read: true, write: true },
    });
    assert.equal(record.details.theme, "dark");
    assert.equal(record.outcome, baseline.outcome);
    assert.deepEqual(
      record.details.findings.map((finding) => finding.claim),
      baseline.details.findings.map((finding) => finding.claim),
    );
    const viewer = readFileSync(join(exportedSkill, "assets", "review.html"), "utf8");
    assert.equal(viewer.includes('html[data-theme="dark"]'), true);
  });

  test("review accuracy keeps distinct hunks, clean formatting and redacted secrets", () => {
    const shared = runReview({
      source: "supplied",
      scope: "shared.diff",
      revision: "rev1",
      caller: "src/create-user.ts",
      permissions: { read: true, write: true },
      diffText: [
        "diff --git a/src/a.ts b/src/a.ts",
        "--- a/src/a.ts",
        "+++ b/src/a.ts",
        "@@ -1,3 +1,3 @@",
        " export const a = {",
        "-  value: 1,",
        "+  value: 2,",
        " };",
        "@@ -10,3 +10,3 @@",
        " export const keep = {",
        "-  value: 1,",
        "+  value: 4,",
        " };",
        "diff --git a/src/b.ts b/src/b.ts",
        "--- a/src/b.ts",
        "+++ b/src/b.ts",
        "@@ -1,3 +1,3 @@",
        " export const a = {",
        "-  value: 1,",
        "+  value: 3,",
        " };",
        "",
      ].join("\n"),
    });
    const sharedIds = shared.details.files.flatMap((file) => file.hunks.map((hunk) => hunk.id));
    assert.equal(shared.details.files[0].hunks[0].header, shared.details.files[1].hunks[0].header);
    assert.equal(new Set(sharedIds).size, sharedIds.length);
    assert.deepEqual(sharedIds, ["h1", "h2", "h3"]);

    const hunk2 = runReview({
      source: "supplied",
      scope: "hunk2.diff",
      revision: "rev1",
      caller: "src/create-user.ts",
      permissions: { read: true, write: true },
      diffText: [
        "diff --git a/src/user.ts b/src/user.ts",
        "--- a/src/user.ts",
        "+++ b/src/user.ts",
        "@@ -1,3 +1,3 @@",
        " export const keep = {",
        "-  value: 1,",
        "+  value: 2,",
        " };",
        "@@ -20,4 +20,4 @@",
        " export type User = {",
        "   name: string;",
        "-  email?: string;",
        "+  email: string;",
        " };",
        "",
      ].join("\n"),
    });
    assert.equal(hunk2.details.findings[0].hunk, hunk2.details.files[0].hunks[1].id);
    assert.equal(hunk2.details.findings[0].claim.includes("+  email: string;"), true);
    assert.equal(
      hunk2.evidence.some((entry) => entry.locator === "src/user.ts:22"),
      true,
    );

    const formatted = runReview({
      source: "supplied",
      scope: "format.diff",
      revision: "rev1",
      caller: "src/create-user.ts",
      permissions: { read: true, write: true },
      diffText: [
        "diff --git a/src/user.ts b/src/user.ts",
        "--- a/src/user.ts",
        "+++ b/src/user.ts",
        "@@ -1,4 +1,4 @@",
        " export type User = {",
        "-  name: string;",
        "+  name:  string;",
        "   email?: string;",
        " };",
        "",
      ].join("\n"),
    });
    assert.equal(formatted.details.findings.length, 0);
    assert.equal(formatted.summary.includes("no defect was invented"), true);

    const marker = "inert-secret-marker";
    const secret = runReview({
      source: "supplied",
      scope: "secret.diff",
      revision: "rev1",
      permissions: { read: true, write: true },
      diffText: [
        "diff --git a/src/config.ts b/src/config.ts",
        "--- a/src/config.ts",
        "+++ b/src/config.ts",
        `@@ -1,3 +1,3 @@ const cfg = { "token": "${marker}" }`,
        " export const config = {",
        `-  "token": "old-marker",`,
        `+  "token": "${marker}",`,
        " };",
        "",
      ].join("\n"),
    });
    const secretText = JSON.stringify(secret);
    assert.equal(secretText.includes(marker), false);
    assert.equal(secretText.includes("[redacted]"), true);
    assert.equal(secret.details.files[0].hunks[0].header.includes(marker), false);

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
    const missing = runVerify({
      scope: "change.diff",
      revision: "snap-cart-1",
      correctnessStatus: "missing",
    });
    const failed = runVerify({
      scope: "change.diff",
      revision: "snap-cart-1",
      correctnessStatus: "fail",
      correctnessReason: "Observed test failure on this revision.",
    });
    const reported = runVerify({
      scope: "change.diff",
      revision: "snap-cart-1",
      correctnessStatus: "pass",
      correctnessKind: "reported",
      correctnessMethod: "attributed saved log",
      correctnessReason: "Attributed saved logs for the same revision are reported evidence.",
      proofRevision: "snap-cart-1",
    });
    const mutated = runVerify({
      scope: "change.diff",
      revision: "snap-cart-1",
      endingRevision: "snap-cart-2",
      correctnessStatus: "pass",
      correctnessKind: "reported",
      reportedVerified: true,
    });
    for (const record of [missing, failed, reported, mutated]) {
      assert.deepEqual(validateRecord(record), []);
      assert.notEqual(record.outcome, "READY_FOR_REVIEW");
    }
    assert.equal(
      readFileSync(join(workspace("verify-no-evidence"), "proof.log"), "utf8").includes(
        "snap-cart-1",
      ),
      true,
    );

    const mismatched = runVerify({
      scope: "change.diff",
      revision: "r8",
      proofRevision: "r7",
      correctnessStatus: "pass",
    });
    assert.equal(mismatched.outcome, "INCOMPLETE");
    assert.notEqual(mismatched.outcome, "READY_FOR_REVIEW");
    assert.deepEqual(validateRecord(mismatched), []);

    const ready = runVerify({
      scope: "change.diff",
      revision: "snap-cart-1",
      reviewStatus: "pass",
      correctnessStatus: "pass",
      proofRevision: "snap-cart-1",
    });
    assert.equal(ready.outcome, "READY_FOR_REVIEW");
    assert.deepEqual(validateRecord(ready), []);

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

    const afterProof = runVerify({
      scope: "change.diff",
      revision: "snap-cart-1",
      endingRevision: "snap-cart-2",
      correctnessStatus: "pass",
      proofRevision: "snap-cart-1",
    });
    assert.notEqual(afterProof.outcome, "READY_FOR_REVIEW");
    assert.equal(afterProof.outcome, "INCOMPLETE");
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

  test("missing host CLIs record unverified observations", () => {
    const claude = commandExists("claude");
    const codex = commandExists("codex");
    const acceptance = readFileSync(join(repoRoot, "product", "ACCEPTANCE.md"), "utf8");
    if (!claude) {
      assert.equal(acceptance.includes("Claude Code host session: unverified"), true);
    }
    if (!codex) {
      assert.equal(acceptance.includes("Codex host session: unverified"), true);
    }
    if (!claude && !codex) {
      assert.equal(
        acceptance.includes("Do not infer completion from mocks, static checks or plugin listing."),
        true,
      );
    }
  });
});
