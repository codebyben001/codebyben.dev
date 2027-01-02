import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cpSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  linkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { SITE_FILES } from "../../catalog/inventory.mjs";

const version = "0.1.0-preview.32";
const activeVersion = "0.1.0-preview.19";
const activeScope = `versions/${activeVersion}`;
const scope = `versions/${version}`;
const indexPath = ".well-known/agent-skills/index.json";
const publicDir = "catalog/public";
const archive = `codebyben-factory-${version}.zip`;
const read = (file) => readFileSync(join(publicDir, file));
const sha = (data) => createHash("sha256").update(data).digest("hex");
const index = JSON.parse(read(`${scope}/${indexPath}`));
const activeIndex = JSON.parse(read(`${activeScope}/${indexPath}`));
const v1 = JSON.parse(read(".well-known/skills/index.json"));

test("scoped V2 consists of exactly three immutable archives with exact staged canonical members and unchanged active V1/V2", () => {
  assert.equal(
    sha(read(".well-known/skills/index.json")),
    "8792814ed254ada08c3d6faed87f89f49b9437adeb12c29a055560756ea3eac0",
  );
  assert.equal(
    sha(read(archive)),
    "7a7aaf5403224591ee85da4bb79f0f90083aad8b616bcd160169df949bdb7e4a",
  );
  assert.equal(
    sha(read(`${scope}/${indexPath}`)),
    "01551cbec3dc59cf9ef23d98eedbf17e3fd3e38365625e7c14bb760a7fe7e813",
  );
  assert.deepEqual(
    index.skills.map(({ digest }) => digest),
    [
      "sha256:ba6109fc69b98bcd5a057a5528244b094155683146c1b17ec9d90b8a090166ec",
      "sha256:a4a5b874699d66fe4399619e061b6d7cb2ab0323887953bd7f31d20efef87665",
      "sha256:be27a1c187ff8834a716b8015c1a0d507ba47f40b0f5f43b621fc04f706b6d08",
    ],
  );
  assert.equal(index.$schema, "https://schemas.agentskills.io/discovery/0.2.0/schema.json");
  assert.deepEqual(
    index.skills.map(({ name }) => name),
    v1.skills.map(({ name }) => name),
  );
  assert.deepEqual(
    index.skills.map(({ name, description }) => ({ name, description })),
    index.skills.map(({ name }) => ({
      name,
      description: readFileSync(`product/factory/skills/${name}/SKILL.md`, "utf8")
        .split("\n")[2]
        .slice("description: ".length),
    })),
  );
  assert.notEqual(index.skills[1].description, v1.skills[1].description);
  assert.equal(index.skills.length, 3);
  assert.deepEqual(read(indexPath), read(`${activeScope}/${indexPath}`));
  assert.notDeepEqual(read(indexPath), read(`${scope}/${indexPath}`));
  assert.equal(
    sha(read(indexPath)),
    "2340ac9d1e5442a28ceef71810cd0d488f32baf2cbc40b67918dab33a2c8c5e2",
  );
  assert.ok(SITE_FILES.some((item) => item.file === indexPath && item.directory === false));
  let count = 0;
  for (const [i, entry] of index.skills.entries()) {
    assert.equal(entry.type, "archive");
    assert.equal(entry.url, `/${scope}/artifacts/${entry.name}.zip`);
    const bytes = read(entry.url.slice(1));
    assert.equal(entry.digest, "sha256:" + sha(bytes));
    const zip = join(publicDir, entry.url.slice(1));
    assert.deepEqual(
      execFileSync("unzip", ["-Z1", zip], { encoding: "utf8" }).trim().split("\n"),
      [...v1.skills[i].files].sort(),
    );
    execFileSync("unzip", ["-t", zip]);
    for (const file of v1.skills[i].files) {
      const expected = readFileSync(`product/factory/skills/${entry.name}/${file}`);
      assert.deepEqual(execFileSync("unzip", ["-p", zip, file]), expected);
      const activeZip = join(publicDir, activeIndex.skills[i].url.slice(1));
      const activeBytes = read(activeIndex.skills[i].url.slice(1));
      assert.equal(activeIndex.skills[i].digest, "sha256:" + sha(activeBytes));
      assert.deepEqual(
        read(`.well-known/skills/${entry.name}/${file}`),
        execFileSync("unzip", ["-p", activeZip, file]),
      );
      assert.deepEqual(
        execFileSync("unzip", [
          "-p",
          join(publicDir, `codebyben-factory-${activeVersion}.zip`),
          `skills/${entry.name}/${file}`,
        ]),
        execFileSync("unzip", ["-p", activeZip, file]),
      );
      count++;
    }
  }
  assert.equal(count, 9);
  const files = readdirSync(join(publicDir, scope), { recursive: true, withFileTypes: true });
  assert.ok(files.every((file) => file.isDirectory() || file.isFile()));
  const actual = files
    .filter((file) => file.isFile())
    .map((file) => join(file.parentPath, file.name).slice(publicDir.length + 1))
    .sort();
  const expected = [
    `${scope}/${indexPath}`,
    ...index.skills.map((entry) => entry.url.slice(1)),
  ].sort();
  assert.deepEqual(actual, expected);
  for (const path of expected) {
    assert.ok(SITE_FILES.some((item) => item.file === path && item.directory === false));
  }
});

