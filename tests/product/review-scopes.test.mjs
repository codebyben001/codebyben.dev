import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  cpSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { SITE_FILES } from "../../catalog/inventory.mjs";

const root = resolve(".");
const scope = "catalog/public/review/versions";
const archive = scope + "/2.0.1/artifacts/codebyben.zip";
const verifier = join(root, "scripts/verify-review-scopes.py");
const check = (repo) => execFileSync("python3", [verifier, repo], { encoding: "utf8" });
const stable = [
  "LICENSE",
  "product/codebyben",
  "skills/codebyben",
  "plugins/codebyben-skills",
  ".agents/plugins/marketplace.json",
  ".claude-plugin/marketplace.json",
  "catalog/public/skills/codebyben",
  "catalog/public/skills/plugin.json",
  "catalog/public/codebyben.zip",
  "catalog/public/review",
];
function fixture(t) {
  const temp = mkdtempSync(join(tmpdir(), "review-scope-test-"));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  for (const path of stable) {
    mkdirSync(dirname(join(temp, path)), { recursive: true });
    cpSync(join(root, path), join(temp, path), { recursive: true });
  }
  return temp;
}

test("immutable scoped source/transport and stable active files verify without a write", () => {
  assert.match(check(root), /Review scopes and stable distribution verified/);
  const items = SITE_FILES.filter((item) => item.file.startsWith("review/versions/"));
  assert.equal(items.length, 24);
  assert.ok(items.every((item) => item.directory === false));
});

test("rejects a mutated archive, coherent repin, changed stable source, extra file, hardlink and symlink parent", (t) => {
  const temp = fixture(t);
  const bad = (pattern) => assert.throws(() => check(temp), pattern);
  const exact = readFileSync(join(temp, archive));
  writeFileSync(join(temp, archive), Buffer.concat([exact, Buffer.from("changed")]));
  bad(/Review flat archive mismatch/);
  writeFileSync(join(temp, archive), exact);
  // Rebuild both archives, per-file digests, descriptor and manifest together.
  // The independent pin, not the rewritten manifest, must reject the change.
  const scopeRoot = join(temp, scope, "2.0.1");
  execFileSync("python3", [
    "-c",
    `
import hashlib,json,pathlib,sys,zipfile
root=pathlib.Path(sys.argv[1])
sha=lambda data:hashlib.sha256(data).hexdigest()
manifest=root/"manifest.json"
m=json.loads(manifest.read_text())
for rel,prefix,key in [("codebyben.zip","codebyben/","portableSha256"),("artifacts/codebyben.zip","","transportSha256")]:
    p=root/rel
    with zipfile.ZipFile(p) as z: files={n:z.read(n) for n in z.namelist()}
    files[prefix+"SKILL.md"]+=b"changed"
    with zipfile.ZipFile(p,"w") as z:
        for n,b in files.items(): z.writestr(n,b)
    m["files"]["SKILL.md"]=sha(files[prefix+"SKILL.md"])
    m[key]=sha(p.read_bytes())
descriptor=root/".well-known/agent-skills/index.json"
d=json.loads(descriptor.read_text())
d["skills"][0]["digest"]="sha256:"+m["transportSha256"]
descriptor.write_text(json.dumps(d))
m["descriptorSha256"]=sha(descriptor.read_bytes())
m["payloadTreeSha256"]=sha(json.dumps(m["files"],sort_keys=True,separators=(",",":")).encode())
manifest.write_text(json.dumps(m))
`,
    scopeRoot,
  ]);
  bad(/immutable Review manifest mismatch/);
  rmSync(scopeRoot, { recursive: true });
  cpSync(join(root, scope, "2.0.1"), scopeRoot, { recursive: true });
  const canonical = join(temp, "product/codebyben/SKILL.md");
  const skill = readFileSync(canonical);
  writeFileSync(canonical, Buffer.concat([skill, Buffer.from("changed")]));
  bad(/stable Review payload mismatch/);
  writeFileSync(canonical, skill);
  const nativeExtra = join(temp, "plugins/codebyben-skills/extra");
  writeFileSync(nativeExtra, "extra");
  bad(/unexpected or missing member/);
  rmSync(nativeExtra);
  const rootPlugin = join(temp, "plugin.json");
  writeFileSync(rootPlugin, "{}");
  bad(/unexpected root plugin source/);
  rmSync(rootPlugin);
  const extra = join(temp, scope, "2.0.1/extra");
  writeFileSync(extra, "extra");
  bad(/unexpected or missing member/);
  rmSync(extra);
  const outside = join(temp, "outside.zip");
  renameSync(join(temp, archive), outside);
  linkSync(outside, join(temp, archive));
  bad(/not a single-link regular file/);
  rmSync(join(temp, archive));
  renameSync(outside, join(temp, archive));
  const parent = join(temp, "catalog/public/review");
  renameSync(parent, join(temp, "review-copy"));
  symlinkSync(join(temp, "review-copy"), parent);
  bad(/Review scope verification failed/);
  unlinkSync(parent);
  renameSync(join(temp, "review-copy"), parent);
  assert.match(check(temp), /verified/);
});

