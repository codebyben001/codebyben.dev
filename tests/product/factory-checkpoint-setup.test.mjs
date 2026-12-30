import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("../../", import.meta.url));
const read = (file) => fs.readFileSync(join(repo, file), "utf8");
const skills = "product/factory/skills";
const main = read(`${skills}/codebyben-checkpoint/SKILL.md`);
const storage = read(`${skills}/codebyben-checkpoint/references/storage.md`);
const factory = read(`${skills}/codebyben-factory/SKILL.md`);
const blocks = (text) => [...text.matchAll(/```sh\n([\s\S]*?)```/g)].map((m) => m[1]);
const [create, check, save] = blocks(storage);
const [, ignored, tracked] = check.trim().split("\n");
const group = storage.match(/`(mkdir -m 700 [^`]+)`/)[1];
const ledger = read(`${skills}/codebyben-checkpoint/references/ledger.md`)
  .split("```json\n")[1]
  .split("```")[0]
  .trimEnd();
const dir = ".codebyben/factory/orders-1";

function project(t) {
  const root = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), "checkpoint setup ")));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const env = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };
  const sh = (script) => spawnSync("sh", ["-c", script], { cwd: root, env, encoding: "utf8" });
  const ok = (script) => {
    const result = sh(script);
    assert.equal(result.status, 0, script + result.stderr);
    return result.stdout;
  };
  execFileSync("git", ["init", "-q"], { cwd: root, env });
  return {
    at: (file) => join(root, file),
    ok,
    fails: (script) => assert.notEqual(sh(script).status, 0, script),
    mode: (file) => fs.statSync(join(root, file)).mode & 0o777,
    list: () => fs.readdirSync(join(root, dir)).sort(),
    publish: (g = 1, body = ledger) =>
      save.replace("g1.json", `g${g}.json`).replace("<ledger JSON>", () => body),
    open: (g = 1) => fs.readFileSync(join(root, dir, `g${g}.json`), "utf8"),
  };
}

test("documented commands create private ignored storage in a fresh repository", (t) => {
  assert.equal(blocks(storage).length, 3);
  const p = project(t);
  fs.writeFileSync(p.at(".gitignore"), "dist/\n");
  p.ok("git add .gitignore");
  p.fails(ignored);
  p.ok(create);
  p.fails(create);
  assert.equal(fs.readFileSync(p.at(".codebyben/.gitignore"), "utf8"), "*\n");
  assert.match(p.ok(check), /drwx------/);
  assert.equal(p.ok(ignored), `${dir}/g1.json\n`);
  assert.equal(p.ok(tracked), "");
  p.ok(group);
  p.fails(group);
  p.ok(p.publish());
  assert.equal(p.open(), ledger + "\n");
  for (const d of [".codebyben", ".codebyben/factory", dir]) assert.equal(p.mode(d), 0o700);
  assert.equal(p.mode(`${dir}/g1.json`), 0o600);
  assert.equal(fs.statSync(p.at(`${dir}/g1.json`)).nlink, 1);
  assert.equal(p.ok("git status --porcelain --untracked-files=all"), "A  .gitignore\n");
  assert.equal(fs.readFileSync(p.at(".gitignore"), "utf8"), "dist/\n");
  p.ok(`git add -f ${dir}/g1.json`);
  assert.equal(p.ok(tracked), `${dir}/g1.json\n`);
});

test("publication appends and never replaces a generation", (t) => {
  const p = project(t);
  p.ok(create);
  p.ok(group);
  p.ok(p.publish());
  p.fails(p.publish(1, '{"other": true}'));
  assert.deepEqual(p.list(), ["g1.json"]);
  assert.equal(p.open(), ledger + "\n");
  const next = ledger.replace('"generation": 1', '"generation": 2').replace('orders"', '$HOME"');
  p.ok(p.publish(2, next));
  assert.equal(p.open(2), next + "\n");
  assert.deepEqual(p.list(), ["g1.json", "g2.json"]);
});

test("an existing project ignore rule satisfies the check", (t) => {
  const p = project(t);
  fs.writeFileSync(p.at(".gitignore"), ".codebyben/\n");
  p.ok("(umask 077 && mkdir -p .codebyben/factory)");
  assert.equal(p.ok(ignored), `${dir}/g1.json\n`);
  p.ok(group);
  p.ok(p.publish());
});

test("both guides document the same working setup and the manual step", (t) => {
  const documented = ["product/factory/README.md", "product/FACTORY.md"].map((file) => {
    const text = read(file);
    assert.match(text, /preview\.19, preview\.20 and preview\.21 need the manual setup/);
    assert.ok(
      text.includes("npx skills add https://factory.codebyben.dev/versions/0.1.0-preview.23"),
    );
    return blocks(text).find((block) => block.includes("mkdir .codebyben"));
  });
  assert.equal(documented[0], documented[1]);
  const p = project(t);
  assert.equal(p.ok(documented[0]), `${dir}/g1.json\n`);
  assert.equal(p.ok("git status --porcelain"), "");
});

test("the save rule, cadence and failure report are explicit and brief", () => {
  assert.match(storage, /1\. .*chat only.*plan-only.*do not save or offer/);
  assert.match(storage, /2\. .*standing request.*`AGENTS\.md`, `CLAUDE\.md`.*create storage/);
  assert.match(storage, /4\. Multi-step work with private, ignored storage.*save by default/);
  assert.match(storage, /5\. .*offer once at the start.*only on approval/);
  assert.match(storage, /early checkpoint after planning and before the first edit.*milestone/);
  assert.match(storage, /Do not write custom storage scripts/);
  assert.match(storage, /requires local checkpoints.*use only this path/);
  assert.match(storage, /You may create `\.codebyben\/\.gitignore`.*never edit the root/);
  assert.doesNotMatch(storage, /Leave ignore rules untouched|directory handle/);
  assert.match(storage, /Reuse private storage the user/);
  assert.match(
    factory,
    /\*\*Checkpoints\.\*\*.*chat only, plan-only.*`AGENTS\.md`.*save by default.*offer once.*early checkpoint.*milestone/,
  );
  for (const text of [storage, main, factory]) assert.match(text, /`Checkpoint save failed:`/);
  assert.ok(storage.length < 5000, `storage guide is ${storage.length} characters`);
});

test("every installed skill carries the exporter version", () => {
  const version = read("scripts/export-factory.py").match(/^VERSION = "(.+)"$/m)[1];
  for (const name of fs.readdirSync(join(repo, skills))) {
    const zip = join(repo, `catalog/public/versions/${version}/artifacts/${name}.zip`);
    const [, header, body] = execFileSync("unzip", ["-p", zip, "SKILL.md"], {
      encoding: "utf8",
    }).split(/^---$/m);
    assert.ok(header.includes(`\nmetadata:\n  version: "${version}"\n`), name);
    assert.equal(body.trim().split("\n\n")[1], `Factory ${version}`, name);
  }
});

test("the ledger format and reconciliation are unchanged from preview.21", () => {
  const zip = join(
    repo,
    "catalog/public/versions/0.1.0-preview.21/artifacts/codebyben-checkpoint.zip",
  );
  for (const file of ["references/ledger.md", "references/reconcile.md"]) {
    assert.equal(
      read(`${skills}/codebyben-checkpoint/${file}`),
      execFileSync("unzip", ["-p", zip, file], { encoding: "utf8" }),
    );
  }
});
