import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

// Verify the source policy contract. These checks do not claim a model loaded
// a skill or followed its instructions; that requires an actual host trace.
const read = (file) =>
  readFileSync(new URL(`../../product/factory/skills/${file}`, import.meta.url), "utf8");
const main = read("codebyben-factory/SKILL.md");
const change = read("codebyben-factory/references/change.md");
const threads = read("codebyben-threads/SKILL.md");
const dispatch = read("codebyben-threads/references/dispatch.md");
const step = (body, number) => body.match(new RegExp(`^${number}\\. \\*\\*.+$`, "m"))?.[0];

test("Factory's model-facing trigger accepts ordinary software change goals", () => {
  const description = main.match(/^description: (.+)$/m)?.[1];
  assert.match(
    description,
    /Fix bugs, implement features and improve software from a plain-language goal/,
  );
  assert.match(description, /Skip informational questions and trivial mechanical edits/);
  assert.doesNotMatch(main.split(/^---$/m)[1], /disable-model-invocation|allowed-tools/);
  assert.match(
    step(main, 1),
    /Infer the smallest reversible change.*observable success.*project evidence/,
  );
  assert.match(
    step(main, 1),
    /Ask only when an unresolved choice materially changes scope, outcome or authority/,
  );
  assert.match(step(main, 2), /One task suffices for a simple fix/);
  assert.match(
    step(main, 3),
    /Derive a failing example, passing control and check.*without waiting for user-prescribed tests/,
  );
  assert.match(
    step(main, 3),
    /Plan-only ends here\. Otherwise continue the authorized local edit and checks in this turn/,
  );
  assert.match(change, /derive a regression for the defect or new behavior/);
  assert.doesNotMatch(change, /requested regression/);
});

test("the default change loop derives real evidence and checks the final edit", () => {
  assert.match(change, /Drive the real input and let the product produce the outcome/);
  assert.match(change, /Reproduce the defect when possible/);
  assert.match(
    change,
    /check externally visible effects as well as responses, including repeated or overlapping requests when relevant/,
  );
  assert.match(change, /After the final relevant edit.*run the affected checks on that version/);
  assert.match(change, /Only a completed passing result on this version earns a pass/);
  assert.match(change, /case without that evidence \*\*unverified\*\*/);
  assert.match(step(main, 6), /Finish every change with the handoff below, even when blocked/);
  assert.match(main, /Release <human decision>/);
});

test("Factory selects review by risk without granting launch or release authority", () => {
  const review = step(main, 5);
  assert.match(
    review,
    /Unless working solo, choose one independent read-only review when requested or material correctness, security, data integrity or concurrency risk warrants it/,
  );
  assert.match(
    review,
    /Dispatch only with current user and host permission within approved model and spending limits/,
  );
  assert.match(
    review,
    /Wait for findings\. Otherwise self-review.*required independence still pending/,
  );
  assert.match(review, /Do not escalate worker count, model or spend to chase a pass/);
  assert.match(
    step(main, 1),
    /Keep changes local\. A person decides production\. Never merge, deploy, publish or send messages externally/,
  );
  assert.match(step(threads, 1), /top-level tool namespaces first/);
  assert.match(
    step(threads, 2),
    /skill grants no extra spending permission.*one worker unless the user approves more/,
  );
  assert.match(
    step(threads, 2),
    /Before any worker or group change.*dispatch\.md.*stop before the change.*pending/,
  );
  assert.match(
    step(threads, 5),
    /use the actual schema, not a guessed command.*launcher is absent, leave the task pending/,
  );
  assert.match(step(threads, 6), /wait for findings.*terminal state within budget/);
  assert.match(dispatch, /Never install tools, change host settings or buy access/);
});