test("export is deterministic, idempotent and fails closed on immutable drift or unreviewed output", (t) => {
  const out = mkdtempSync(join(tmpdir(), "factory-immutable-"));
  t.after(() => rmSync(out, { recursive: true, force: true }));
  const mainZip = join(out, archive);
  const expected = [`${scope}/${indexPath}`, ...index.skills.map((entry) => entry.url.slice(1))];
  const cmd = () =>
    execFileSync("python3", ["scripts/export-factory.py", "--immutable-public", out], {
      stdio: "pipe",
    });
  writeFileSync(mainZip, read(archive));
  mkdirSync(join(out, ".well-known/skills"), { recursive: true });
  const stable = join(out, ".well-known/skills/index.json");
  writeFileSync(stable, read(".well-known/skills/index.json"));
  mkdirSync(join(out, "versions/previous"), { recursive: true });
  const old = join(out, "versions/previous/old.txt");
  writeFileSync(old, "old immutable");
  cmd();
  cmd();
  for (const path of expected) assert.deepEqual(readFileSync(join(out, path)), read(path));
  assert.deepEqual(readFileSync(stable), read(".well-known/skills/index.json"));
  assert.equal(readFileSync(old, "utf8"), "old immutable");
  assert.throws(() => readFileSync(join(out, indexPath)), { code: "ENOENT" });
  const target = join(out, expected[1]);
  const missing = join(out, expected[2]);
  rmSync(missing);
  writeFileSync(target, "different");
  assert.throws(cmd, /immutable Factory transport mismatch/);
  assert.equal(readFileSync(target, "utf8"), "different");
  assert.throws(() => readFileSync(missing), { code: "ENOENT" });
  writeFileSync(target, read(expected[1]));
  cmd();
  assert.deepEqual(readFileSync(missing), read(expected[2]));
  const extra = join(out, scope, ".private");
  writeFileSync(extra, "private");
  assert.throws(cmd, /unexpected Factory discovery file/);
  rmSync(extra);
  rmSync(target);
  symlinkSync(mainZip, target);
  assert.throws(cmd, /invalid Factory discovery output/);
  rmSync(target);
  linkSync(mainZip, target);
  assert.throws(
    cmd,
    /expected regular versioned Factory archive|does not match transport inputs|invalid Factory discovery output/,
  );
  rmSync(target);
  cmd();
  writeFileSync(join(out, expected[0]), "{}");
  assert.throws(cmd, /immutable Factory transport mismatch/);
  assert.equal(readFileSync(join(out, expected[0]), "utf8"), "{}");
  assert.deepEqual(readFileSync(stable), read(".well-known/skills/index.json"));
  assert.deepEqual(readFileSync(mainZip), read(archive));
  writeFileSync(mainZip, "wrong");
  assert.throws(cmd, /does not match transport inputs/);
});

