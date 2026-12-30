import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { MAX_SWAP_LOCATIONS, runFactGuard } from "../scripts/ai-slop-lint-fact-guard.mjs";
import { MAX_PROSE_BYTES, PUBLIC_PROSE_FILES } from "../scripts/ai-slop-lint-lib.mjs";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const fixture = (name) =>
  readFileSync(join(repoRoot, "tests", "fixtures", "prose-check", name), "utf8");

function report(overrides = {}) {
  return { dropped_anchors: [], resolved: [], introduced: [], remaining: [], ...overrides };
}

function guard(before, after, overrides) {
  return runFactGuard(Buffer.from(before), Buffer.from(after), report(overrides), "README.md");
}

const duplicates = (before, after) => guard(before, after).summary.lostDuplicates;
const swaps = (before, after) => guard(before, after).summary.swappedNegations;
const none = { number: 0, url: 0, code: 0 };

describe("fact guard duplicates", () => {
  test("counts lost repeats of numbers, URLs and inline code", () => {
    assert.deepEqual(
      duplicates(fixture("duplicate-number-old.md"), fixture("duplicate-number-new.md")),
      { ...none, number: 1 },
    );
    assert.deepEqual(
      duplicates(
        "See https://example.org/a and [docs](https://example.org/a).",
        "See https://example.org/a.",
      ),
      { ...none, url: 1 },
    );
    assert.deepEqual(duplicates("Run `build`, `build` and `build`.", "Run `build`."), {
      ...none,
      code: 2,
    });
    assert.deepEqual(duplicates("Use 99.9% or 99.9%, $20 or $20.", "Use 99.9% or $20."), {
      ...none,
      number: 2,
    });
  });

  test("leaves full removals, additions and reordering alone", () => {
    assert.deepEqual(duplicates("Take 5 and 5.", "Take some."), none);
    assert.deepEqual(duplicates("Take 5.", "Take 5 and 5."), none);
    assert.deepEqual(duplicates("`a` then `b` then `a`", "`b` then `a` then `a`"), none);
    assert.equal(
      guard(fixture("good.md"), fixture("revised-preserved.md")).summary.findingCount,
      0,
    );
    assert.equal(guard(fixture("good.md"), fixture("revised-dropped.md")).summary.findingCount, 0);
  });

  test("ignores list markers, fenced code and digits inside other anchors", () => {
    assert.deepEqual(duplicates("1. one\n1. two\nKeep 1 here.", "Keep 1 here."), none);
    assert.deepEqual(duplicates("Keep 7.\n```\n7 7\n```\n~~~\n7\n~~~", "Keep 7."), none);
    assert.deepEqual(duplicates("Keep 7.\n```\n7 7", "Keep 7."), none);
    assert.deepEqual(duplicates("Keep 7 in v7 and sha7.", "Keep 7."), none);
    assert.deepEqual(duplicates("Keep 7 at https://example.org/7 in `7`.", "Keep 7."), none);
  });
});

describe("fact guard swapped negations", () => {
  test("flags a negation moved between otherwise identical clauses", () => {
    const result = guard(fixture("negation-swap-old.md"), fixture("negation-swap-new.md"));
    assert.equal(result.summary.swappedNegations, 1);
    assert.equal(result.summary.findingCount, 1);
    assert.deepEqual(result.lines, [
      "fact guard: 1 finding(s) (advisory)",
      "  fact guard swapped negation x1",
      "  fact guard swapped negation at README.md:1",
    ]);
  });

  test("handles contractions, do-support, lists, joins and anchors", () => {
    const cases = [
      ["The cache can't grow. The log can grow.", "The cache can grow. The log cannot grow."],
      ["It isn’t safe. It is fast.", "It is safe. It isn't fast."],
      ["Do not merge. Deploy now.", "Merge. Do not deploy now."],
      ["- cache not shared\n- log shared\n", "- cache shared\n- log not shared\n"],
      [
        "The cache is not shared and the log is kept.",
        "The cache is shared and the log is not kept.",
      ],
      ["Use `alpha` not daily. Use `beta` daily.", "Use `alpha` daily. Use `beta` not daily."],
      ["I do not think it is safe.", "I think it is not safe."],
      ["The café is not open. The bar is open.", "The café is open. The bar is not open."],
    ];
    for (const [before, after] of cases) assert.equal(swaps(before, after), 1, before);
  });

  test("reports the line of the clause that gained the negation", () => {
    const result = guard(
      "# Title\n\n```\ncode\n```\n\nThe cache is not shared.\n\nThe log\nis kept.\n",
      "# Title\n\n```\ncode\n```\n\nThe cache is shared.\n\nThe log\nis not kept.\n",
    );
    assert.equal(result.lines.at(-1), "  fact guard swapped negation at README.md:9");
  });

  test("stays quiet on one-sided, equivalent and ambiguous edits", () => {
    const cases = [
      ["The path is not optional.", "The path is optional."],
      ["The path is optional.", "The path is not optional."],
      ["The path is not optional. Go now.", "The path isn't optional. Go now."],
      ["A is not b. C is d.", "C is d. A is not b."],
      ["It is safe. It is not safe.", "It is not safe. It is safe."],
      ["The cache is not shared\nacross hosts.", "The cache is not shared across hosts."],
      ["A is not b. C is d.", "A is b. E is not f."],
      ["A is not b. A is b. C is d.", "A is b. C is not d."],
      ["```\na is not b. c is d.\n```", "```\na is b. c is not d.\n```"],
      ["Use `not a`. Use `b`.", "Use `a`. Use `not b`."],
    ];
    for (const [before, after] of cases) assert.equal(swaps(before, after), 0, before);
  });

  test("caps printed locations and keeps the full count", () => {
    const total = MAX_SWAP_LOCATIONS + 5;
    const build = (flip) =>
      Array.from(
        { length: total },
        (_, i) => `left${i} is ${flip ? "" : "not "}on.\nright${i} is ${flip ? "not " : ""}on.\n`,
      ).join("");
    const result = guard(build(false), build(true));
    assert.equal(result.summary.swappedNegations, total);
    assert.equal(result.lines.filter((line) => line.includes(" at ")).length, MAX_SWAP_LOCATIONS);
  });
});

