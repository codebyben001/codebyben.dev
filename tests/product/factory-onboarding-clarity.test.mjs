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

test("host selection gives exact documented selectors without claiming a native load", () => {
  const page = read("catalog/public/factory-kit.html");
  const selection = page.match(
    /<summary>Select Factory for this request<\/summary>[\s\S]*?<\/details>/,
  )?.[0];
  assert.ok(selection);
  for (const [host, selector] of [
    ["Codex CLI", "$codebyben-factory"],
    ["Claude Code", "/codebyben-factory"],
    ["OpenCode V2", "@codebyben-factory"],
    ["Antigravity App / CLI", "/codebyben-factory"],
  ]) {
    assert.ok(selection.includes(`<dt>${host}</dt><dd><code>${selector}</code>`), host);
  }
  assert.match(selection, /<code>\/skills<\/code>/);
  assert.match(
    selection,
    /Codex CLI 0\.176\.0 and later omit skill descriptions from the model’s initial list by default/,
  );
  assert.match(
    selection,
    /In OpenCode V1, ask the agent to load <code>codebyben-factory<\/code> by name with its <code>skill<\/code> tool/,
  );
  const guide = read("product/FACTORY.md");
  assert.match(guide, /V2[^\n]*`\{ id: "codebyben-factory" \}`/);
  assert.match(guide, /V1[^\n]*`skill\(\{ name: "codebyben-factory" \}\)`/);
  assert.ok(guide.includes("https://opencode.ai/v1/docs/skills/"));
  assert.match(selection, /In T3 Code, skill access depends on the connected agent/);
  assert.match(selection, /<code>\$<\/code> to pick an available skill/);
  assert.match(
    selection,
    /<code>:codebyben-factory<\/code> inserts editable instructions, not a native skill load/,
  );
  assert.match(selection, /<code>codebyben-factory\/SKILL\.md<\/code>/);
  assert.match(selection, /A file read is a fallback, not proof of native activation/);
});

test("project opt-in names Antigravity and gives Claude an explicit shared-file fallback", () => {
  const page = read("catalog/public/factory-kit.html");
  const optIn = page.match(/<summary>Use Factory by default<\/summary>[\s\S]*?<\/details>/)?.[0];
  assert.ok(optIn);
  assert.match(optIn, /<code>AGENTS\.md<\/code> in Codex, OpenCode or Antigravity/);
  assert.match(optIn, /<code>@AGENTS\.md<\/code> in <code>CLAUDE\.md<\/code>/);
  assert.match(optIn, /without replacing existing instructions/);
  const guide = read("product/FACTORY.md");
  assert.match(
    guide,
    /2\.1\.277 or later.*no `CLAUDE\.md`, `\.claude\/CLAUDE\.md` or `CLAUDE\.local\.md`/,
  );
  assert.match(guide, /`@AGENTS\.md` import/);
  for (const url of [
    "https://learn.chatgpt.com/docs/build-skills",
    "https://code.claude.com/docs/en/memory",
    "https://opencode.ai/docs/skills/",
    "https://antigravity.google/docs/skills/",
    "https://t3.codes/docs/composer",
  ]) {
    assert.ok(guide.includes(url), url);
  }
  assert.match(guide, /These are documented selection routes, not verified Factory activations/);
});

test("first install offers one request before persistent opt-in", () => {
  const page = read("catalog/public/factory-kit.html");
  const install = page.match(/<section id="install"[\s\S]*?<\/section>/)?.[0];
  assert.ok(install);
  const select = install.indexOf("<summary>Select Factory for this request</summary>");
  const optIn = install.indexOf("<summary>Use Factory by default</summary>");
  assert.ok(select >= 0 && optIn > select);
});