test("preferred root promotion requires complete exact staged immutable and fallback bytes", (t) => {
  const out = mkdtempSync(join(tmpdir(), "factory-preferred-"));
  t.after(() => rmSync(out, { recursive: true, force: true }));
  const mainZip = join(out, archive);
  writeFileSync(mainZip, read(archive));
  const run = (mode) =>
    execFileSync("python3", ["scripts/export-factory.py", mode, out], { stdio: "pipe" });
  const activate = () => run("--preferred-v2-public");
  const preferred = join(out, indexPath);
  const immutable = join(out, scope, indexPath);
  const missing = join(out, index.skills[0].url.slice(1));
  const legacy = join(out, ".well-known/skills/codebyben-factory/SKILL.md");
  const originalArtifact = read(index.skills[0].url.slice(1));
  const originalLegacy = readFileSync("product/factory/skills/codebyben-factory/SKILL.md");

  // A promotion never stages or repairs artifacts or the fallback by itself.
  assert.throws(activate, /Factory export failed/);
  assert.throws(() => readFileSync(preferred), { code: "ENOENT" });
  run("--immutable-public");
  assert.throws(activate, /Factory export failed/);
  assert.throws(() => readFileSync(preferred), { code: "ENOENT" });
  run("--well-known-public");
  rmSync(missing);
  assert.throws(activate, /incomplete immutable Factory transport/);
  assert.throws(() => readFileSync(missing), { code: "ENOENT" });
  assert.throws(() => readFileSync(preferred), { code: "ENOENT" });

  writeFileSync(missing, "wrong bytes");
  assert.throws(activate, /immutable Factory transport mismatch/);
  assert.equal(readFileSync(missing, "utf8"), "wrong bytes");
  assert.throws(() => readFileSync(preferred), { code: "ENOENT" });
  writeFileSync(missing, originalArtifact);
  writeFileSync(legacy, "stale fallback");
  assert.throws(activate, /immutable Factory transport mismatch/);
  assert.equal(readFileSync(legacy, "utf8"), "stale fallback");
  assert.throws(() => readFileSync(preferred), { code: "ENOENT" });
  writeFileSync(legacy, originalLegacy);
  writeFileSync(mainZip, "wrong main archive");
  assert.throws(activate, /does not match transport inputs/);
  assert.throws(() => readFileSync(preferred), { code: "ENOENT" });
  writeFileSync(mainZip, read(archive));

  // Exact complete stage one gives the exact existing scoped descriptor.
  activate();
  activate();
  assert.deepEqual(readFileSync(preferred), readFileSync(immutable));
  const paths = [`${scope}/${indexPath}`, ...index.skills.map((entry) => entry.url.slice(1))];
  for (const path of paths) assert.deepEqual(readFileSync(join(out, path)), read(path));
  assert.deepEqual(readFileSync(legacy), originalLegacy);
  assert.deepEqual(readFileSync(mainZip), read(archive));

  // Do not silently overwrite an unexpected pointer or accept aliasing.
  writeFileSync(preferred, "{}");
  assert.throws(activate, /immutable Factory transport mismatch/);
  assert.equal(readFileSync(preferred, "utf8"), "{}");
  rmSync(preferred);
  symlinkSync(immutable, preferred);
  assert.throws(activate, /invalid Factory discovery output/);
  rmSync(preferred);
  linkSync(immutable, preferred);
  assert.throws(activate, /invalid Factory discovery output|immutable Factory transport mismatch/);
  rmSync(preferred);
  activate();
  run("--immutable-public");
  assert.deepEqual(readFileSync(preferred), read(`${scope}/${indexPath}`));
  assert.deepEqual(readFileSync(immutable), read(`${scope}/${indexPath}`));
});

test("stage1 export leaves real .19 active pointer and V1 files byte-identical; promotion refuses stale fallback and old pointer", (t) => {
  const out = mkdtempSync(join(tmpdir(), "factory-stage20-"));
  t.after(() => rmSync(out, { recursive: true, force: true }));
  const files = [
    indexPath,
    ".well-known/skills/index.json",
    ...v1.skills.flatMap(({ name, files }) =>
      files.map((file) => `.well-known/skills/${name}/${file}`),
    ),
  ];
  for (const file of files) {
    mkdirSync(join(out, file, ".."), { recursive: true });
    writeFileSync(join(out, file), read(file));
  }
  writeFileSync(join(out, archive), read(archive));
  const run = (mode) =>
    execFileSync("python3", ["scripts/export-factory.py", mode, out], { stdio: "pipe" });
  run("--immutable-public");
  for (const file of files) assert.deepEqual(readFileSync(join(out, file)), read(file), file);
  assert.throws(() => run("--preferred-v2-public"), /immutable Factory transport mismatch/);
  for (const file of files) assert.deepEqual(readFileSync(join(out, file)), read(file), file);
  run("--well-known-public");
  assert.throws(() => run("--preferred-v2-public"), /immutable Factory transport mismatch/);
  assert.deepEqual(readFileSync(join(out, indexPath)), read(indexPath));
});