describe("fact guard contrast exemption", () => {
  const text = fixture("contrast-unchanged.md");
  const finding = { id: "core/contrast-not-just", family: "contrast", span: [0, 27] };
  const added = (from, to) => ({
    kind: "negation",
    value: `${to - from} negation(s) added (${from} -> ${to}; verify polarity did not flip)`,
  });
  const base = { dropped_anchors: [added(0, 1)], remaining: [finding] };
  const exempt = (before, after, overrides = base) =>
    guard(before, after, overrides).summary.contrastExemption;

  test("explains an added negation on an unchanged contrast sentence", () => {
    const result = guard(text, text, base);
    assert.equal(result.summary.contrastExemption, true);
    assert.equal(result.summary.findingCount, 0);
    assert.match(result.lines.at(-1), /one-sided contrast exemption/);
    assert.equal(exempt(`${text}The sky is blue.`, `${text}The sky is grey.`), true);
  });

  test("stays quiet when a real change or a mismatch is possible", () => {
    assert.equal(
      exempt(text, `${text}It is not done.`, { ...base, dropped_anchors: [added(0, 2)] }),
      false,
    );
    assert.equal(exempt(text, text, { ...base, introduced: [finding] }), false);
    assert.equal(exempt(text, text, { ...base, resolved: ["core/contrast-not-about"] }), false);
    assert.equal(exempt(text, text, { ...base, dropped_anchors: [added(1, 2)] }), false);
    assert.equal(exempt(text, text, { ...base, remaining: [] }), false);
    assert.equal(exempt(text, text, { ...base, remaining: [finding, finding] }), false);
    assert.equal(exempt("It is not just a cache.", text), false);
    assert.equal(
      exempt(text, text, { ...base, dropped_anchors: [{ kind: "negation", value: "odd" }] }),
      false,
    );
  });
});

describe("fact guard boundaries", () => {
  test("fails closed on oversize or unexpected input", () => {
    const big = Buffer.alloc(MAX_PROSE_BYTES + 1, 0x61);
    const small = Buffer.from("ok");
    assert.throws(() => runFactGuard(big, small, report(), "README.md"), /input exceeds size cap/);
    assert.throws(() => runFactGuard(small, big, report(), "README.md"), /input exceeds size cap/);
    assert.throws(() => runFactGuard("ok", small, report(), "README.md"), /tool failure/);
    assert.throws(() => runFactGuard(small, small, report(), "a\n::warning::b"), /tool failure/);
    const edge = Buffer.from("a not b. `c` 1 ".repeat(MAX_PROSE_BYTES)).subarray(
      0,
      MAX_PROSE_BYTES,
    );
    assert.equal(runFactGuard(edge, edge, report(), "README.md").summary.findingCount, 0);
  });

  test("never emits source text", () => {
    const result = guard(
      "Keep 4242 and 4242. See https://secret.example and https://secret.example. `hush` `hush`. Alpha is not beta. Gamma is delta.",
      "Keep 4242. See https://secret.example. `hush`. Alpha is beta. Gamma is not delta.",
    );
    assert.equal(result.summary.findingCount, 4);
    assert.doesNotMatch(JSON.stringify(result), /4242|secret|hush|alpha|gamma|delta/i);
  });

  test("is silent for unchanged public prose", () => {
    for (const file of PUBLIC_PROSE_FILES) {
      const bytes = readFileSync(join(repoRoot, file));
      assert.equal(runFactGuard(bytes, bytes, report(), file).summary.findingCount, 0, file);
    }
  });

  test("does no I/O", () => {
    const source = readFileSync(join(repoRoot, "scripts", "ai-slop-lint-fact-guard.mjs"), "utf8");
    assert.deepEqual(source.match(/^import .*$/gm), [
      'import { MAX_PROSE_BYTES } from "./ai-slop-lint-lib.mjs";',
    ]);
    assert.doesNotMatch(source, /\bfetch\(|\brequire\(|\bimport\(|\bprocess\.|WebSocket/);
  });
});
