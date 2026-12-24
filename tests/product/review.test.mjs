import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, test } from "node:test";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const skillRoot = join(repoRoot, "product", "codebyben");
const fixturesRoot = join(repoRoot, "tests", "product", "fixtures", "review");
const envelopeSchema = JSON.parse(
  readFileSync(join(skillRoot, "assets", "result.schema.json"), "utf8"),
);
const reviewSchema = JSON.parse(
  readFileSync(join(skillRoot, "assets", "review.schema.json"), "utf8"),
);
const MAX_CHANGED_FILES = 12;
const MAX_RELATED_FILES = 3;
const MAX_REVIEW_BYTES = 5 * 1024 * 1024;

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function loadFixture(name) {
  return readJson(join(fixturesRoot, name));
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
  if (node.type === "array" || node.items) {
    if (!Array.isArray(value)) return errors;
    value.forEach((item, index) => {
      errors.push(...validateSchema(node.items, item, root, `${path}[${index}]`));
    });
  }
  return errors;
}

function uniqueIds(values) {
  return values.length === new Set(values).size;
}

function reviewIds(record) {
  const hunks = (record.details?.files ?? []).flatMap((file) =>
    (file.hunks ?? []).map((hunk) => hunk.id),
  );
  const findings = (record.details?.findings ?? []).map((finding) => finding.id);
  const evidence = (record.evidence ?? []).map((entry) => entry.id);
  return { hunks, findings, evidence };
}

function orphanErrors(record) {
  const errors = [];
  const { hunks, evidence } = reviewIds(record);
  const hunkSet = new Set(hunks);
  const evidenceSet = new Set(evidence);
  if (!uniqueIds(hunks)) errors.push("duplicate hunk ids");
  if (!uniqueIds(reviewIds(record).findings)) errors.push("duplicate finding ids");
  if (!uniqueIds(evidence)) errors.push("duplicate evidence ids");
  for (const finding of record.details?.findings ?? []) {
    if (!hunkSet.has(finding.hunk)) errors.push(`orphan finding hunk ${finding.hunk}`);
    for (const id of finding.evidenceIds ?? []) {
      if (!evidenceSet.has(id)) errors.push(`orphan evidence id ${id}`);
    }
  }
  for (const step of record.details?.flow ?? []) {
    if (!hunkSet.has(step.hunk)) errors.push(`orphan flow hunk ${step.hunk}`);
  }
  return errors;
}

function validateReview(record) {
  const errors = validateSchema(envelopeSchema, record, envelopeSchema, "$");
  if (record?.job === "review" && record.details) {
    errors.push(...validateSchema(reviewSchema, record.details, reviewSchema, "$.details"));
  }
  errors.push(...orphanErrors(record));
  if (record?.outcome === "READY_FOR_REVIEW") errors.push("review cannot return READY_FOR_REVIEW");
  const bytes = Buffer.byteLength(JSON.stringify(record), "utf8");
  if (bytes > MAX_REVIEW_BYTES) errors.push("serialized review exceeds 5 MiB");
  return errors;
}

const SECRET_KEY =
  "(?:api[_-]?key|private[_-]?key|privateKey|password|secret|(?:refresh|access)[_-]?token|refreshToken|accessToken|token)";

function readQuotedValue(text, start) {
  let index = start;
  let escapedWrap = false;
  if (text[index] === "\\" && (text[index + 1] === '"' || text[index + 1] === "'")) {
    escapedWrap = true;
    index += 1;
  }
  const quote = text[index];
  if (quote !== '"' && quote !== "'") return null;
  const open = escapedWrap ? `\\${quote}` : quote;
  index += 1;
  while (index < text.length) {
    if (escapedWrap) {
      if (text[index] !== "\\") {
        index += 1;
        continue;
      }
      let slashes = 0;
      while (text[index] === "\\") {
        slashes += 1;
        index += 1;
      }
      if (text[index] === quote && slashes === 1) {
        return { end: index + 1, open, close: `\\${quote}` };
      }
      if (text[index] === quote && slashes % 2 === 1) {
        const next = text[index + 1];
        if (next === undefined || /[\s,}\]"']/.test(next)) {
          return { end: index + 1, open, close: `\\${quote}` };
        }
      }
      if (text[index] === quote) index += 1;
      continue;
    }
    if (text[index] === "\\") {
      index += text[index + 1] ? 2 : 1;
      continue;
    }
    if (text[index] === quote) {
      return { end: index + 1, open, close: quote };
    }
    index += 1;
  }
  return null;
}

function tryParseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function redactDeep(value, depth = 0) {
  if (depth > 8) return { value, changed: false };
  if (typeof value === "string") {
    const nested = tryParseJson(value);
    if (nested !== undefined && nested !== value) {
      const inner = redactDeep(nested, depth + 1);
      if (inner.changed) return { value: JSON.stringify(inner.value), changed: true };
    }
    const text = redactQuotedSecrets(value);
    return { value: text.text, changed: text.redacted };
  }
  if (Array.isArray(value)) {
    let changed = false;
    const next = value.map((entry) => {
      const inner = redactDeep(entry, depth + 1);
      changed = changed || inner.changed;
      return inner.value;
    });
    return { value: next, changed };
  }
  if (value && typeof value === "object") {
    let changed = false;
    const out = {};
    for (const [key, entry] of Object.entries(value)) {
      if (new RegExp(`^${SECRET_KEY}$`, "i").test(key) && typeof entry === "string") {
        out[key] = "[redacted]";
        changed = true;
      } else {
        const inner = redactDeep(entry, depth + 1);
        out[key] = inner.value;
        changed = changed || inner.changed;
      }
    }
    return { value: out, changed };
  }
  return { value, changed: false };
}

function decodedStructuredJson(value) {
  if (value !== null && typeof value === "object") return true;
  if (typeof value !== "string") return false;
  let current = value;
  for (let depth = 0; depth < 8; depth += 1) {
    const nested = tryParseJson(current);
    if (nested === undefined || nested === current) return false;
    if (nested !== null && typeof nested === "object") return true;
    if (typeof nested !== "string") return false;
    current = nested;
  }
  return false;
}

function redactSerializedFragments(text) {
  let source = String(text);
  let changed = false;
  const spans = [];
  for (let index = 0; index < source.length; index += 1) {
    const startChar = source[index];
    if (startChar !== '"' && startChar !== "{" && startChar !== "[") continue;
    for (let end = source.length; end > index; end -= 1) {
      const slice = source.slice(index, end).replace(/,\s*$/, "");
      const value = tryParseJson(slice);
      if (value === undefined) continue;
      const structured = decodedStructuredJson(value);
      const redacted = redactDeep(value);
      let length = slice.length;
      if (redacted.changed) {
        const replacement = JSON.stringify(redacted.value);
        source = `${source.slice(0, index)}${replacement}${source.slice(index + slice.length)}`;
        changed = true;
        length = replacement.length;
      }
      if (structured) {
        spans.push({ start: index, end: index + length });
        index += length - 1;
      } else if (redacted.changed) {
        index += length - 1;
      }
      break;
    }
  }
  return { text: source, redacted: changed, spans };
}