test("preview.20 immutable descriptor and archives remain unchanged", () => {
  const historical = "versions/0.1.0-preview.20";
  const descriptor = read(`${historical}/${indexPath}`);
  assert.equal(sha(descriptor), "b929c28b2edc9ca7e95dde241b684a25dc997948136fec166d48e5570f5def77");
  const entries = JSON.parse(descriptor).skills;
  assert.equal(entries.length, 3);
  assert.deepEqual(
    entries.map(({ digest }) => digest),
    [
      "sha256:907849a541fe0e12735588f68321c31f4feda5dc2967ce7467d811c687f0dcd0",
      "sha256:e72eb7586490d035fbf282d6811fb0b874e1f4f04e9cc4c01d2310101b86a82a",
      "sha256:3f6e5a29ca84a7f480111f9cb108780ada24b58c0f9df0c8dde45a6086286ce0",
    ],
  );
  for (const entry of entries) {
    assert.equal(entry.url, `/${historical}/artifacts/${entry.name}.zip`);
    assert.equal("sha256:" + sha(read(entry.url.slice(1))), entry.digest);
  }
});

test("preview.21 immutable descriptor and archives remain unchanged", () => {
  const historical = "versions/0.1.0-preview.21";
  const descriptor = read(`${historical}/${indexPath}`);
  assert.equal(sha(descriptor), "d323bb8f5d6a2c561ff5fb5a05dca653c75ab63e583d66097fe47ab0e7178c30");
  const entries = JSON.parse(descriptor).skills;
  assert.equal(entries.length, 3);
  assert.deepEqual(
    entries.map(({ digest }) => digest),
    [
      "sha256:3770fca17829ed0cc4de2d406a397afbce1d3ebf99ee600e10d7d1317cdc1ecf",
      "sha256:e72eb7586490d035fbf282d6811fb0b874e1f4f04e9cc4c01d2310101b86a82a",
      "sha256:3f6e5a29ca84a7f480111f9cb108780ada24b58c0f9df0c8dde45a6086286ce0",
    ],
  );
  for (const entry of entries) {
    assert.equal(entry.url, `/${historical}/artifacts/${entry.name}.zip`);
    assert.equal("sha256:" + sha(read(entry.url.slice(1))), entry.digest);
  }
});

test("preview.23 immutable descriptor and archives remain unchanged", () => {
  const historical = "versions/0.1.0-preview.23";
  const descriptor = read(`${historical}/${indexPath}`);
  assert.equal(sha(descriptor), "7c5e2cd8189486fb395c3c865a8a74361c905f705c92eafd2ae684108dc3ed16");
  const entries = JSON.parse(descriptor).skills;
  assert.equal(entries.length, 3);
  assert.deepEqual(
    entries.map(({ digest }) => digest),
    [
      "sha256:b8fdf17415497645c95173bed9cd890663a4ffeb4c40870a1160cfb037a6fc73",
      "sha256:d0f8e3dfe4af3bc83634ee6a42c661680f747ed44b93bccc8317576ab719d39e",
      "sha256:99429e9873d120ff98cdf4fb141c26743559c808410af403fe7f0362153bf338",
    ],
  );
  for (const entry of entries) {
    assert.equal(entry.url, `/${historical}/artifacts/${entry.name}.zip`);
    assert.equal("sha256:" + sha(read(entry.url.slice(1))), entry.digest);
  }
});

test("preview.24 immutable descriptor and archives remain unchanged", () => {
  const historical = "versions/0.1.0-preview.24";
  assert.equal(
    sha(read("codebyben-factory-0.1.0-preview.24.zip")),
    "f9b978fc84ec725954db6cb8e702e53a4dbcf07e0dcdde7b3294034e2066443a",
  );
  const descriptor = read(`${historical}/${indexPath}`);
  assert.equal(sha(descriptor), "3611735861b06a65f3e3d18d364e8cdf93250635b7072d63630212b0c99d14c1");
  const entries = JSON.parse(descriptor).skills;
  assert.equal(entries.length, 3);
  assert.deepEqual(
    entries.map(({ digest }) => digest),
    [
      "sha256:fdbaa8e28a3acfaf7394720d70761da8fafa9c57533a5313f5162f18dc3267c7",
      "sha256:a8fa6c988ce8afc9b1539c3022287051bc971d3b6c55ea35f26b49acae7b123d",
      "sha256:139245be322a4a9ecbf36ed7408ba5799d14ad0e9bd41cdfed0e6d8a8de464b9",
    ],
  );
  for (const entry of entries) {
    assert.equal(entry.url, `/${historical}/artifacts/${entry.name}.zip`);
    assert.equal("sha256:" + sha(read(entry.url.slice(1))), entry.digest);
  }
});