test("interrupted installation recovery keeps the original lock and local edits separate", () => {
  const page = read("catalog/public/factory-kit.html");
  const recovery = page.match(
    /<summary>Repair an interrupted install<\/summary>[\s\S]*?<\/details>/,
  )?.[0];
  assert.ok(recovery);
  assert.match(recovery, /Keep your original <code>skills-lock\.json<\/code> and local edits/);
  assert.match(recovery, /Frozen restore protects the lock, not edited skill files/);
  assert.match(recovery, /replaced an edit even without <code>--force<\/code>/);
  assert.match(recovery, /fresh scratch project/);
  assert.match(recovery, /only known, trusted sources/);
  assert.match(recovery, /npx skills install --frozen-lockfile/);
  assert.match(recovery, /matching release manifest/);
  assert.match(recovery, /until all three match/);
  const guide = read("product/FACTORY.md");
  assert.match(guide, /ordinary frozen restore replaced a synthetic local edit/);
  assert.match(guide, /CLI 1\.13\.1/);
  assert.match(guide, /not an atomic rollback/);
  assert.match(recovery, /local-path locks, keep trusted source files at the recorded paths/);
  assert.match(
    recovery,
    /explicit Claude Code copy install wrote only <code>\.claude\/skills\/<\/code>/,
  );
  assert.match(
    recovery,
    /frozen restore wrote copies there and in <code>\.agents\/skills\/<\/code>/,
  );
  assert.match(recovery, /at every restored path/);
  assert.match(guide, /offline local-path test of skills CLI 1\.13\.1/);
  assert.match(
    guide,
    /explicit Claude Code copy install with `skills add <local-path> --agent claude-code --copy` wrote only `\.claude\/skills\/`/,
  );
  assert.match(
    guide,
    /frozen restore with `skills install --agent claude-code --copy --frozen-lockfile` wrote copies there and in `\.agents\/skills\/`/,
  );
  assert.match(guide, /at every restored path/);
});

test("first installation identifies every actual skill and warns about existing local copies before the command", () => {
  const page = read("catalog/public/factory-kit.html");
  const section = page.match(/<section id="install"[\s\S]*?<\/section>/)?.[0];
  assert.ok(section);
  const warning = section.match(/<p id="factory-existing-install">([\s\S]*?)<\/p>/)?.[1];
  assert.ok(warning, "an existing installation needs a visible pre-install guard");
  assert.match(warning, /Compare existing skill copies before replacing them/);
  assert.match(warning, /keep your local edits and <code>skills-lock\.json<\/code>/);
  assert.ok(section.indexOf('id="factory-existing-install"') < section.indexOf("npx skills add"));
  const selection = section.match(/<p id="factory-install-selection">([\s\S]*?)<\/p>/)?.[1];
  assert.ok(selection, "the install step must name the exact three skill choices");
  const actual = [...selection.matchAll(/<code>(codebyben-[a-z]+)<\/code>/g)]
    .map((match) => match[1])
    .sort();
  for (const index of [
    "catalog/public/.well-known/skills/index.json",
    "catalog/public/.well-known/agent-skills/index.json",
    "catalog/public/versions/0.1.0-preview.19/.well-known/agent-skills/index.json",
    "catalog/public/versions/0.1.0-preview.24/.well-known/agent-skills/index.json",
  ]) {
    const expected = JSON.parse(read(index))
      .skills.map((skill) => skill.name)
      .sort();
    assert.deepEqual(actual, expected, index);
  }
  assert.match(selection, /agent host and project scope/);
  assert.match(selection, /Installation alone does not guarantee activation/);
});

test("first request identifies documented project skill locations by host without implying a native load", () => {
  const page = read("catalog/public/factory-kit.html");
  const select = page.match(
    /<summary>Select Factory for this request<\/summary>[\s\S]*?<\/details>/,
  )?.[0];
  const paths = select?.match(/<p id="factory-project-locations">([\s\S]*?)<\/p>/)?.[1];
  assert.ok(paths, "location examples must distinguish connected hosts");
  assert.match(paths, /Codex and Antigravity: <code>\.agents\/skills\/<\/code>/);
  assert.match(paths, /Claude Code: <code>\.claude\/skills\/<\/code>/);
  assert.match(
    paths,
    /OpenCode: <code>\.agents\/skills\/<\/code> or <code>\.opencode\/skills\/<\/code>/,
  );
  assert.match(paths, /Check the installer’s actual project paths/);
  assert.match(select, /A file read is a fallback, not proof of native activation/);
});
