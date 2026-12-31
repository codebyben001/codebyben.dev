import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (file) => readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
const plain = (html) => html.replace(/<\/?a\b[^>]*>/g, "");

test("onboarding distinguishes project opt-in from explicit selection, not automatic activation", () => {
  const readme = read("product/factory/README.md");
  const page = plain(read("catalog/public/factory-kit.html"));
  for (const doc of [readme, page]) {
    assert.match(doc, /Installation alone does not guarantee activation\./);
    assert.match(
      doc,
      /If your project already has (?:this|the Factory) instruction, send the goal alone\./,
    );
    assert.match(
      doc,
      /Otherwise, select the installed Factory skill (?:using your host’s skill selector|for this request), then send the goal\./,
    );
    assert.match(
      doc,
      /Check the host’s skill or tool event when available; the agent’s own claim alone is not proof/,
    );
  }
  assert.match(page, /<summary>Select Factory for this request<\/summary>/);
  assert.match(page, /In T3 Code, skill access depends on the connected agent/);
});

test("the first-run page gives both starter inputs directly and names the exact source-index destination", () => {
  const page = read("catalog/public/factory-kit.html");
  const example = page.match(/<section id="example"[\s\S]*?<\/section>/)?.[0];
  assert.ok(example);
  assert.match(
    example,
    /href="https:\/\/github\.com\/codebyben001\/codebyben\.dev\/tree\/main\/examples\/factory-onboarding\/round2\/synthetic-starter"/,
  );
  assert.match(
    example,
    /href="https:\/\/github\.com\/codebyben001\/codebyben\.dev\/blob\/main\/examples\/factory-onboarding\/round2\/evaluation-research-index\.md"/,
  );
  assert.match(example, /<code>research\/INDEX\.md<\/code>/);
  assert.match(example, /before installing Factory/);
  assert.match(example, /dated offline/);
  assert.doesNotMatch(example, /#try-it/);
  assert.match(example, /<blockquote>Make team onboarding self-serve\.<\/blockquote>/);
  const starterGuide = read("examples/factory-onboarding/README.md");
  assert.match(starterGuide, /evaluation-research-index\.md\)[^\n]+`research\/INDEX\.md`/);
  const install = page.match(/<section id="install"[\s\S]*?<\/section>/)?.[0];
  assert.ok(install);
  const activationBeforeOptions = install.split("<summary>Use Factory by default</summary>")[0];
  assert.match(activationBeforeOptions, /Installation alone does not guarantee activation\./);
  assert.doesNotMatch(install, /If you haven’t added the project instruction/);
});

test("checkpoint change continuation re-enters the Factory workflow, never implicitly reconnects a worker", () => {
  const checkpoint = read("product/factory/skills/codebyben-checkpoint/SKILL.md");
  const step = checkpoint.match(/^6\. \*\*Reconcile\.\*\*.*$/m)?.[0];
  assert.ok(step);
  assert.match(step, /For a requested worker reconnection alone use `codebyben-threads`/);
  assert.match(
    step,
    /load `codebyben-factory` from the selected installation and re-enter its change loop once at that action with the reconciled state/,
  );
  assert.match(step, /This is not a worker or prior-session resume\./);
});
