import { MAX_PROSE_BYTES } from "./ai-slop-lint-lib.mjs";

export const MAX_SWAP_LOCATIONS = 10;
const MAX_CONTRAST_SPANS = 200;

const DUPLICATE_KINDS = ["number", "url", "code"];
const UNITS = new Set(
  "ns us ms s sec min hr h B KB KiB MB MiB GB GiB TB TiB Hz kHz MHz GHz px x".split(" "),
);
const CONTRACTIONS = new Map([
  ["can't", "can"],
  ["cannot", "can"],
  ["won't", "will"],
  ["don't", "do"],
  ["doesn't", "does"],
  ["didn't", "did"],
  ["isn't", "is"],
  ["aren't", "are"],
  ["wasn't", "was"],
  ["weren't", "were"],
  ["shouldn't", "should"],
  ["mustn't", "must"],
  ["couldn't", "could"],
  ["wouldn't", "would"],
]);
const NEGATORS = new Set(["no", "none", "nor", "neither", "never", "not", "without"]);
const UPSTREAM_NEGATORS = new Set([...NEGATORS, ...CONTRACTIONS.keys(), "refuses", "rejects"]);
const DO_SUPPORT = new Set(["do", "does", "did"]);
const CLAUSE_JOINERS = new Set(["and", "but", "or", "while", "whereas"]);
const CLAUSE_BREAKS = new Set([...".,;:!?|()"]);
const BLOCK_START = /[ \t]*(?:[-*+][ \t]|[>#|]|\d{1,9}[.)][ \t])/y;
const BLOCK_LINE = /[ \t]*[#|]/y;
const ADDED_NEGATION =
  /^(\d{1,9}) negation\(s\) added \((\d{1,9}) -> (\d{1,9}); verify polarity did not flip\)$/;
const CURLY = "\u00e2\u0080\u0099";

const isDigit = (c) => c >= "0" && c <= "9";
const isAlpha = (c) => (c >= "a" && c <= "z") || (c >= "A" && c <= "Z");
const isAlnum = (c) => isDigit(c) || isAlpha(c);
const isSpace = (c) => c === " " || c === "\t" || c === "\n" || c === "\f" || c === "\r";

function toBytes(input) {
  if (!Buffer.isBuffer(input)) throw new Error("tool failure");
  if (input.length > MAX_PROSE_BYTES) throw new Error("input exceeds size cap");
  return input.toString("latin1");
}

function decode(bytes) {
  return Buffer.from(bytes, "latin1").toString("utf8");
}

function trimEnd(text, chars) {
  let end = text.length;
  while (end > 0 && chars.includes(text[end - 1])) end -= 1;
  return text.slice(0, end);
}

function bump(map, key) {
  map.set(key, (map.get(key) ?? 0) + 1);
}

function matchAt(pattern, text, index) {
  pattern.lastIndex = index;
  return pattern.test(text);
}

function scan(src) {
  const anchors = { number: new Map(), url: new Map(), code: new Map() };
  const negations = [];
  const clauses = [];
  let line = 1;
  let counted = 0;
  let words = [];
  let marks = [];
  let clauseLine = 1;
  let hardLine = matchAt(BLOCK_LINE, src, 0);

  const lineAt = (index) => {
    for (; counted < index; counted += 1) if (src[counted] === "\n") line += 1;
    return line;
  };
  const endClause = () => {
    if (words.length > 0) clauses.push({ key: words.join("\u0000"), marks, line: clauseLine });
    words = [];
    marks = [];
  };
  const pushWord = (word, index) => {
    if (words.length === 0 && marks.length === 0) clauseLine = lineAt(index);
    words.push(word);
  };
  const pushMark = (index) => {
    if (words.length === 0 && marks.length === 0) clauseLine = lineAt(index);
    marks.push(words.length);
  };

  let i = 0;
  while (i < src.length) {
    const c = src[i];
    const atLineStart = i === 0 || src[i - 1] === "\n";

    if (atLineStart && (src.startsWith("```", i) || src.startsWith("~~~", i))) {
      endClause();
      const close = src.indexOf(`\n${c}${c}${c}`, i + 3);
      if (close === -1) break;
      const eol = src.indexOf("\n", close + 4);
      if (eol === -1) break;
      i = eol;
      continue;
    }

    if (c === "`") {
      const start = i + 1;
      let close = start;
      while (
        close < src.length &&
        close - start <= 80 &&
        src[close] !== "`" &&
        src[close] !== "\n"
      ) {
        close += 1;
      }
      if (src[close] === "`" && close > start && close - start <= 80) {
        const span = decode(src.slice(start, close)).replace(
          /^\p{White_Space}+|\p{White_Space}+$/gu,
          "",
        );
        if (span) {
          bump(anchors.code, span);
          pushWord(`c${span}`, i);
        }
        i = close + 1;
        continue;
      }
    }

    if (c === "h" && (src.startsWith("https://", i) || src.startsWith("http://", i))) {
      const start = i;
      while (i < src.length && !isSpace(src[i]) && !")]>\"'".includes(src[i])) i += 1;
      const url = trimEnd(src.slice(start, i), ".,;!?:");
      bump(anchors.url, url);
      pushWord(`u${url}`, start);
      if (/[.;:!?,]/.test(src.slice(start + url.length, i))) endClause();
      continue;
    }

    const signed =
      c === "-" &&
      isDigit(src[i + 1]) &&
      (i === 0 || isSpace(src[i - 1]) || "([:".includes(src[i - 1]));
    if (signed || isDigit(c) || (c === "$" && isDigit(src[i + 1]))) {
      const start = i;
      if (!isDigit(c)) i += 1;
      while (
        i < src.length &&
        (isDigit(src[i]) || ((src[i] === "." || src[i] === ",") && isDigit(src[i + 1])))
      ) {
        i += 1;
      }
      if (src[i] === "%") i += 1;
      const numEnd = i;
      const unitStart = src[numEnd] === " " ? numEnd + 1 : numEnd;
      let unitEnd = unitStart;
      while (isAlpha(src[unitEnd])) unitEnd += 1;
      i = UNITS.has(src.slice(unitStart, unitEnd)) ? unitEnd : numEnd;
      if (!(atLineStart && src[numEnd] === "." && src[numEnd + 1] === " ")) {
        const token = src.slice(start, i);
        bump(anchors.number, token);
        pushWord(`n${token}`, start);
      }
      continue;
    }

    if (
      c === "-" &&
      src[i + 1] === "-" &&
      isAlpha(src[i + 2]) &&
      (i === 0 || isSpace(src[i - 1]) || src[i - 1] === "(")
    ) {
      const start = i;
      i += 2;
      while (isAlnum(src[i]) || src[i] === "-" || src[i] === "_") i += 1;
      pushWord(`f${src.slice(start, i)}`, start);
      continue;
    }

    if (isAlpha(c)) {
      const start = i;
      while (i < src.length) {
        if (isAlnum(src[i]) || "'_/.-".includes(src[i])) i += 1;
        else if (src.startsWith(CURLY, i)) i += 3;
        else break;
      }
      const full = src.slice(start, i);
      const raw = trimEnd(full, ".,;:-/");
      const word = raw.replaceAll(CURLY, "'").toLowerCase();
      if (UPSTREAM_NEGATORS.has(word)) negations.push(start);
      if (CONTRACTIONS.has(word)) {
        const base = CONTRACTIONS.get(word);
        if (!DO_SUPPORT.has(base)) pushWord(base, start);
        pushMark(start);
      } else if (NEGATORS.has(word)) {
        pushMark(start);
      } else if (CLAUSE_JOINERS.has(word)) {
        endClause();
      } else if (word && !DO_SUPPORT.has(word)) {
        pushWord(word, start);
      }
      if (full.slice(raw.length).includes(".")) endClause();
      continue;
    }

    if (c > "\u007f") {
      const start = i;
      while (i < src.length && src[i] > "\u007f") i += 1;
      for (const part of decode(src.slice(start, i)).match(/[\p{L}\p{M}\p{N}]+|[—–]/gu) ?? []) {
        if (part === "—" || part === "–") endClause();
        else pushWord(part.toLowerCase(), start);
      }
      continue;
    }

    if (c === "\n") {
      let next = i + 1;
      while (src[next] === " " || src[next] === "\t" || src[next] === "\r") next += 1;
      if (hardLine || src[next] === "\n" || matchAt(BLOCK_START, src, i + 1)) endClause();
      hardLine = matchAt(BLOCK_LINE, src, i + 1);
    } else if (CLAUSE_BREAKS.has(c)) {
      endClause();
    }
    i += 1;
  }
  endClause();
  return { anchors, negations, clauses };
}

function groupClauses(clauses) {
  const groups = new Map();
  for (const clause of clauses) {
    const group = groups.get(clause.key);
    if (group) group.push(clause);
    else groups.set(clause.key, [clause]);
  }
  return groups;
}

function findSwaps(before, after) {
  const lost = [];
  const gained = [];
  const moved = [];
  const afterGroups = groupClauses(after);
  for (const [key, oldClauses] of groupClauses(before)) {
    const newClauses = afterGroups.get(key);
    if (!newClauses || newClauses.length !== oldClauses.length) continue;
    const unmatched = new Map();
    for (const clause of oldClauses) bump(unmatched, clause.marks.join(","));
    const changedNew = [];
    for (const clause of newClauses) {
      const shape = clause.marks.join(",");
      const left = unmatched.get(shape) ?? 0;
      if (left > 0) unmatched.set(shape, left - 1);
      else changedNew.push(clause);
    }
    if (changedNew.length === 0) continue;
    const changedOld = [];
    for (const clause of oldClauses) {
      const shape = clause.marks.join(",");
      const left = unmatched.get(shape);
      if (left > 0) {
        unmatched.set(shape, left - 1);
        changedOld.push(clause);
      }
    }
    const byCount = (a, b) => a.marks.length - b.marks.length;
    changedOld.sort(byCount);
    changedNew.sort(byCount);
    changedNew.forEach((clause, index) => {
      const delta = clause.marks.length - changedOld[index].marks.length;
      if (delta > 0) gained.push(clause.line);
      else if (delta < 0) lost.push(clause.line);
      else moved.push(clause.line);
    });
  }
  const paired = Math.min(lost.length, gained.length);
  const lines = [...gained.slice(0, paired), ...moved].sort((a, b) => a - b);
  return { count: lines.length, lines: lines.slice(0, MAX_SWAP_LOCATIONS) };
}

function occursAtLeast(text, needle, wanted) {
  let at = text.indexOf(needle);
  for (let count = 0; at !== -1; at = text.indexOf(needle, at + needle.length)) {
    count += 1;
    if (count >= wanted) return true;
  }
  return false;
}

function countWithin(offsets, start, end) {
  let low = 0;
  let high = offsets.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (offsets[mid] < start) low = mid + 1;
    else high = mid;
  }
  let index = low;
  while (index < offsets.length && offsets[index] < end) index += 1;
  return index - low;
}

function isContrastExemption(report, oldSrc, newSrc, before, after) {
  const anchor = report.dropped_anchors.find((item) => item.kind === "negation");
  const match = anchor && ADDED_NEGATION.exec(anchor.value);
  if (!match) return false;
  const [delta, reportedOld, reportedNew] = match.slice(1).map(Number);
  const oldTotal = before.negations.length;
  const newTotal = after.negations.length;
  if (reportedNew !== newTotal || reportedNew - reportedOld !== delta) return false;
  if (newTotal !== oldTotal || reportedOld >= oldTotal) return false;
  if (report.resolved.some((id) => id.startsWith("core/contrast-"))) return false;
  if (report.introduced.some((finding) => finding.family === "contrast")) return false;

  const spans = report.remaining
    .filter((finding) => finding.family === "contrast")
    .map((finding) => finding.span)
    .sort((a, b) => a[0] - b[0]);
  if (spans.length > MAX_CONTRAST_SPANS) return false;
  const seen = new Map();
  let exempt = 0;
  let previousEnd = 0;
  for (const [start, end] of spans) {
    if (start < previousEnd || end <= start) return false;
    previousEnd = end;
    exempt += countWithin(after.negations, start, end);
    bump(seen, newSrc.slice(start, end));
  }
  if (exempt !== oldTotal - reportedOld) return false;
  if (oldSrc === newSrc) return true;
  for (const [text, count] of seen) {
    if (!occursAtLeast(oldSrc, text, count)) return false;
  }
  return true;
}

export function runFactGuard(oldBytes, newBytes, report, displayPath) {
  const oldSrc = toBytes(oldBytes);
  const newSrc = toBytes(newBytes);
  if (!/^[A-Za-z0-9._/-]+$/.test(displayPath)) throw new Error("tool failure");
  const before = scan(oldSrc);
  const after = scan(newSrc);

  const lostDuplicates = { number: 0, url: 0, code: 0 };
  for (const kind of DUPLICATE_KINDS) {
    for (const [value, count] of before.anchors[kind]) {
      const kept = after.anchors[kind].get(value) ?? 0;
      if (kept > 0 && kept < count) lostDuplicates[kind] += count - kept;
    }
  }
  const swaps = findSwaps(before.clauses, after.clauses);
  const contrastExemption = isContrastExemption(report, oldSrc, newSrc, before, after);
  const findingCount =
    DUPLICATE_KINDS.reduce((sum, kind) => sum + lostDuplicates[kind], 0) + swaps.count;

  const lines = [`fact guard: ${findingCount} finding(s) (advisory)`];
  for (const kind of DUPLICATE_KINDS) {
    if (lostDuplicates[kind] > 0) {
      lines.push(`  fact guard lost duplicate ${kind} x${lostDuplicates[kind]}`);
    }
  }
  if (swaps.count > 0) {
    lines.push(`  fact guard swapped negation x${swaps.count}`);
    for (const line of swaps.lines) {
      lines.push(`  fact guard swapped negation at ${displayPath}:${line}`);
    }
  }
  if (contrastExemption) {
    lines.push(
      "  fact guard note: added negation comes from a one-sided contrast exemption; total negation count is unchanged",
    );
  }
  return {
    lines,
    summary: {
      findingCount,
      lostDuplicates,
      swappedNegations: swaps.count,
      contrastExemption,
    },
  };
}
