import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { checkInventory, FACTORY_INSTALL } from "../../catalog/inventory.mjs";

const read = (file) => readFileSync(`catalog/public/${file}`, "utf8");
const page = read("factory-kit.html");
const docs = read("docs/index.html");
const llms = read("llms.txt");
const site = "https://factory.codebyben.dev/";

test("the agent index names the same default install as the Factory page", () => {
  const hero = page.match(/<article id="line-request"[\s\S]*?<\/article>/)[0];
  assert.ok(hero.includes(`<code>${FACTORY_INSTALL}</code>`));
  assert.ok(llms.includes(`\`${FACTORY_INSTALL}\``));
  assert.ok(llms.includes(`${site}#install`));
  const input = {
    docsHtml: docs,
    sitemap: read("sitemap-0.xml"),
    skillsHtml: read("skills/index.html"),
    llms,
  };
  assert.deepEqual(checkInventory(input), []);
  for (const extra of [FACTORY_INSTALL, "npx skills add codebyben001/factory"]) {
    assert.ok(
      checkInventory({ ...input, llms: `${llms}\`${extra}\`\n` }).includes(
        "agent index still asks to clone or install with npx",
      ),
    );
  }
});

test("legacy Factory entries point to the current kit", () => {
  for (const id of ["job-verify", "repo-factory"]) {
    const entry = docs.match(new RegExp(`id="${id}"[\\s\\S]*?</article>`))[0];
    assert.ok(entry.includes(`href="${site}`), id);
  }
  assert.ok(docs.includes(`unrelated to <a href="${site}">Factory for implementing changes</a>`));
  assert.match(docs, /factory\/SKILL\.md<\/a> — Verify\. Current kit:/);
  assert.match(docs, /skills\/start\/SKILL\.md \(legacy compatibility guide\)/);
  assert.doesNotMatch(docs, /factory\/blob\/main\/install\.sh/);
  const pointer = read("skills/factory/SKILL.md");
  assert.match(pointer, /Job: Verify/);
  assert.ok(pointer.includes(site));
  assert.ok(!read("skills/release-path/SKILL.md").includes(site));
  assert.match(llms, /skills\/factory\/SKILL\.md — historical alias for Verify\. The separate/);
  assert.match(page, /codebyben001\/factory<\/code> finds only two legacy guides/);
});

test("the Factory page reports later installed observations within their limits", () => {
  const later = page.match(/Installed previews[\s\S]*?<\/details>/)[0];
  assert.match(later, /same-harness cooperation/);
  assert.match(later, /No successful autonomous cross-harness cooperation has been demonstrated/);
  assert.match(later, /7\/7 local and 5\/5 independent checks.*HOLD/);
  assert.match(later, /4\/4 local and 3\/5 independent checks/);
  assert.match(later, /remains on HOLD, and the fresh-session resume did not run/);
});