test("preview.25 immutable descriptor and archives remain unchanged", () => {
  const historical = "versions/0.1.0-preview.25";
  assert.equal(
    sha(read("codebyben-factory-0.1.0-preview.25.zip")),
    "bc83eff6411a01c3ce6b6510bd1fb83d73093c49f521b0caffdc91bc9732d93f",
  );
  const descriptor = read(`${historical}/${indexPath}`);
  assert.equal(sha(descriptor), "8b5eee55fff696af8f3545deb039362c920a8435db1e851e330644cdd73c5bfd");
  const entries = JSON.parse(descriptor).skills;
  assert.equal(entries.length, 3);
  assert.deepEqual(
    entries.map(({ digest }) => digest),
    [
      "sha256:838f30d17c6482fa4e68d413298be56e0cf7a3051f3c383e31a7e688659f61cd",
      "sha256:ee5bda33ed98985bba53d4d4d9692f83f6dad6a3c3e77b89e5b5c9c817ffd70c",
      "sha256:48cd9aff3bf1e9ae2cd2a31745c95ed02bf215f0ec9ad75e744d05b068740ea5",
    ],
  );
  for (const entry of entries) {
    assert.equal(entry.url, `/${historical}/artifacts/${entry.name}.zip`);
    assert.equal("sha256:" + sha(read(entry.url.slice(1))), entry.digest);
  }
});

test("preview.26 immutable descriptor and archives remain unchanged", () => {
  const historical = "versions/0.1.0-preview.26";
  assert.equal(
    sha(read("codebyben-factory-0.1.0-preview.26.zip")),
    "5567aedfb186a84d300402c09cfc1f9f5f54ae13cde9cf58c6b1f824531adeaa",
  );
  const descriptor = read(`${historical}/${indexPath}`);
  assert.equal(sha(descriptor), "6b607e281a1c872f42de7f0dadf4bbdc9a0800bdedd7118d2c550409afd00af5");
  const entries = JSON.parse(descriptor).skills;
  assert.equal(entries.length, 3);
  assert.deepEqual(
    entries.map(({ digest }) => digest),
    [
      "sha256:6f28d71c423cad2f46bf3fa82d30038c0bf9f2e4caebfd148b35b759bca56e8f",
      "sha256:7b5057973a5d10f7934e76b1bfe4c50332dc8761df2bfd169b161a9b895853a6",
      "sha256:4a5899ee6f0dc43b5f65e60e92c857ba63b5ae7a116b533bc56040647d7ff6fb",
    ],
  );
  for (const entry of entries) {
    assert.equal(entry.url, `/${historical}/artifacts/${entry.name}.zip`);
    assert.equal("sha256:" + sha(read(entry.url.slice(1))), entry.digest);
  }
});

test("preview.27 immutable descriptor and archives remain unchanged", () => {
  const historical = "versions/0.1.0-preview.27";
  assert.equal(
    sha(read("codebyben-factory-0.1.0-preview.27.zip")),
    "c2eca9d6471c98d2a7846d8a4a9390cfc59d5e5a5a8a587b4029c6be439c295b",
  );
  const descriptor = read(`${historical}/${indexPath}`);
  assert.equal(sha(descriptor), "ff775001d6ac2b57b7b7d350563a9ceab400fdd92020044abbf86e25da658a77");
  const entries = JSON.parse(descriptor).skills;
  assert.equal(entries.length, 3);
  assert.deepEqual(
    entries.map(({ digest }) => digest),
    [
      "sha256:3390c0094c21d71be1a1cf2bf99e1ef6439ad46f90e4efaf453ded8de9f7b3b5",
      "sha256:3f19f6d20dd2b9ffaa597456869ebb1fc9bf6813279b8aea78f16b83cf27e316",
      "sha256:bf369203746f4098fb966c566c58442c6e581b712479501fe5af9a1d89ff346d",
    ],
  );
  for (const entry of entries) {
    assert.equal(entry.url, `/${historical}/artifacts/${entry.name}.zip`);
    assert.equal("sha256:" + sha(read(entry.url.slice(1))), entry.digest);
  }
});