test("normal catalog generation invokes the read-only gate before writes and after generation", (t) => {
  const generator = readFileSync(join(root, "catalog/build-pages.mjs"), "utf8");
  assert.doesNotMatch(generator, /exportSkill\(|scripts\/build-plugin\.mjs|copyTree\(/);
  const firstWrite = generator.indexOf("writeFileSync(path, html)");
  assert.ok(generator.indexOf("verifyReviewScopes();") < firstWrite);
  assert.ok(generator.lastIndexOf("verifyReviewScopes();") > firstWrite);
  const temp = fixture(t);
  for (const path of [
    "catalog/build-pages.mjs",
    "catalog/track.mjs",
    "catalog/check-definition.mjs",
    "catalog/inventory.mjs",
    "catalog/stack.mjs",
    "scripts/verify-review-scopes.py",
  ]) {
    mkdirSync(dirname(join(temp, path)), { recursive: true });
    cpSync(join(root, path), join(temp, path));
  }
  symlinkSync(join(root, "node_modules"), join(temp, "node_modules"));
  const sentinel = join(temp, "catalog/public/index.html");
  writeFileSync(sentinel, "before any generation");
  writeFileSync(join(temp, archive), "corrupted");
  const result = spawnSync(process.execPath, ["catalog/build-pages.mjs"], {
    cwd: temp,
    encoding: "utf8",
  });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Review flat archive mismatch/);
  assert.equal(readFileSync(sentinel, "utf8"), "before any generation");
});

test("preview only adds the pinned v2 notes schema, with independent refusal on changed transport", (t) => {
  const temp = fixture(t);
  const preview = join(scope, "2.1.0-preview.1");
  const old = JSON.parse(readFileSync(join(root, scope, "2.0.1/manifest.json")));
  const fresh = JSON.parse(readFileSync(join(root, preview, "manifest.json")));
  assert.equal(Object.keys(old.files).length, 23);
  assert.equal(Object.keys(fresh.files).length, 24);
  assert.deepEqual(
    Object.keys(fresh.files)
      .filter((name) => fresh.files[name] !== old.files[name])
      .sort(),
    ["assets/notes-v2.schema.json", "assets/review.html", "references/visual.md"],
  );
  assert.equal(
    fresh.files["assets/notes-v2.schema.json"],
    "6e169483f14a1a0bbb10387a43cb1ba4ef3eab7ca4aa7463981832c74996922d",
  );
  const flat = join(temp, preview, "artifacts/codebyben.zip");
  const bytes = readFileSync(flat);
  writeFileSync(flat, Buffer.concat([bytes, Buffer.from("changed")]));
  assert.throws(() => check(temp), /Review flat archive mismatch/);
  writeFileSync(flat, bytes);
  assert.match(check(temp), /verified/);
});

test("Inspect preview changes only approved evidence schema and guide, with pinned transport", (t) => {
  const temp = fixture(t);
  const prior = join(scope, "2.1.0-preview.1");
  const preview = join(scope, "2.1.0-preview.2");
  const old = JSON.parse(readFileSync(join(root, prior, "manifest.json")));
  const fresh = JSON.parse(readFileSync(join(root, preview, "manifest.json")));
  assert.deepEqual(Object.keys(fresh.files), Object.keys(old.files));
  assert.deepEqual(
    Object.keys(fresh.files)
      .filter((name) => fresh.files[name] !== old.files[name])
      .sort(),
    ["assets/inspect.schema.json", "references/inspect.md"],
  );
  const flat = join(temp, preview, "artifacts/codebyben.zip");
  const bytes = readFileSync(flat);
  writeFileSync(flat, Buffer.concat([bytes, Buffer.from("changed")]));
  assert.throws(() => check(temp), /Review flat archive mismatch/);
  writeFileSync(flat, bytes);
  assert.match(check(temp), /verified/);
});

test("Verify and Compare preview changes only approved schemas and guides, with pinned transport", (t) => {
  const temp = fixture(t);
  const prior = join(scope, "2.1.0-preview.2");
  const preview = join(scope, "2.1.0-preview.3");
  const old = JSON.parse(readFileSync(join(root, prior, "manifest.json")));
  const fresh = JSON.parse(readFileSync(join(root, preview, "manifest.json")));
  assert.deepEqual(Object.keys(fresh.files), Object.keys(old.files));
  assert.deepEqual(
    Object.keys(fresh.files)
      .filter((name) => fresh.files[name] !== old.files[name])
      .sort(),
    [
      "assets/compare.schema.json",
      "assets/result.schema.json",
      "assets/verify.schema.json",
      "references/compare.md",
      "references/verify.md",
    ],
  );
  const flat = join(temp, preview, "artifacts/codebyben.zip");
  const bytes = readFileSync(flat);
  writeFileSync(flat, Buffer.concat([bytes, Buffer.from("changed")]));
  assert.throws(() => check(temp), /Review flat archive mismatch/);
  writeFileSync(flat, bytes);
  assert.match(check(temp), /verified/);
});

test("Review provenance preview adds only the declared-source viewer and guide, with pinned transport", (t) => {
  const temp = fixture(t);
  const prior = join(scope, "2.1.0-preview.3");
  const preview = join(scope, "2.1.0-preview.4");
  const old = JSON.parse(readFileSync(join(root, prior, "manifest.json")));
  const fresh = JSON.parse(readFileSync(join(root, preview, "manifest.json")));
  assert.deepEqual(Object.keys(fresh.files), Object.keys(old.files));
  assert.deepEqual(
    Object.keys(fresh.files)
      .filter((name) => fresh.files[name] !== old.files[name])
      .sort(),
    ["assets/review.html", "references/visual.md"],
  );
  const flat = join(temp, preview, "artifacts/codebyben.zip");
  const bytes = readFileSync(flat);
  writeFileSync(flat, Buffer.concat([bytes, Buffer.from("changed")]));
  assert.throws(() => check(temp), /Review flat archive mismatch/);
  writeFileSync(flat, bytes);
  const manifest = join(temp, preview, "manifest.json");
  const manifestBytes = readFileSync(manifest);
  writeFileSync(manifest, Buffer.concat([manifestBytes, Buffer.from("\n")]));
  assert.throws(() => check(temp), /immutable Review manifest mismatch/);
  writeFileSync(manifest, manifestBytes);
  assert.match(check(temp), /verified/);
});