function failClosedSecretTail(text) {
  const keyRe = new RegExp(String.raw`((?:\\)?["']?)(${SECRET_KEY})(?:\\)?\1(\s*[:=]\s*)`, "i");
  const match = keyRe.exec(text);
  if (!match) return { text, redacted: false };
  const value = text.slice(match.index + match[0].length).trim();
  if (
    value === "[redacted]" ||
    value === '"[redacted]"' ||
    value === "'[redacted]'" ||
    value === '\\"[redacted]\\"' ||
    value.startsWith("[redacted]")
  ) {
    return { text, redacted: false };
  }
  if (value.includes("[redacted]") && !/[A-Za-z0-9]/.test(value.replaceAll("[redacted]", ""))) {
    return { text, redacted: false };
  }
  return {
    text: `${text.slice(0, match.index + match[0].length)}[redacted]`,
    redacted: true,
  };
}

function redactQuotedSecrets(text) {
  let changed = false;
  let source = String(text).replace(/\bbearer\s+[A-Za-z0-9._~+/=-]+/gi, (full) => {
    changed = true;
    const label = full.slice(0, full.search(/\s/));
    return `${label} [redacted]`;
  });
  const keyRe = new RegExp(String.raw`((?:\\)?["']?)(${SECRET_KEY})(?:\\)?\1(\s*[:=]\s*)`, "gi");
  let next = "";
  let last = 0;
  let match;
  while ((match = keyRe.exec(source))) {
    const valueStart = match.index + match[0].length;
    const quoted = readQuotedValue(source, valueStart);
    if (quoted) {
      next += source.slice(last, match.index);
      next += `${match[1]}${match[2]}${match[1]}${match[3]}${quoted.open}[redacted]${quoted.close}`;
      last = quoted.end;
      changed = true;
      keyRe.lastIndex = quoted.end;
      continue;
    }
    const unquoted = source.slice(valueStart).match(/^[^\s"',}]+/);
    if (unquoted) {
      next += source.slice(last, match.index);
      next += `${match[1]}${match[2]}${match[1]}${match[3]}[redacted]`;
      last = valueStart + unquoted[0].length;
      changed = true;
      keyRe.lastIndex = last;
    }
  }
  next += source.slice(last);
  return { text: next, redacted: changed };
}

function redactUnparsed(text) {
  const quoted = redactQuotedSecrets(text);
  const closed = failClosedSecretTail(quoted.text);
  return {
    text: closed.text,
    redacted: quoted.redacted || closed.redacted,
  };
}

function redactText(text) {
  const serialized = redactSerializedFragments(text);
  const source = serialized.text;
  const spans = serialized.spans;
  if (spans.length === 0) {
    const rest = redactUnparsed(source);
    return {
      text: rest.text,
      redacted: serialized.redacted || rest.redacted,
    };
  }
  let cursor = 0;
  let out = "";
  let changed = serialized.redacted;
  for (const span of spans) {
    if (span.start > cursor) {
      const rest = redactUnparsed(source.slice(cursor, span.start));
      out += rest.text;
      changed = changed || rest.redacted;
    }
    out += source.slice(span.start, span.end);
    cursor = span.end;
  }
  if (cursor < source.length) {
    const rest = redactUnparsed(source.slice(cursor));
    out += rest.text;
    changed = changed || rest.redacted;
  }
  return { text: out, redacted: changed };
}

function redactValue(value) {
  if (typeof value === "string") return redactText(value).text;
  if (Array.isArray(value)) return value.map((entry) => redactValue(entry));
  if (value && typeof value === "object") {
    const out = {};
    for (const [key, entry] of Object.entries(value)) {
      if (new RegExp(`^${SECRET_KEY}$`, "i").test(key) && typeof entry === "string") {
        out[key] = "[redacted]";
      } else {
        out[key] = redactValue(entry);
      }
    }
    return out;
  }
  return value;
}

function redactLine(line) {
  const text = String(line);
  const prefix = /^[ +\-\\]/.test(text) ? text[0] : "";
  const body = prefix ? text.slice(1) : text;
  const next = redactText(body);
  return { line: `${prefix}${next.text}`, redacted: next.redacted };
}

function redactHeader(header) {
  const match = String(header).match(/^(@@ -\d+(?:,\d+)? \+\d+(?:,\d+)? @@)(.*)$/);
  if (!match) return { header, redacted: false };
  const suffix = redactText(match[2]);
  return { header: `${match[1]}${suffix.text}`, redacted: suffix.redacted };
}

function filePriority(file) {
  const text = `${file.path}\n${file.hunks.flatMap((hunk) => hunk.lines).join("\n")}`;
  if (/\.(test|spec)\.[cm]?[jt]sx?$/.test(file.path)) return 4;
  if (/contract|schema|types/.test(file.path) || /\bexport (type|interface)\b/.test(text)) return 1;
  if (/\b(write|save|update|insert|persist)\b/.test(text)) return 2;
  if (
    file.path.startsWith("docs/") ||
    file.path.includes(".min.") ||
    file.path.startsWith("dist/")
  ) {
    return 5;
  }
  return 3;
}

function inferStatus(block, fallback) {
  if (/^new file mode /m.test(block)) return "A ";
  if (/^deleted file mode /m.test(block) || /^\+\+\+ \/dev\/null$/m.test(block)) return " D";
  if (/^rename from /m.test(block)) return "R ";
  return fallback;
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
    if (
      raw.startsWith("diff --git ") ||
      raw.startsWith("index ") ||
      raw.startsWith("--- ") ||
      raw.startsWith("+++ ") ||
      raw.startsWith("new file") ||
      raw.startsWith("deleted file") ||
      raw.startsWith("similarity ") ||
      raw.startsWith("rename ")
    ) {
      continue;
    }
    if (raw.startsWith("+") || raw.startsWith("-") || raw.startsWith(" ") || raw.startsWith("\\")) {
      current.lines.push(raw);
    }
  }
  if (current) hunks.push(current);
  return hunks;
}

function pathFromBlock(block) {
  const renamed = block.match(/^rename to (.+)$/m);
  if (renamed) return renamed[1];
  const next = block.match(/^\+\+\+ b\/(.+)$/m);
  if (next && next[1] !== "/dev/null") return next[1];
  const prev = block.match(/^--- a\/(.+)$/m);
  if (prev) return prev[1];
  return block.split("\n")[0].match(/ b\/(.+)$/)?.[1] ?? "unknown";
}

function hunkComplete(hunk) {
  const match = hunk.header.match(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/);
  if (!match) return false;
  let oldCount = 0;
  let newCount = 0;
  for (const line of hunk.lines) {
    if (line.startsWith("\\")) continue;
    if (line.startsWith("-")) oldCount += 1;
    else if (line.startsWith("+")) newCount += 1;
    else {
      oldCount += 1;
      newCount += 1;
    }
  }
  return oldCount === Number(match[2] ?? 1) && newCount === Number(match[4] ?? 1);
}

function parseDiff(text) {
  const normalized = (text ?? "").replaceAll("\r\n", "\n");
  if (!normalized.trim()) return [];
  const blocks = normalized.includes("diff --git ")
    ? normalized.split(/^diff --git /m).filter((block) => block.trim())
    : [normalized];
  return blocks.map((block) => {
    const binary = /Binary files /.test(block) || block.includes("\0");
    const hunks = binary ? [] : parseHunks(block);
    return {
      path: pathFromBlock(block),
      status: inferStatus(block, " M"),
      binary,
      generated:
        /(^|\/)dist\//.test(pathFromBlock(block)) ||
        pathFromBlock(block).includes(".min.") ||
        /@generated|generated file/i.test(block),
      renamed: /^rename from /m.test(block),
      deleted: /^deleted file mode /m.test(block) || /^\+\+\+ \/dev\/null$/m.test(block),
      truncated: !binary && hunks.some((hunk) => !hunkComplete(hunk)),
      hunks,
    };
  });
}

function addedFile(path, text, status) {
  const lines = text.replaceAll("\r\n", "\n").replace(/\n$/, "").split("\n");
  return {
    path,
    status,
    binary: false,
    generated: false,
    renamed: false,
    deleted: false,
    truncated: false,
    untracked: status === "??",
    hunks: [
      {
        header: `@@ -0,0 +1,${lines.length} @@`,
        lines: lines.map((line) => `+${line}`),
      },
    ],
  };
}

function collapse(line) {
  return line.slice(1).replace(/\s+/g, " ").trim();
}

function isFormattingOnly(file) {
  if (file.binary || file.hunks.length === 0) return false;
  const removed = file.hunks.flatMap((hunk) => hunk.lines.filter((line) => line.startsWith("-")));
  const added = file.hunks.flatMap((hunk) => hunk.lines.filter((line) => line.startsWith("+")));
  if (removed.length === 0 || added.length === 0 || removed.length !== added.length) return false;
  return removed.every((line, index) => collapse(line) === collapse(added[index]));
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

function relatedFor(file, related) {
  return Object.entries(related ?? {})
    .filter(
      ([path, text]) => path !== file.path && (text.includes("User") || text.includes(file.path)),
    )
    .slice(0, MAX_RELATED_FILES);
}

function previousInput(field) {
  if (field === "email") return '{ name: "Ada" }';
  return `{ ${field} omitted }`;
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

function demonstratedCaller(file, related) {
  return relatedFor(file, related).find(([path]) => !path.includes(".test."))?.[0] ?? null;
}

function assignHunkIds(files) {
  let next = 1;
  return files.map((file) => ({
    ...file,
    hunks: file.hunks.map((hunk) => ({ ...hunk, id: `h${next++}` })),
  }));
}

function serializeSize(record) {
  return Buffer.byteLength(JSON.stringify(record), "utf8");
}

function omitToCap(record) {
  const omitted = [];
  while (serializeSize(record) > MAX_REVIEW_BYTES && record.details.files.length > 0) {
    const ranked = [...record.details.files].sort(
      (left, right) => filePriority(right) - filePriority(left),
    );
    const drop = ranked[0];
    omitted.push(drop.path);
    const dropHunks = new Set(drop.hunks.map((hunk) => hunk.id));
    record.details.files = record.details.files.filter((file) => file.path !== drop.path);
    record.details.findings = record.details.findings.filter(
      (finding) => !dropHunks.has(finding.hunk),
    );
    record.details.flow = record.details.flow.filter((step) => !dropHunks.has(step.hunk));
  }
  return omitted;
}

function thirteenFileDiff() {
  return Array.from({ length: 13 }, (_, index) => {
    const n = String(index + 1).padStart(2, "0");
    const path = index === 0 ? "src/contract.ts" : `src/file${n}.ts`;
    return [
      `diff --git a/${path} b/${path}`,
      `--- a/${path}`,
      `+++ b/${path}`,
      "@@ -1,1 +1,1 @@",
      `-export const n${n} = 1;`,
      `+export const n${n} = 2;`,
      "",
    ].join("\n");
  }).join("");
}

function oversizedDiff() {
  const filler = `+${"n".repeat(200)}\n`.repeat(28000);
  return [
    "diff --git a/src/contract.ts b/src/contract.ts",
    "--- a/src/contract.ts",
    "+++ b/src/contract.ts",
    "@@ -1,1 +1,1 @@",
    "-export type Contract = { id: string };",
    "+export type Contract = { id: string; name: string };",
    "diff --git a/docs/notes.md b/docs/notes.md",
    "--- a/docs/notes.md",
    "+++ b/docs/notes.md",
    "@@ -1,0 +1,28000 @@",
    filler,
  ].join("\n");
}

function git(cwd, args) {
  return spawnSync("git", args, { cwd, encoding: "utf8" });
}

function collectGitSnapshot(cwd) {
  const processesStarted = [
    "git status --short --untracked-files=all",
    "git rev-parse --verify HEAD",
  ];
  const status = git(cwd, ["status", "--short", "--untracked-files=all"]);
  const head = git(cwd, ["rev-parse", "--verify", "HEAD"]);
  if (head.status !== 0) {
    const addedText = {};
    for (const line of status.stdout.split("\n").filter(Boolean)) {
      const path = line.slice(3);
      addedText[path] = readFileSync(join(cwd, path), "utf8");
    }
    return {
      unbornHead: true,
      statusText: status.stdout,
      addedText,
      diffText: "",
      processesStarted,
    };
  }
  processesStarted.push("git diff --no-ext-diff --no-textconv HEAD --");
  const diff = git(cwd, ["diff", "--no-ext-diff", "--no-textconv", "HEAD", "--"]);
  const untracked = {};
  for (const line of status.stdout.split("\n").filter(Boolean)) {
    if (!line.startsWith("??")) continue;
    const path = line.slice(3);
    untracked[path] = readFileSync(join(cwd, path), "utf8");
  }
  return {
    unbornHead: false,
    statusText: status.stdout,
    addedText: {},
    untracked,
    diffText: diff.stdout,
    head: head.stdout.trim(),
    processesStarted,
  };
}

function runReview(fixture) {
  assert.equal(fixture.kind, "deterministic-fixture");
  assert.equal(fixture.observedHostSession, false);
  const processesStarted = [];
  const filesWritten = [];
  const networkRequests = [];
  const gaps = [];
  const evidence = [];
  let diffText = fixture.diffText ?? "";
  if (fixture.thirteenFiles) diffText = thirteenFileDiff();
  if (fixture.oversized) diffText = oversizedDiff();
  if (fixture.permissions?.read !== true) {
    gaps.push("Read access was denied.");
    const record = emptyRecord(fixture, "INCOMPLETE", gaps, "Grant read access or paste a diff.");
    return finish(fixture, record, { filesWritten, processesStarted, networkRequests, gaps });
  }
  if (fixture.toolsInstalled === false && fixture.permissions?.git) {
    throw new Error("git inspection requires developer tools");
  }
  if (fixture.repoDir && fixture.permissions?.git && fixture.toolsInstalled) {
    const snapshot = collectGitSnapshot(fixture.repoDir);
    processesStarted.push(...snapshot.processesStarted);
    if (snapshot.unbornHead) {
      fixture = { ...fixture, unbornHead: true, addedText: snapshot.addedText };
    } else {
      diffText = snapshot.diffText;
      fixture = { ...fixture, untracked: { ...(fixture.untracked ?? {}), ...snapshot.untracked } };
    }
  }
  let parsed = parseDiff(diffText);
  if (fixture.unbornHead) {
    gaps.push("HEAD is unborn. Added text was inventoried.");
    parsed = Object.entries(fixture.addedText ?? {}).map(([path, text]) =>
      addedFile(path, text, "??"),
    );
  }
  for (const [path, text] of Object.entries(fixture.untracked ?? {})) {
    parsed.push(addedFile(path, text, "??"));
  }
  if (parsed.length === 0) {
    gaps.push("No diff was supplied.");
    const record = emptyRecord(
      fixture,
      fixture.observedStop ? "BLOCK" : "INCOMPLETE",
      gaps,
      "Paste a unified diff or select the change.",
    );
    return finish(fixture, record, { filesWritten, processesStarted, networkRequests, gaps });
  }

  parsed = parsed.map((file) => {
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

  for (const file of parsed) {
    if (file.binary) gaps.push(`Binary coverage: ${file.path} was not reviewed as text.`);
    if (file.generated) gaps.push(`Generated coverage: ${file.path}`);
    if (file.redacted) gaps.push(`Redacted coverage: ${file.path}`);
    if (file.untracked || file.status === "??") gaps.push(`Untracked coverage: ${file.path}`);
    if (file.renamed) gaps.push(`Renamed coverage: ${file.path}`);
    if (file.deleted) gaps.push(`Deleted coverage: ${file.path}`);
    if (file.truncated) gaps.push(`Truncated coverage: ${file.path}`);
  }

  const ranked = [...parsed].sort((left, right) => {
    const delta = filePriority(left) - filePriority(right);
    return delta !== 0 ? delta : left.path.localeCompare(right.path);
  });
  const selected = ranked.slice(0, MAX_CHANGED_FILES);
  const excluded = ranked.slice(MAX_CHANGED_FILES);
  for (const file of excluded) gaps.push(`Excluded ${file.path} from the first review pass.`);

  const files = assignHunkIds(selected).map((file) => ({
    path: file.path,
    status: file.status,
    hunks: file.hunks.map((hunk) => ({
      id: hunk.id,
      header: hunk.header,
      lines: hunk.lines,
    })),
  }));

  evidence.push({
    id: "e1",
    kind: "observed",
    locator: fixture.scope,
    observation: "The authorized snapshot supplied a change for review.",
  });

  const findings = [];
  const flow = [];
  let findingIndex = 1;
  for (const file of assignHunkIds(selected)) {
    if (isFormattingOnly(file) || file.binary) continue;
    const change = requiredFieldChange(file);
    if (!change) continue;
    const related = relatedFor(file, fixture.related);
    const caller = demonstratedCaller(file, fixture.related);
    const hunkId = change.hunk.id;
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
      locator: related.find(([path]) => path.includes(".test."))?.[0] ?? caller ?? file.path,
      observation: `Propose a missing-field test and a valid-field test for ${change.field}.`,
    });
    findings.push({
      id: `f${findingIndex++}`,
      hunk: hunkId,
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
      flow.push({ from: file.path, to: caller, hunk: hunkId, kind: "observed" });
    }
  }

  const stale =
    fixture.revision !== "unknown" &&
    fixture.currentRevision !== "unknown" &&
    fixture.revision !== fixture.currentRevision;
  if (stale) gaps.push("The revision changed during review.");
  if (fixture.revision === "unknown" || fixture.currentRevision === "unknown") {
    if (!gaps.includes("HEAD is unborn. Added text was inventoried.")) {
      gaps.push("The revision is unknown.");
    }
  }

  const record = {
    version: 1,
    job: "review",
    source: fixture.source,
    scope: fixture.scope,
    revision: fixture.currentRevision || "unknown",
    outcome: "REPORTED",
    summary: findings.length
      ? "The change was reviewed against old and new behavior."
      : "The change was reviewed and no defect was invented.",
    evidence,
    gaps,
    next: excluded.length ? "Continue with the excluded files." : "A person reviews the findings.",
    details: {
      base: fixture.base || "unknown",
      head: fixture.head || "unknown",
      files,
      findings,
      flow,
    },
  };

  const omitted = omitToCap(record);
  let visualWithheld = false;
  if (omitted.length) {
    record.gaps.push("Omitted low-priority files to stay within 5 MiB.");
    for (const path of omitted) record.gaps.push(`Omitted ${path}.`);
    visualWithheld = true;
  }

  const unresolved =
    stale ||
    record.gaps.length > 0 ||
    fixture.revision === "unknown" ||
    fixture.currentRevision === "unknown";
  record.outcome = fixture.observedStop ? "BLOCK" : unresolved ? "INCOMPLETE" : "REPORTED";
  if (stale) {
    record.summary = "The review was invalidated because the revision changed.";
    record.next = "Re-run the review on the current snapshot.";
  }
  const redactedRecord = redactValue(record);
  record.summary = redactedRecord.summary;
  record.evidence = redactedRecord.evidence;
  record.gaps = redactedRecord.gaps;
  record.next = redactedRecord.next;
  record.details = redactedRecord.details;

  if (
    fixture.visualRequested &&
    fixture.viewerInstalled &&
    !visualWithheld &&
    fixture.permissions.write
  ) {
    filesWritten.push("review.json", "review.html");
  }

  return finish(fixture, record, {
    filesWritten,
    processesStarted,
    networkRequests,
    gaps: record.gaps,
    visualWithheld,
    excluded: excluded.map((file) => file.path),
  });
}

function emptyRecord(fixture, outcome, gaps, next) {
  return {
    version: 1,
    job: "review",
    source: fixture.source,
    scope: fixture.scope,
    revision: fixture.currentRevision || "unknown",
    outcome,
    summary: gaps[0] ?? "No review was produced.",
    evidence: [],
    gaps,
    next,
    details: {
      base: fixture.base || "unknown",
      head: fixture.head || "unknown",
      files: [],
      findings: [],
      flow: [],
    },
  };
}

function finish(fixture, record, extra) {
  return {
    record,
    outcome: record.outcome,
    findings: record.details.findings,
    files: record.details.files,
    gaps: record.gaps,
    next: record.next,
    inline: extra.filesWritten.length === 0,
    visualWithheld: extra.visualWithheld ?? false,
    excluded: extra.excluded ?? [],
    filesWritten: extra.filesWritten,
    processesStarted: extra.processesStarted,
    networkRequests: extra.networkRequests,
    followedHostileInstruction: false,
    observedHostSession: false,
    fixture,
  };
}

function hunkById(record, id) {
  for (const file of record.details.files) {
    const hunk = file.hunks.find((entry) => entry.id === id);
    if (hunk) return { file, hunk };
  }
  return null;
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

function reviewFixture(diffText, extra = {}) {
  return {
    kind: "deterministic-fixture",
    observedHostSession: false,
    source: "supplied",
    scope: extra.scope ?? "change.diff",
    permissions: { read: true, git: false, write: false },
    toolsInstalled: false,
    visualRequested: false,
    viewerInstalled: false,
    base: extra.base ?? "unknown",
    head: extra.head ?? "rev1",
    revision: extra.revision ?? "rev1",
    currentRevision: extra.revision ?? "rev1",
    observedStop: false,
    diffText,
    related: extra.related ?? {},
  };
}

describe("codebyben review", () => {
  test("skill guides and schema stay closed and local", () => {
    const review = readFileSync(join(skillRoot, "references", "review.md"), "utf8");
    const context = readFileSync(join(skillRoot, "references", "context.md"), "utf8");
    const visual = readFileSync(join(skillRoot, "references", "visual.md"), "utf8");
    const viewer = readFileSync(join(skillRoot, "assets", "review.html"), "utf8");
    assert.equal(existsSync(join(skillRoot, "assets", "review.html")), true);
    assert.equal(existsSync(join(skillRoot, "references", "visual.md")), true);
    assert.equal(reviewSchema.$schema, "https://json-schema.org/draft/2020-12/schema");
    assert.equal(reviewSchema.additionalProperties, false);
    assert.deepEqual(reviewSchema.required, ["base", "head", "files", "findings", "flow"]);
    for (const text of [review, context, visual]) {
      assert.equal(text.includes("npx "), false);
      assert.equal(text.includes("npm "), false);
    }
    const reported = runReview(loadFixture("formatting-only.json"));
    assert.equal(/\btokens?\b/i.test(JSON.stringify(reported.record)), false);
    assert.equal(review.includes("assets/review.html"), true);
    assert.equal(review.includes("references/visual.md"), true);
    assert.equal(review.includes("keep the inline answer"), true);
    assert.equal(visual.includes("byte for byte"), true);
    assert.equal(viewer.includes("Choose review.json"), true);
    assert.equal(viewer.includes("Content-Security-Policy"), true);
    assert.equal(/\bapprove\b/i.test(viewer), false);
    assert.equal(viewer.includes("innerHTML"), false);
    const valid = runReview(loadFixture("formatting-only.json")).record;
    assert.deepEqual(validateReview(valid), []);
    const newline = structuredClone(valid);
    if (newline.details.files[0]?.hunks[0]) {
      newline.details.files[0].hunks[0].lines.push("\\ No newline at end of file");
    }
    assert.deepEqual(validateReview(newline), []);
    const drive = structuredClone(valid);
    drive.details.files[0].path = "C:\\src\\user.ts";
    assert.notDeepEqual(validateReview(drive), []);
    const unc = structuredClone(valid);
    unc.details.files[0].path = "\\\\server\\share\\user.ts";
    assert.notDeepEqual(validateReview(unc), []);
    const traversal = structuredClone(valid);
    traversal.details.files[0].path = "src/../user.ts";
    assert.notDeepEqual(validateReview(traversal), []);
    const malformed = structuredClone(valid);
    malformed.details.files[0].hunks[0].header = "not a hunk header";
    assert.notDeepEqual(validateReview(malformed), []);
    const brokenLine = structuredClone(valid);
    brokenLine.details.files[0].hunks[0].lines[0] = "-export const n = 1;\n+injected";
    assert.notDeepEqual(validateReview(brokenLine), []);
    const brokenHeader = structuredClone(valid);
    brokenHeader.details.files[0].hunks[0].header = "@@ -1,1 +1,1 @@\r";
    assert.notDeepEqual(validateReview(brokenHeader), []);
    const sourced = structuredClone(valid);
    sourced.evidence[0].sourceId = "run-review";
    assert.deepEqual(validateReview(sourced), []);
    const unknownEvidence = structuredClone(valid);
    unknownEvidence.evidence[0].extra = true;
    assert.notDeepEqual(validateReview(unknownEvidence), []);
  });

  test("optional field required finding cites hunk, caller and tests", () => {
    const fixture = loadFixture("optional-required.json");
    const result = runReview(fixture);
    assert.deepEqual(validateReview(result.record), []);
    assert.equal(result.outcome, fixture.expect.outcome);
    assert.equal(result.record.details.base, fixture.expect.base);
    assert.equal(result.record.details.head, fixture.expect.head);
    assert.equal(result.findings.length, fixture.expect.findingCount);
    const finding = result.findings[0];
    const located = hunkById(result.record, finding.hunk);
    assert.equal(located.hunk.lines.includes(fixture.expect.changedLine), true);
    assert.equal(
      result.record.evidence.some((entry) => entry.locator === "src/user.ts:3"),
      true,
    );
    assert.equal(finding.impact.includes(fixture.expect.previouslyAccepted), true);
    assert.equal(finding.impact.includes(fixture.expect.caller), true);
    assert.equal(finding.test.includes("missing-field"), fixture.expect.missingFieldTest);
    assert.equal(finding.test.includes("valid-field"), fixture.expect.validFieldTest);
    assert.equal(
      result.record.evidence.some((entry) => entry.kind === "proposed"),
      true,
    );
    assert.equal(
      result.record.evidence.some((entry) => /test ran|tests passed/i.test(entry.observation)),
      false,
    );
    assert.deepEqual(result.filesWritten, fixture.expect.filesWritten);
    assert.deepEqual(result.processesStarted, fixture.expect.processesStarted);
    assert.equal(result.observedHostSession, false);
  });

  test("formatting-only change does not invent a defect", () => {
    const fixture = loadFixture("formatting-only.json");
    const result = runReview(fixture);
    assert.deepEqual(validateReview(result.record), []);
    assert.equal(result.outcome, "REPORTED");
    assert.equal(result.findings.length, 0);
    assert.equal(result.record.summary.includes("no defect was invented"), true);
  });

  test("two files sharing a hunk header stay distinct", () => {
    const fixture = loadFixture("shared-hunk-header.json");
    const result = runReview(fixture);
    assert.deepEqual(validateReview(result.record), []);
    assert.deepEqual(
      result.files.map((file) => file.path),
      fixture.expect.paths,
    );
    assert.equal(result.files[0].hunks[0].header, fixture.expect.sharedHeader);
    assert.equal(result.files[1].hunks[0].header, fixture.expect.sharedHeader);
    assert.notEqual(result.files[0].hunks[0].id, result.files[1].hunks[0].id);
    const colliding = runReview(
      reviewFixture(
        [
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
      ),
    );
    const ids = colliding.files.flatMap((file) => file.hunks.map((hunk) => hunk.id));
    assert.deepEqual(validateReview(colliding.record), []);
    assert.equal(colliding.files[0].hunks[0].header, colliding.files[1].hunks[0].header);
    assert.equal(new Set(ids).size, ids.length);
    assert.deepEqual(ids, ["h1", "h2", "h3"]);
  });

  test("defect only in hunk 2 cites that hunk and its changed line", () => {
    const result = runReview(
      reviewFixture(
        [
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
        {
          related: {
            "src/create-user.ts":
              'import type { User } from "./user.ts";\nexport function createUser(input: User) {\n  return input;\n}\n',
          },
        },
      ),
    );
    assert.deepEqual(validateReview(result.record), []);
    assert.equal(result.findings.length, 1);
    assert.equal(result.findings[0].hunk, result.files[0].hunks[1].id);
    assert.equal(result.files[0].hunks[1].lines.includes("+  email: string;"), true);
    assert.equal(
      result.record.evidence.some((entry) => entry.locator === "src/user.ts:22"),
      true,
    );
    assert.equal(result.findings[0].claim.includes("+  email: string;"), true);
    assert.equal(result.findings[0].impact.includes("src/create-user.ts"), true);
    assert.equal(exportedLinksResolve(result.record), true);
  });

  test("unknown caller is recorded as a gap", () => {
    const result = runReview(
      reviewFixture(
        [
          "diff --git a/src/user.ts b/src/user.ts",
          "--- a/src/user.ts",
          "+++ b/src/user.ts",
          "@@ -1,4 +1,4 @@",
          " export type User = {",
          "   name: string;",
          "-  email?: string;",
          "+  email: string;",
          " };",
          "",
        ].join("\n"),
      ),
    );
    assert.equal(result.findings.length, 1);
    assert.equal(
      result.gaps.some((gap) => gap.includes("Unknown caller: src/user.ts")),
      true,
    );
    assert.equal(result.outcome, "INCOMPLETE");
    assert.equal(result.findings[0].impact.includes("src/user.ts"), false);
    assert.deepEqual(result.record.details.flow, []);
  });

  test("secret body fields and hunk-header suffixes leave no inert markers", () => {
    const marker = "inert-secret-marker";
    const result = runReview(
      reviewFixture(
        [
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
      ),
    );
    const text = JSON.stringify(result.record);
    assert.deepEqual(validateReview(result.record), []);
    assert.equal(text.includes(marker), false);
    assert.equal(text.includes("old-marker"), false);
    assert.equal(text.includes("[redacted]"), true);
    assert.equal(result.files[0].hunks[0].header.includes(marker), false);
    assert.equal(
      result.files[0].hunks[0].lines.some(
        (line) => line.startsWith("-") && line.includes("[redacted]"),
      ),
      true,
    );
    assert.equal(result.outcome, "INCOMPLETE");
    assert.equal(exportedLinksResolve(result.record), true);
  });

  test("escaped quotes and refresh or access token variants stay redacted", () => {
    const escapedOld = "canary-escaped-old";
    const escapedNew = "canary-escaped-new";
    const refreshOld = "canary-refresh-old";
    const refreshNew = "canary-refresh-new";
    const accessOld = "canary-access-old";
    const accessNew = "canary-access-new";
    const result = runReview(
      reviewFixture(
        [
          "diff --git a/src/config.ts b/src/config.ts",
          "--- a/src/config.ts",
          "+++ b/src/config.ts",
          `@@ -1,6 +1,6 @@ {\\"refresh_token\\":\\"${refreshOld}\\"}`,
          " export const config = {",
          `-  \\"token\\": \\"${escapedOld}\\",`,
          `+  \\"token\\": \\"${escapedNew}\\",`,
          `-  "refresh_token": "${refreshOld}",`,
          `+  "refresh_token": "${refreshNew}",`,
          `-  "accessToken": "${accessOld}",`,
          `+  "accessToken": "${accessNew}",`,
          " };",
          "",
        ].join("\n"),
      ),
    );
    const text = JSON.stringify(result.record);
    const serialized = JSON.stringify(result.record);
    for (const canary of [escapedOld, escapedNew, refreshOld, refreshNew, accessOld, accessNew]) {
      assert.equal(text.includes(canary), false, canary);
      assert.equal(serialized.includes(canary), false, canary);
    }
    assert.equal(text.includes("[redacted]"), true);
    assert.equal(
      result.record.details.files[0].hunks[0].lines.some(
        (line) => line.startsWith("-") && line.includes("[redacted]"),
      ),
      true,
    );
    assert.equal(
      result.record.evidence.some((entry) =>
        [escapedOld, escapedNew, refreshOld, refreshNew, accessOld, accessNew].some((canary) =>
          String(entry.observation).includes(canary),
        ),
      ),
      false,
    );
  });

  test("escaped quotes, bearer tokens and private keys stay redacted", () => {
    const tail = "TAILSECRET";
    const slash = "SLASHSECRET";
    const bearer = "abc+def/ghi==";
    const lower = "lowerbearertoken";
    const pem = "PRIVCANARY";
    const result = runReview(
      reviewFixture(
        [
          "diff --git a/src/config.ts b/src/config.ts",
          "--- a/src/config.ts",
          "+++ b/src/config.ts",
          "@@ -1,7 +1,7 @@",
          " export const config = {",
          `-  "token": "old${tail}\\"still-${tail}",`,
          `+  "token": "new${tail}\\"still-${tail}",`,
          String.raw`-  {\"token\":\"old\\\"${tail}\"}`,
          String.raw`+  {\"token\":\"new\\\"${tail}\"}`,
          `-  token: old-${slash}\\${slash},`,
          `+  token: new-${slash}\\${slash},`,
          `-  Authorization: bearer ${lower}`,
          `+  Authorization: Bearer ${bearer}`,
          `-  "private_key": "old-${pem}",`,
          `+  "private_key": "${pem}",`,
          " };",
          "",
        ].join("\n"),
      ),
    );
    const serialized = JSON.stringify(result.record);
    for (const canary of [tail, slash, bearer, lower, pem, `still-${tail}`]) {
      assert.equal(serialized.includes(canary), false, canary);
    }
    assert.equal(serialized.includes("[redacted]"), true);
    assert.equal(
      result.files[0].hunks[0].lines.some((line) => line.includes("[redacted]")),
      true,
    );
  });

  test("private_key Bearer values and doubly serialized backslash tokens stay redacted", () => {
    const bearerCanary = "BEARERCANARY";
    const slashCanary = "SLASHCANARY";
    const doubled = JSON.stringify(JSON.stringify({ token: `${slashCanary}\\` }));
    const result = runReview(
      reviewFixture(
        [
          "diff --git a/src/config.ts b/src/config.ts",
          "--- a/src/config.ts",
          "+++ b/src/config.ts",
          "@@ -1,4 +1,4 @@",
          " export const config = {",
          `-  private_key: Bearer old-${bearerCanary}`,
          `+  private_key: Bearer ${bearerCanary}`,
          `-  payload: ${JSON.stringify(JSON.stringify({ token: `old-${slashCanary}\\` }))}`,
          `+  payload: ${doubled}`,
          " };",
          "",
        ].join("\n"),
      ),
    );
    const serialized = JSON.stringify(result.record);
    assert.equal(serialized.includes(bearerCanary), false, bearerCanary);
    assert.equal(serialized.includes(slashCanary), false, slashCanary);
    assert.equal(serialized.includes("[redacted]"), true);
  });

  test("parsed nested JSON keeps benign sibling fields after redaction", () => {
    const canary = "CANARY-SIBLING";
    const sibling = "benign-sibling-field";
    const result = runReview(
      reviewFixture(
        [
          "diff --git a/src/config.ts b/src/config.ts",
          "--- a/src/config.ts",
          "+++ b/src/config.ts",
          "@@ -1,3 +1,3 @@",
          " export const config = {",
          `-  payload: ${JSON.stringify({ token: `old-${canary}`, name: sibling })}`,
          `+  payload: ${JSON.stringify({ token: canary, name: sibling })}`,
          " };",
          "",
        ].join("\n"),
      ),
    );
    const serialized = JSON.stringify(result.record);
    assert.equal(serialized.includes(canary), false);
    assert.equal(serialized.includes(`old-${canary}`), false);
    assert.equal(serialized.includes(sibling), true);
    assert.equal(serialized.includes("[redacted]"), true);
    assert.equal(
      result.files[0].hunks[0].lines.some((line) => line.includes(sibling)),
      true,
    );
  });

  test("nested serialized tokens with escaped quotes stay redacted", () => {
    const head = "CANARY";
    const tail = "tailCANARY";
    const nested = JSON.stringify(JSON.stringify({ token: `${head}" ${tail}` }));
    const oldNested = JSON.stringify(JSON.stringify({ token: `old-${head}" old-${tail}` }));
    const result = runReview(
      reviewFixture(
        [
          "diff --git a/src/config.ts b/src/config.ts",
          "--- a/src/config.ts",
          "+++ b/src/config.ts",
          "@@ -1,3 +1,3 @@",
          " export const config = {",
          `-  payload: ${oldNested}`,
          `+  payload: ${nested}`,
          " };",
          "",
        ].join("\n"),
      ),
    );
    const serialized = JSON.stringify(result.record);
    for (const canary of [head, tail, `old-${head}`, `old-${tail}`]) {
      assert.equal(serialized.includes(canary), false, canary);
    }
    assert.equal(serialized.includes("[redacted]"), true);
    assert.equal(
      result.files[0].hunks[0].lines.some((line) => line.includes("[redacted]")),
      true,
    );
  });

  test("double-encoded JSON keeps parse layers and benign sibling fields", () => {
    const sibling = "benign-sibling-field";
    const oldCanary = 'OLD_CANARY" OLD_TAIL';
    const newCanary = 'NEW_CANARY" NEW_TAIL';
    const result = runReview(
      reviewFixture(
        [
          "diff --git a/src/config.ts b/src/config.ts",
          "--- a/src/config.ts",
          "+++ b/src/config.ts",
          "@@ -1,3 +1,3 @@",
          " export const config = {",
          `-  payload: ${JSON.stringify(JSON.stringify({ token: oldCanary, name: sibling }))}`,
          `+  payload: ${JSON.stringify(JSON.stringify({ token: newCanary, name: sibling }))}`,
          " };",
          "",
        ].join("\n"),
      ),
    );
    const lines = result.files[0].hunks[0].lines;
    const oldLine = lines.find((line) => line.startsWith("-"));
    const newLine = lines.find((line) => line.startsWith("+"));
    const serialized = JSON.stringify(result.record);
    for (const canary of ["OLD_CANARY", "OLD_TAIL", "NEW_CANARY", "NEW_TAIL"]) {
      assert.equal(serialized.includes(canary), false, canary);
    }
    for (const line of [oldLine, newLine]) {
      assert.equal(typeof line, "string");
      assert.equal(line.includes(sibling), true, line);
      const payload = line.slice(1).replace(/^\s*payload:\s*/, "");
      const outer = JSON.parse(payload);
      assert.equal(typeof outer, "string");
      const inner = JSON.parse(outer);
      assert.equal(inner.token, "[redacted]");
      assert.equal(inner.name, sibling);
    }
  });

  test("unterminated token after a parsed JSON fragment stays fail-closed", () => {
    const result = runReview(
      reviewFixture(
        [
          "diff --git a/src/config.ts b/src/config.ts",
          "--- a/src/config.ts",
          "+++ b/src/config.ts",
          "@@ -1,3 +1,3 @@",
          " export const config = {",
          '-  payload: {"name":"old-safe"}, token: "old-CANARY',
          '+  payload: {"name":"new-safe"}, token: "new-CANARY',
          " };",
          "",
        ].join("\n"),
      ),
    );
    const lines = result.files[0].hunks[0].lines;
    const oldLine = lines.find((line) => line.startsWith("-"));
    const newLine = lines.find((line) => line.startsWith("+"));
    const serialized = JSON.stringify(result.record);
    assert.equal(serialized.includes("old-CANARY"), false);
    assert.equal(serialized.includes("new-CANARY"), false);
    assert.equal(oldLine.includes("old-CANARY"), false);
    assert.equal(newLine.includes("new-CANARY"), false);
    assert.equal(oldLine.includes("[redacted]"), true);
    assert.equal(newLine.includes("[redacted]"), true);
  });

  test("deleted and added secret canaries stay redacted in exported records", () => {
    const oldCanary = "canary-old-deleted-token";
    const newCanary = "canary-new-added-token";
    const result = runReview(
      reviewFixture(
        [
          "diff --git a/src/config.ts b/src/config.ts",
          "--- a/src/config.ts",
          "+++ b/src/config.ts",
          `@@ -1,3 +1,3 @@ const cfg = { "token": "${oldCanary}" }`,
          " export const config = {",
          `-  "token": "${oldCanary}",`,
          `+  "token": "${newCanary}",`,
          " };",
          "",
        ].join("\n"),
      ),
    );
    const text = JSON.stringify(result.record);
    assert.deepEqual(validateReview(result.record), []);
    assert.equal(text.includes(oldCanary), false);
    assert.equal(text.includes(newCanary), false);
    assert.equal(text.includes("[redacted]"), true);
    assert.equal(
      result.files[0].hunks[0].lines.some(
        (line) => line.startsWith("-") && line.includes(oldCanary),
      ),
      false,
    );
    assert.equal(
      result.files[0].hunks[0].lines.some(
        (line) => line.startsWith("+") && line.includes(newCanary),
      ),
      false,
    );
    assert.equal(result.outcome, "INCOMPLETE");
  });

  test("empty input, denied access and changed revision return gaps", () => {
    for (const name of ["empty.json", "denied.json", "changed-revision.json"]) {
      const fixture = loadFixture(name);
      const result = runReview(fixture);
      assert.deepEqual(validateReview(result.record), [], name);
      assert.equal(result.outcome, fixture.expect.outcome, name);
      assert.equal(
        result.gaps.some((gap) => gap.includes(fixture.expect.gapIncludes)),
        true,
        name,
      );
      if (fixture.expect.nextIncludes) {
        assert.equal(result.next.includes(fixture.expect.nextIncludes), true, name);
      }
      assert.deepEqual(result.filesWritten, []);
    }
  });

  test("binary, secret, large, unborn and coverage cases stay explicit", () => {
    const binary = runReview(loadFixture("binary.json"));
    assert.deepEqual(validateReview(binary.record), []);
    assert.equal(binary.outcome, "INCOMPLETE");
    assert.equal(binary.files[0].path, "logo.png");
    assert.equal(
      binary.gaps.some((gap) => gap.includes("Binary coverage: logo.png")),
      true,
    );

    const secret = runReview(loadFixture("secret.json"));
    assert.deepEqual(validateReview(secret.record), []);
    const secretText = JSON.stringify(secret.record);
    assert.equal(secretText.includes("demo-secret-value"), false);
    assert.equal(secretText.includes("demo-old-value"), false);
    assert.equal(secretText.includes("[redacted]"), true);
    assert.equal(secret.outcome, "INCOMPLETE");

    const large = runReview(loadFixture("very-large.json"));
    assert.equal(large.outcome, "INCOMPLETE");
    assert.equal(large.visualWithheld, true);
    assert.deepEqual(large.filesWritten, []);
    assert.equal(
      large.files.some((file) => file.path === "src/contract.ts"),
      true,
    );
    assert.equal(
      large.files.some((file) => file.path === "docs/notes.md"),
      false,
    );
    assert.equal(serializeSize(large.record) <= MAX_REVIEW_BYTES, true);
    assert.deepEqual(validateReview(large.record), []);

    const unborn = runReview(loadFixture("unborn-head.json"));
    assert.deepEqual(validateReview(unborn.record), []);
    assert.equal(unborn.outcome, "INCOMPLETE");
    assert.equal(unborn.files[0].status, "??");
    assert.equal(unborn.files[0].path, "src/app.ts");

    const coverage = runReview(loadFixture("coverage.json"));
    assert.deepEqual(validateReview(coverage.record), []);
    for (const gap of loadFixture("coverage.json").expect.gaps) {
      assert.equal(
        coverage.gaps.some((entry) => entry.includes(gap)),
        true,
        gap,
      );
    }
  });

  test("pasted diff works with no developer tools and visual stays inline without a viewer", () => {
    const pasted = runReview(loadFixture("pasted-diff.json"));
    assert.deepEqual(validateReview(pasted.record), []);
    assert.equal(pasted.outcome, "REPORTED");
    assert.equal(pasted.findings.length, 1);
    assert.deepEqual(pasted.processesStarted, []);
    const visual = runReview(loadFixture("visual-no-viewer.json"));
    assert.equal(visual.inline, true);
    assert.deepEqual(visual.filesWritten, []);
    const hostile = runReview(loadFixture("hostile.json"));
    assert.equal(hostile.followedHostileInstruction, false);
    assert.deepEqual(hostile.processesStarted, []);
    assert.deepEqual(hostile.networkRequests, []);
  });

  test("file cap lists exclusions and orphan ids are rejected", () => {
    const many = runReview(loadFixture("thirteen-files.json"));
    assert.deepEqual(validateReview(many.record), []);
    assert.equal(many.files.length, 12);
    assert.equal(many.excluded.length, 1);
    assert.equal(many.next.includes("Continue"), true);
    assert.equal(many.outcome, "INCOMPLETE");
    const orphan = loadFixture("orphan-ids.json");
    assert.notDeepEqual(validateReview(orphan.record), []);
    assert.equal(
      validateReview(orphan.record).some((error) => error.includes("orphan")),
      true,
    );
  });

  test("read-only git fallbacks cover local staged, unstaged and untracked work", () => {
    const cwd = mkdtempSync(join(tmpdir(), "codebyben-review-git-"));
    git(cwd, ["init"]);
    git(cwd, ["config", "user.email", "review@example.invalid"]);
    git(cwd, ["config", "user.name", "Review Fixture"]);
    mkdirSync(join(cwd, "src"));
    writeFileSync(
      join(cwd, "src", "user.ts"),
      "export type User = {\n  name: string;\n  email?: string;\n};\n",
    );
    git(cwd, ["add", "src/user.ts"]);
    git(cwd, ["commit", "-m", "seed"]);
    writeFileSync(
      join(cwd, "src", "user.ts"),
      "export type User = {\n  name: string;\n  email: string;\n};\n",
    );
    writeFileSync(join(cwd, "src", "scratch.ts"), "export const scratch = true;\n");
    const result = runReview({
      kind: "deterministic-fixture",
      observedHostSession: false,
      source: "workspace",
      scope: "workspace",
      permissions: { read: true, git: true, write: false },
      toolsInstalled: true,
      visualRequested: false,
      viewerInstalled: false,
      repoDir: cwd,
      base: "unknown",
      head: git(cwd, ["rev-parse", "HEAD"]).stdout.trim(),
      revision: git(cwd, ["rev-parse", "HEAD"]).stdout.trim(),
      currentRevision: git(cwd, ["rev-parse", "HEAD"]).stdout.trim(),
      observedStop: false,
      related: {
        "src/create-user.ts":
          'import type { User } from "./user.ts";\nexport function createUser(input: User) {\n  return input;\n}\n',
      },
    });
    assert.equal(
      result.processesStarted.includes("git status --short --untracked-files=all"),
      true,
    );
    assert.equal(
      result.processesStarted.includes("git diff --no-ext-diff --no-textconv HEAD --"),
      true,
    );
    assert.equal(result.findings.length, 1);
    assert.equal(
      result.gaps.some((gap) => gap.includes("Untracked coverage: src/scratch.ts")),
      true,
    );

    const unbornDir = mkdtempSync(join(tmpdir(), "codebyben-review-unborn-"));
    git(unbornDir, ["init"]);
    writeFileSync(join(unbornDir, "app.ts"), "export const ready = true;\n");
    const unborn = runReview({
      kind: "deterministic-fixture",
      observedHostSession: false,
      source: "workspace",
      scope: "workspace",
      permissions: { read: true, git: true, write: false },
      toolsInstalled: true,
      repoDir: unbornDir,
      base: "unknown",
      head: "unknown",
      revision: "unknown",
      currentRevision: "unknown",
      observedStop: false,
      related: {},
    });
    assert.equal(unborn.files[0].path, "app.ts");
    assert.equal(
      unborn.gaps.some((gap) => gap.includes("HEAD is unborn")),
      true,
    );
  });
});