test("preview.30 immutable descriptor and archives remain unchanged", () => {
  const historical = "versions/0.1.0-preview.30";
  assert.equal(
    sha(read("codebyben-factory-0.1.0-preview.30.zip")),
    "6211cc6a8aeaa10ceff93360a3318bdfe34987e4a4d6350971d2bf1b88917e32",
  );
  const descriptor = read(`${historical}/${indexPath}`);
  assert.equal(sha(descriptor), "d7f67ba5432f9c00df58d2f4daa7de6617e208cf7815eb060bdb81d1893bba82");
  const entries = JSON.parse(descriptor).skills;
  assert.equal(entries.length, 3);
  assert.deepEqual(
    entries.map(({ digest }) => digest),
    [
      "sha256:46b57500b8478c1d75b09e7d769076c3a2ea23da1bbab165f48d1fac0e3d29c5",
      "sha256:bf0c9271a65c5484088c0bf6df3c3979c3f380ba2c8f8e65e54db85d7490e404",
      "sha256:562aa6d4b0bc866531911f28c743f47f5ee6f39ceda9ef8ab5b2701bcfbd2a3f",
    ],
  );
  for (const entry of entries) {
    assert.equal(entry.url, `/${historical}/artifacts/${entry.name}.zip`);
    assert.equal("sha256:" + sha(read(entry.url.slice(1))), entry.digest);
  }
});

test("preview.31 immutable descriptor and archives remain unchanged", () => {
  const historical = "versions/0.1.0-preview.31";
  assert.equal(
    sha(read("codebyben-factory-0.1.0-preview.31.zip")),
    "f9c83eca9f43241f611d810e3fbd6b11555b809e0d8b7223e662c7e262d4ef8c",
  );
  const descriptor = read(`${historical}/${indexPath}`);
  assert.equal(sha(descriptor), "bcde46cecb0f6449892303166ef0144c14cc3565ca1899a550b87adcccbeb5cc");
  const entries = JSON.parse(descriptor).skills;
  assert.equal(entries.length, 3);
  assert.deepEqual(
    entries.map(({ digest }) => digest),
    [
      "sha256:c2839f440e7f77be01be4cf9f20ac9cdde9414d54d6e20a61243730ab26fbe14",
      "sha256:ca4e168afac3058e3a3f6c95dacdaec29995a451fd447a6cfb3c50819a67bf5d",
      "sha256:3c9430fe72ad9e96b5474bfc21afe5118cae9f395e49dd98fe7bf0d13301bc63",
    ],
  );
  for (const entry of entries) {
    assert.equal(entry.url, `/${historical}/artifacts/${entry.name}.zip`);
    assert.equal("sha256:" + sha(read(entry.url.slice(1))), entry.digest);
  }
});

