import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

const page = readFileSync("catalog/public/factory-kit.html", "utf8");
const section = (id) => page.match(new RegExp(`<section id="${id}"[\\s\\S]*?</section>`))[0];
const setup = section("checkpoints");
const example = section("example");
const steps = [...setup.matchAll(/<li>([\s\S]*?)<\/li>/g)].map((match) => match[1]);
const copied = (html) => html.match(/<pre><code>([^<]+)<\/code><\/pre>/)[1];
const path = setup
  .match(/<p class="checkpoint-path"><code>(.*?)<\/code>/)[1]
  .replaceAll("<wbr>", "")
  .replace("&lt;", "<")
  .replace("&gt;", ">");

test("checkpoint setup puts the ignore rule before an explicit save request", () => {
  assert.equal(steps.length, 3);
  assert.match(steps[0], /<code>\.gitignore<\/code>.*before you ask for a save/);
  assert.equal(copied(steps[0]), ".codebyben/");
  assert.match(copied(steps[1]), /^Use codebyben-checkpoint to save a local checkpoint/);
  assert.match(copied(steps[1]), /I approve that location\.$/);
  assert.equal(path, ".codebyben/factory/<group>/g1.json");
  assert.match(setup, /preview\.19 through preview\.21/);
  assert.ok(page.includes('href="#checkpoints"'));
});

for (const version of ["19", "20", "21"]) {
  test(`setup and first-run copy match the published preview.${version} skills`, () => {
    const skill = (name, file) =>
      execFileSync(
        "unzip",
        [
          "-p",
          `catalog/public/versions/0.1.0-preview.${version}/artifacts/codebyben-${name}.zip`,
          file,
        ],
        { encoding: "utf8" },
      );
    const storage = skill("checkpoint", "references/storage.md");
    const factory = skill("factory", "SKILL.md");
    const change = skill("factory", "references/change.md");
    assert.match(storage, /Save only on request with host permission/);
    assert.match(storage, /an approved local workspace directory outside version control/);
    assert.match(storage, /Keep state in chat when .* safe file operations are uncertain/);
    assert.match(storage, /A first save can start with an absent directory/);
    assert.match(storage, /Use an ignored location .* Leave ignore rules untouched/);
    assert.match(storage, /For a new group start at 1/);
    assert.ok(storage.includes(`\`${path.replace("g1.json", "g<number>.json")}\``));
    assert.match(factory, /e\.g\. `orders-1`/);
    assert.match(
      factory,
      /For requested durable tracking use `codebyben-checkpoint` before dispatch/,
    );
    assert.match(factory, /Without a save use `State chat only`/);
    assert.match(factory, /For status, resume, .* load `codebyben-checkpoint` first/);
    assert.match(factory, /Plan-only ends here/);
    assert.match(factory, /solo mode/);
    assert.match(
      factory,
      /Name the first runnable check and actual baseline result or specific gap/,
    );
    assert.match(change, /trade-off/);
    assert.match(factory, /^Checks .* \| Review /m);
    assert.match(factory, /^Next .* \| Release /m);
  });
}

test("the published ignore line excludes the checkpoint path in a fresh repository", (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "factory-ignore-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  execFileSync("git", ["init", "-q"], { cwd });
  const ignored = () =>
    spawnSync(
      "git",
      [
        "-c",
        "core.excludesFile=/dev/null",
        "check-ignore",
        "-q",
        path.replace("<group>", "orders-1"),
      ],
      { cwd },
    ).status;
  assert.equal(ignored(), 1);
  writeFileSync(join(cwd, ".gitignore"), `${copied(steps[0])}\n`);
  assert.equal(ignored(), 0);
});

test("first-run links open the matching setup help", () => {
  const install = section("install");
  for (const [id, summary] of [
    ["factory-activation", "Use Factory by default"],
    ["factory-select", "Select Factory for this request"],
  ]) {
    assert.ok(example.includes(`href="#${id}"`));
    const help = install.match(
      new RegExp(`<summary>${summary.replace("?", "\\?")}</summary>[\\s\\S]*?</details>`),
    );
    assert.ok(help?.[0].includes(`id="${id}"`), id);
  }
  assert.ok(setup.includes('href="#later-observations"'));
  assert.match(
    page,
    /Installed previews · preview\.20 and \.21<\/summary>\s*<p id="later-observations">/,
  );
});

test("the preview.24 note matches the published storage rules", () => {
  const note = setup.match(/class="checkpoint-note">([\s\S]*?)<\/div>\s*<\/div>/)[1];
  const storage = execFileSync(
    "unzip",
    [
      "-p",
      "catalog/public/versions/0.1.0-preview.24/artifacts/codebyben-checkpoint.zip",
      "references/storage.md",
    ],
    { encoding: "utf8" },
  );
  for (const [copy, rule] of [
    [
      /save by default when private, Git-ignored storage/,
      /private, ignored storage already in place: save by default/,
    ],
    [
      /ask once and create that storage only if you say yes/,
      /if `\.codebyben` is missing, you must ask once/,
    ],
    [
      /add an ignore file inside <code>\.codebyben<\/code>/,
      /you may create it with .*\.codebyben\/\.gitignore/,
    ],
    [/leaves your root <code>\.gitignore<\/code> alone/, /never edit the root `\.gitignore`/],
    [
      /“chat only” or “plan only”/,
      /chat only or declined, or asked for plan-only or status: do not save/,
    ],
  ]) {
    assert.match(note, copy);
    assert.match(storage, rule);
  }
  assert.match(storage, /said yes to the offer below.*: save, and create storage if it is missing/);
  assert.ok(note.includes('href="#factory-optin"'));
  assert.match(page, /Opt in to 0\.1\.0-preview\.24<\/summary>\s*<p id="factory-optin">/);
});