test("catalog rebuild verifies stable and all immutable transports without any repair", (t) => {
  const out = mkdtempSync(join(tmpdir(), "factory-catalog-verifier-"));
  t.after(() => rmSync(out, { recursive: true, force: true }));
  const files = SITE_FILES.map(({ file }) => file)
    .filter(
      (file) =>
        file.startsWith("versions/") ||
        file.startsWith(".well-known/agent-skills/") ||
        /^codebyben-factory-0\.1\.0-preview\.(19|20|21|23|24|25|26|27|28|29|30|31|32)\.zip$/.test(
          file,
        ),
    )
    .concat([
      ".well-known/skills/index.json",
      ...v1.skills.flatMap(({ name, files }) =>
        files.map((file) => `.well-known/skills/${name}/${file}`),
      ),
    ]);
  for (const file of files) {
    mkdirSync(join(out, file, ".."), { recursive: true });
    writeFileSync(join(out, file), read(file));
  }
  const verify = () =>
    execFileSync("python3", ["scripts/export-factory.py", "--verify-catalog-public", out], {
      stdio: "pipe",
    });
  const bytes = () => files.map((file) => sha(readFileSync(join(out, file))));
  const initial = bytes();
  verify();
  assert.deepEqual(bytes(), initial);
  for (const file of [
    archive,
    "codebyben-factory-0.1.0-preview.19.zip",
    "codebyben-factory-0.1.0-preview.20.zip",
    "codebyben-factory-0.1.0-preview.21.zip",
    "codebyben-factory-0.1.0-preview.23.zip",
    "codebyben-factory-0.1.0-preview.24.zip",
    "codebyben-factory-0.1.0-preview.25.zip",
    "codebyben-factory-0.1.0-preview.26.zip",
    "codebyben-factory-0.1.0-preview.27.zip",
    "codebyben-factory-0.1.0-preview.28.zip",
    "codebyben-factory-0.1.0-preview.29.zip",
    "codebyben-factory-0.1.0-preview.30.zip",
    "codebyben-factory-0.1.0-preview.31.zip",
    indexPath,
    ".well-known/skills/codebyben-checkpoint/references/storage.md",
    "versions/0.1.0-preview.20/artifacts/codebyben-checkpoint.zip",
    "versions/0.1.0-preview.21/artifacts/codebyben-checkpoint.zip",
    "versions/0.1.0-preview.23/artifacts/codebyben-checkpoint.zip",
    "versions/0.1.0-preview.24/artifacts/codebyben-checkpoint.zip",
    "versions/0.1.0-preview.25/artifacts/codebyben-checkpoint.zip",
    "versions/0.1.0-preview.26/artifacts/codebyben-checkpoint.zip",
    "versions/0.1.0-preview.27/artifacts/codebyben-checkpoint.zip",
    "versions/0.1.0-preview.28/artifacts/codebyben-checkpoint.zip",
    "versions/0.1.0-preview.29/artifacts/codebyben-checkpoint.zip",
    "versions/0.1.0-preview.30/artifacts/codebyben-checkpoint.zip",
    "versions/0.1.0-preview.31/artifacts/codebyben-checkpoint.zip",
    `${scope}/artifacts/codebyben-checkpoint.zip`,
  ]) {
    const location = join(out, file);
    writeFileSync(location, "corrupt");
    const corrupted = bytes();
    assert.throws(verify, /Factory export failed/);
    assert.deepEqual(bytes(), corrupted, file);
    writeFileSync(location, read(file));
  }
  const missing = join(out, ".well-known/skills/index.json");
  rmSync(missing);
  assert.throws(verify, /Factory export failed/);
  assert.throws(() => readFileSync(missing), { code: "ENOENT" });
  writeFileSync(missing, read(".well-known/skills/index.json"));
  const pointer = join(out, indexPath);
  rmSync(pointer);
  symlinkSync(join(out, activeScope, indexPath), pointer);
  assert.throws(verify, /invalid Factory discovery output/);
  rmSync(pointer);
  writeFileSync(pointer, read(indexPath));
  verify();
  assert.deepEqual(bytes(), initial);

  // Even a coherent rebuild of the same version cannot replace published bytes.
  const source = mkdtempSync(join(tmpdir(), "factory-coherent-drift-"));
  t.after(() => rmSync(source, { recursive: true, force: true }));
  mkdirSync(join(source, "scripts"));
  mkdirSync(join(source, "product"));
  cpSync("scripts/export-factory.py", join(source, "scripts/export-factory.py"));
  cpSync("product/factory", join(source, "product/factory"), { recursive: true });
  cpSync("LICENSE", join(source, "LICENSE"));
  const edited = join(source, "product/factory/skills/codebyben-checkpoint/references/storage.md");
  writeFileSync(edited, readFileSync(edited, "utf8") + "\nA synthetic source-only change.\n");
  rmSync(join(out, archive));
  rmSync(join(out, scope), { recursive: true });
  const drift = (mode) =>
    execFileSync("python3", [join(source, "scripts/export-factory.py"), mode, out], {
      stdio: "pipe",
    });
  drift("--out");
  drift("--immutable-public");
  const coherent = bytes();
  for (const [i, file] of files.entries()) {
    if (file !== archive && !file.startsWith(scope + "/")) assert.equal(coherent[i], initial[i]);
  }
  assert.notDeepEqual(coherent, initial);
  assert.throws(
    () => drift("--verify-catalog-public"),
    /published Factory source archive mismatch/,
  );
  assert.deepEqual(bytes(), coherent);
  const generator = readFileSync("catalog/build-pages.mjs", "utf8");
  assert.match(
    generator,
    /spawnSync\(\s*"python3",\s*\[\s*"scripts\/export-factory\.py",\s*"--verify-catalog-public",\s*root/,
  );
  assert.doesNotMatch(generator, /--well-known-public/);
});
