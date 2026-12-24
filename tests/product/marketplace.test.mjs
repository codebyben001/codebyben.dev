import { spawnSync } from "node:child_process";
import fs, {
  cpSync,
  existsSync,
  linkSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { dirname, join, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  MARKETPLACE_NAME,
  PLUGIN_NAME,
  PLUGIN_ROOT,
  PLUGIN_VERSION,
  PRODUCT_SKILL,
  V1_SKILLS,
} from "../../catalog/stack.mjs";
import { SKILL_FILES } from "../../scripts/export-skill.mjs";
import { buildCheckout, scratch } from "./build-fixture.mjs";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const pluginId = `${PLUGIN_NAME}@${MARKETPLACE_NAME}`;

function run(command, args, options = {}) {
  return spawnSync(command, args, { encoding: "utf8", ...options });
}

function requireOk(result, label) {
  if (result.status !== 0) {
    throw new Error(`${label} exited ${result.status}\n${result.stdout}\n${result.stderr}`);
  }
  return result;
}

function walkFiles(root) {
  const files = [];
  function walk(current) {
    for (const name of readdirSync(current).sort()) {
      const path = join(current, name);
      const stat = lstatSync(path);
      if (stat.isDirectory()) walk(path);
      else files.push(path.slice(root.length + 1));
    }
  }
  walk(root);
  return files;
}

function generatedTree(root) {
  const tree = new Map();
  function visit(name) {
    const path = join(root, name);
    const stat = lstatSync(path);
    if (stat.isSymbolicLink()) tree.set(name, { link: readlinkSync(path) });
    else if (stat.isDirectory()) {
      tree.set(name, "directory");
      for (const child of readdirSync(path)) visit(join(name, child));
    } else {
      tree.set(name, { bytes: readFileSync(path), links: stat.nlink });
    }
  }
  for (const name of ["skills", "plugins", ".claude-plugin", ".agents", "plugin.json"]) {
    if (lstatSync(join(root, name), { throwIfNoEntry: false })) visit(name);
  }
  return tree;
}

async function conflictCheckout(t) {
  const checkout = await buildCheckout(t);
  checkout.buildPlugin();
  // Make even an otherwise byte-identical early rebuild observable.
  writeFileSync(join(checkout.root, "skills", PRODUCT_SKILL, "assets/defaults.json"), "{}\n");
  return checkout;
}

// Load the helper from a disposable checkout so only its inputs are mutated.
async function fixtureSource(t) {
  const file = "tests/product/build-fixture.mjs";
  const { root, buildPlugin } = await buildCheckout(t, [file]);
  const fixture = await import(pathToFileURL(join(root, file)));
  return { root, buildPlugin, fixture };
}

function assertPreserved({ root, buildPlugin }, pattern) {
  const before = generatedTree(root);
  assert.throws(() => buildPlugin(), pattern);
  assert.deepEqual(generatedTree(root), before);
}

// A deterministic swap after preflight, without timers or concurrent builds.
function onFirstWrite(t, directory, swap) {
  const open = fs.openSync;
  let swapped = false;
  const hook = t.mock.method(fs, "openSync", (path, flags, mode) => {
    if (!swapped && flags & fs.constants.O_WRONLY && dirname(path) === directory) {
      swapped = true;
      swap();
    }
    return open(path, flags, mode);
  });
  syncBuiltinESMExports();
  t.after(() => {
    hook.mock.restore();
    syncBuiltinESMExports();
    assert.equal(swapped, true);
  });
}

function isolatedEnv(home) {
  const claude = join(home, "claude");
  const codex = join(home, "codex");
  const config = join(home, ".config");
  const cache = join(home, ".cache");
  mkdirSync(claude, { recursive: true });
  mkdirSync(codex, { recursive: true });
  mkdirSync(config, { recursive: true });
  mkdirSync(cache, { recursive: true });
  return {
    ...process.env,
    HOME: home,
    CLAUDE_CONFIG_DIR: claude,
    CODEX_HOME: codex,
    XDG_CONFIG_HOME: config,
    XDG_CACHE_HOME: cache,
    NO_COLOR: "1",
    FORCE_COLOR: "0",
  };
}

function gitCopy(t, source) {
  const dest = scratch(t, "git");
  cpSync(source, dest, {
    recursive: true,
    filter: (src) => !src.includes(`${sep}node_modules`) && !src.includes(`${sep}.git`),
  });
  requireOk(run("git", ["init"], { cwd: dest }), "git init");
  requireOk(run("git", ["add", "-A"], { cwd: dest }), "git add");
  requireOk(
    run(
      "git",
      ["-c", "user.email=dev@example.test", "-c", "user.name=Dev", "commit", "-m", "candidate"],
      {
        cwd: dest,
      },
    ),
    "git commit",
  );
  return dest;
}

function findSkillFiles(root) {
  const found = [];
  function walk(current) {
    if (!existsSync(current)) return;
    for (const name of readdirSync(current)) {
      const path = join(current, name);
      let stat;
      try {
        stat = lstatSync(path);
      } catch {
        continue;
      }
      if (stat.isSymbolicLink()) continue;
      if (stat.isDirectory()) walk(path);
      else if (name === "SKILL.md") found.push(path);
    }
  }
  walk(root);
  return found;
}

function commandExists(name) {
  const result = run("bash", ["-c", `command -v ${name}`]);
  return result.status === 0;
}

function parseJsonOutput(text) {
  const trimmed = String(text ?? "").trim();
  const objectAt = trimmed.indexOf("{");
  const arrayAt = trimmed.indexOf("[");
  const starts = [objectAt, arrayAt].filter((index) => index >= 0);
  if (starts.length === 0) throw new Error(`no JSON in output:\n${trimmed}`);
  return JSON.parse(trimmed.slice(Math.min(...starts)));
}

function pluginManifestVersion(root) {
  for (const rel of [
    "plugin.json",
    join(".claude-plugin", "plugin.json"),
    join(".codex-plugin", "plugin.json"),
  ]) {
    const path = join(root, rel);
    if (!existsSync(path)) continue;
    const manifest = JSON.parse(readFileSync(path, "utf8"));
    if (manifest.name === PLUGIN_NAME && typeof manifest.version === "string") {
      return manifest.version;
    }
  }
  throw new Error(`plugin manifest missing at ${root}`);
}

function skillRootFromPlugin(pluginRoot) {
  const skill = join(pluginRoot, "skills", PRODUCT_SKILL);
  assert.equal(existsSync(join(skill, "SKILL.md")), true, skill);
  return skill;
}

function assertInstalledPlugin(t, pluginRoot, listedVersion) {
  assert.equal(existsSync(pluginRoot), true, pluginRoot);
  assert.equal(lstatSync(pluginRoot).isDirectory(), true, pluginRoot);
  const version = pluginManifestVersion(pluginRoot);
  assert.equal(version, PLUGIN_VERSION);
  if (listedVersion) assert.equal(listedVersion, PLUGIN_VERSION);
  const skills = findSkillFiles(pluginRoot).filter((path) =>
    path.endsWith(join(PRODUCT_SKILL, "SKILL.md")),
  );
  assert.equal(skills.length, 1, skills.join("\n"));
  const skillRoot = skillRootFromPlugin(pluginRoot);
  const candidateSkill = join(repoRoot, PLUGIN_ROOT, "skills", PRODUCT_SKILL);
  assert.equal(
    Buffer.compare(
      readFileSync(join(skillRoot, "assets", "review.html")),
      readFileSync(join(candidateSkill, "assets", "review.html")),
    ),
    0,
  );
  assert.equal(
    Buffer.compare(
      readFileSync(join(skillRoot, "assets", "result.schema.json")),
      readFileSync(join(candidateSkill, "assets", "result.schema.json")),
    ),
    0,
  );
  const workspace = scratch(t, "installed-read");
  const copied = join(workspace, PRODUCT_SKILL);
  cpSync(skillRoot, copied, { recursive: true });
  assert.equal(workspace.startsWith(pluginRoot), false);
  assert.equal(
    Buffer.compare(
      readFileSync(join(copied, "assets", "review.html")),
      readFileSync(join(candidateSkill, "assets", "review.html")),
    ),
    0,
  );
  return { root: pluginRoot, version, skillRoot };
}

function resolveClaudeInstall(t, listStdout) {
  const parsed = parseJsonOutput(listStdout);
  const rows = Array.isArray(parsed) ? parsed : (parsed.plugins ?? parsed.installed ?? []);
  const matches = rows.filter((row) => {
    const id = String(row.id ?? row.pluginId ?? row.name ?? "");
    return id === pluginId || id === PLUGIN_NAME || id.startsWith(`${PLUGIN_NAME}@`);
  });
  assert.equal(matches.length, 1, JSON.stringify(rows));
  const entry = matches[0];
  const root = entry.installPath || entry.readFromFolder;
  assert.equal(typeof root, "string", JSON.stringify(entry));
  assert.equal(root.length > 0, true);
  return assertInstalledPlugin(t, root, entry.folderVersion || entry.version);
}

function resolveCodexInstall(t, listStdout, addStdout, env) {
  const parsed = parseJsonOutput(listStdout);
  const rows = Array.isArray(parsed) ? parsed : (parsed.installed ?? []);
  const matches = rows.filter((row) => {
    const id = String(row.pluginId ?? row.id ?? "");
    return (
      (id === pluginId || row.name === PLUGIN_NAME) &&
      (row.marketplaceName === MARKETPLACE_NAME || id.endsWith(`@${MARKETPLACE_NAME}`)) &&
      row.installed !== false
    );
  });
  assert.equal(matches.length, 1, JSON.stringify(rows));
  const entry = matches[0];
  let root = null;
  if (addStdout) {
    const added = parseJsonOutput(addStdout);
    root = added.installedPath || added.installPath || null;
  }
  if (!root) {
    const version = entry.version || PLUGIN_VERSION;
    root = join(env.CODEX_HOME, "plugins", "cache", MARKETPLACE_NAME, PLUGIN_NAME, version);
  }
  return assertInstalledPlugin(t, root, entry.version);
}

describe("marketplace plugin", () => {
  for (const [name, type] of [
    ["LICENSE", "file"],
    [`product/${PRODUCT_SKILL}/assets`, "dir"],
  ]) {
    test(`fixture source rejects a symlink at ${name}`, async (t) => {
      const { root, buildPlugin, fixture } = await fixtureSource(t);
      const path = join(root, name);
      const outside = join(dirname(root), "outside");
      renameSync(path, outside);
      symlinkSync(outside, path, type);
      assert.throws(() => buildPlugin(), /symlink/);
      await assert.rejects(fixture.buildCheckout(t), { message: `symlink ${name}` });
    });
  }

  test("fixture source requires a regular file at the leaf", async (t) => {
    const { root, fixture } = await fixtureSource(t);
    const license = join(root, "LICENSE");
    rmSync(license);
    mkdirSync(license);
    await assert.rejects(fixture.buildCheckout(t), /not a file LICENSE/);
  });

  test("fixture source rejects paths outside the checkout", async (t) => {
    const { root, fixture } = await fixtureSource(t);
    const outside = join(dirname(root), "outside.txt");
    writeFileSync(outside, "outside\n", { flag: "wx" });
    for (const name of ["../outside.txt", outside, "..\\outside.txt"]) {
      await assert.rejects(fixture.buildCheckout(t, [name]), /unsafe fixture path/);
    }
  });

  test("build is reproducible and trees match the product source", async (t) => {
    const { root, buildPlugin, validateDistribution } = await buildCheckout(t);
    const first = buildPlugin();
    const snapshot = generatedTree(root);
    buildPlugin();
    assert.deepEqual(generatedTree(root), snapshot);
    assert.equal(first.version, PLUGIN_VERSION);
    validateDistribution();
    for (const name of SKILL_FILES) {
      assert.equal(
        Buffer.compare(
          readFileSync(join(repoRoot, "product", PRODUCT_SKILL, name)),
          readFileSync(join(root, "skills", PRODUCT_SKILL, name)),
        ),
        0,
        name,
      );
    }
  });

  test("manifests match host contracts and omit root plugin sources", async (t) => {
    const { root, buildPlugin } = await buildCheckout(t);
    buildPlugin();
    const claudeMarket = JSON.parse(
      readFileSync(join(root, ".claude-plugin", "marketplace.json"), "utf8"),
    );
    const codexMarket = JSON.parse(
      readFileSync(join(root, ".agents", "plugins", "marketplace.json"), "utf8"),
    );
    const portable = JSON.parse(readFileSync(join(root, PLUGIN_ROOT, "plugin.json"), "utf8"));
    const claude = JSON.parse(
      readFileSync(join(root, PLUGIN_ROOT, ".claude-plugin", "plugin.json"), "utf8"),
    );
    const codex = JSON.parse(
      readFileSync(join(root, PLUGIN_ROOT, ".codex-plugin", "plugin.json"), "utf8"),
    );
    assert.equal(claudeMarket.name, MARKETPLACE_NAME);
    assert.equal(claudeMarket.plugins[0].source, `./${PLUGIN_ROOT}`);
    assert.equal(claudeMarket.plugins[0].version, PLUGIN_VERSION);
    assert.deepEqual(codexMarket.plugins[0].source, {
      source: "local",
      path: `./${PLUGIN_ROOT}`,
    });
    assert.equal(codexMarket.plugins[0].policy.installation, "AVAILABLE");
    assert.equal(codexMarket.plugins[0].policy.authentication, "ON_USE");
    assert.equal(portable.$schema, "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json");
    assert.equal(portable.name, PLUGIN_NAME);
    assert.equal(portable.version, PLUGIN_VERSION);
    assert.equal(Object.hasOwn(portable, "skills"), false);
    assert.equal(Object.hasOwn(claude, "skills"), false);
    assert.equal(codex.skills, "./skills/");
    assert.equal(existsSync(join(root, "plugin.json")), false);
    assert.equal(existsSync(join(root, ".claude-plugin", "plugin.json")), false);
    assert.equal(existsSync(join(root, ".codex-plugin", "plugin.json")), false);
    for (const name of V1_SKILLS) {
      assert.equal(existsSync(join(root, "skills", name)), false);
    }
    const pluginFiles = walkFiles(join(root, PLUGIN_ROOT));
    for (const banned of ["preview", "examples", "worker", "hooks", "tests", "catalog"]) {
      assert.equal(
        pluginFiles.some((name) => name === banned || name.startsWith(`${banned}/`)),
        false,
        banned,
      );
    }
    assert.equal(pluginFiles.filter((name) => name.endsWith("SKILL.md")).length, 1);
  });

  test("mirror exports only marketplace descriptors, plugin subtree and license", async (t) => {
    const { mirrorPlugin, validateDistribution } = await buildCheckout(t);
    const parent = scratch(t, "mirror");
    const dest = join(parent, "mirror");
    mkdirSync(dest);
    mirrorPlugin(dest);
    const files = walkFiles(dest).sort();
    assert.equal(files.includes("LICENSE"), true);
    assert.equal(files.includes(".claude-plugin/marketplace.json"), true);
    assert.equal(files.includes(".agents/plugins/marketplace.json"), true);
    assert.equal(files.includes(`${PLUGIN_ROOT}/skills/${PRODUCT_SKILL}/SKILL.md`), true);
    assert.equal(
      files.some((name) => name.startsWith("catalog/") || name.startsWith("product/")),
      false,
    );
    validateDistribution(dest);
  });

  test("mirror refuses a symlink introduced while the plugin builds", async (t) => {
    const { root, mirrorPlugin } = await buildCheckout(t);
    const dest = scratch(t, "mirror");
    const outside = scratch(t, "outside");
    onFirstWrite(t, join(root, "skills", PRODUCT_SKILL), () => {
      symlinkSync(outside, join(dest, ".claude-plugin"), "dir");
    });
    try {
      assert.throws(() => mirrorPlugin(dest), /must be empty|symlink/);
    } finally {
      assert.deepEqual(readdirSync(outside), []);
    }
  });

  test("rejects undeclared files and symlinks in managed targets", async (t) => {
    const checkout = await conflictCheckout(t);
    const extra = join(checkout.root, "skills", PRODUCT_SKILL, "extra.txt");
    writeFileSync(extra, "nope\n", { flag: "wx" });
    assertPreserved(checkout, /undeclared file/);
    rmSync(extra);
    const link = join(checkout.root, PLUGIN_ROOT, "skills", PRODUCT_SKILL, "SKILL.link");
    symlinkSync(join(checkout.root, "product", PRODUCT_SKILL, "SKILL.md"), link);
    assertPreserved(checkout, /symlink|undeclared file/);
  });

  test("historical inventory pins v1 GitHub skill links", () => {
    const inventory = JSON.parse(
      readFileSync(join(repoRoot, "catalog", "historical-site-inventory.json"), "utf8"),
    );
    assert.equal(inventory.pin, "73f99ee434c1bdf6bde5506ccbfb8d07912fc276");
    assert.deepEqual(inventory.v1Skills, V1_SKILLS);
    const docs = readFileSync(join(repoRoot, "catalog", "public", "docs", "index.html"), "utf8");
    assert.equal(
      docs.includes(
        "https://github.com/codebyben001/codebyben.dev/blob/73f99ee434c1bdf6bde5506ccbfb8d07912fc276/skills/start/SKILL.md",
      ),
      true,
    );
    const selfHost = readFileSync(join(repoRoot, "product", "SELF-HOST.md"), "utf8");
    assert.equal(selfHost.includes("Disable stale v1 copies in the host manager"), true);
    assert.equal(selfHost.includes("retained v1 copy"), true);
    assert.equal(selfHost.includes("Never register two marketplaces with the same name"), true);
    const skill = readFileSync(join(repoRoot, "skills", PRODUCT_SKILL, "SKILL.md"), "utf8");
    assert.equal(skill.includes("npx "), false);
    assert.equal(skill.includes("npm "), false);
    assert.equal(skill.includes("codebyben001/codebyben.dev"), false);
  });

  test("relative resource reads work from an unrelated workspace", (t) => {
    const workspace = scratch(t, "workspace");
    const skill = join(repoRoot, "skills", PRODUCT_SKILL);
    const viewer = readFileSync(join(skill, "assets", "review.html"));
    const schema = readFileSync(join(skill, "assets", "result.schema.json"));
    assert.equal(viewer.length > 0, true);
    assert.equal(schema.length > 0, true);
    const copied = join(workspace, PRODUCT_SKILL);
    cpSync(skill, copied, { recursive: true });
    assert.equal(Buffer.compare(readFileSync(join(copied, "assets", "review.html")), viewer), 0);
    assert.equal(workspace.startsWith(repoRoot), false);
  });

  test("missing asset is rejected by the declared tree", async (t) => {
    const checkout = await conflictCheckout(t);
    rmSync(join(checkout.root, "product", PRODUCT_SKILL, "assets", "review.html"));
    assertPreserved(checkout, /missing assets\/review.html/);
  });

  test("custom file in a legacy skill folder is preserved", async (t) => {
    const checkout = await conflictCheckout(t);
    const folder = join(checkout.root, "skills", "start");
    mkdirSync(folder);
    writeFileSync(join(folder, "SKILL.md"), "legacy skill\n", { flag: "wx" });
    writeFileSync(join(folder, "owner-note.txt"), "keep owner note\n", { flag: "wx" });
    assertPreserved(checkout, /legacy folder skills\/start/);
  });

  test("conflict abort names the path and leaves every existing byte intact", async (t) => {
    const checkout = await conflictCheckout(t);
    writeFileSync(join(checkout.root, "plugin.json"), '{"custom":true}\n', { flag: "wx" });
    assertPreserved(checkout, /custom manifest plugin\.json/);
  });

  test("build does not follow a symlink at a generated path", async (t) => {
    const checkout = await conflictCheckout(t);
    const secret = join(dirname(checkout.root), "outside.txt");
    writeFileSync(secret, "outside-bytes\n", { flag: "wx" });
    const skill = join(checkout.root, "skills", PRODUCT_SKILL, "SKILL.md");
    rmSync(skill);
    symlinkSync(secret, skill);
    assertPreserved(checkout, /symlink/);
    assert.equal(readFileSync(secret, "utf8"), "outside-bytes\n");
  });

  for (const name of [
    `skills/${PRODUCT_SKILL}/SKILL.md`,
    ".agents/plugins/marketplace.json",
    `${PLUGIN_ROOT}/skills/${PRODUCT_SKILL}/references/verify.md`,
    `${PLUGIN_ROOT}/LICENSE`,
  ]) {
    test(`rejects a hardlink at ${name} before writing any output`, async (t) => {
      const checkout = await conflictCheckout(t);
      const outside = join(dirname(checkout.root), "outside.txt");
      writeFileSync(outside, "outside-bytes\n", { flag: "wx" });
      const target = join(checkout.root, name);
      rmSync(target);
      linkSync(outside, target);
      try {
        assertPreserved(
          checkout,
          (error) => error.message.includes("hardlink") && error.message.includes(name),
        );
      } finally {
        assert.equal(readFileSync(outside, "utf8"), "outside-bytes\n");
        assert.equal(lstatSync(outside).nlink, 2);
      }
    });
  }

  for (const [kind, link] of [
    ["hardlink", linkSync],
    ["symlink", symlinkSync],
  ]) {
    test(`rechecks a ${kind} swapped in during the write`, async (t) => {
      const { root, buildPlugin } = await conflictCheckout(t);
      const outside = join(dirname(root), "outside.txt");
      writeFileSync(outside, "outside-bytes\n", { flag: "wx" });
      const target = join(root, "skills", PRODUCT_SKILL, "SKILL.md");
      onFirstWrite(t, dirname(target), () => {
        rmSync(target);
        link(outside, target);
      });
      assert.throws(() => buildPlugin(), new RegExp(kind));
      assert.equal(readFileSync(outside, "utf8"), "outside-bytes\n");
      assert.equal(lstatSync(target).isSymbolicLink(), kind === "symlink");
      assert.equal(lstatSync(outside).nlink, kind === "hardlink" ? 2 : 1);
      assert.deepEqual(readdirSync(dirname(target)).sort(), ["SKILL.md", "assets", "references"]);
    });
  }

  test("formatter failure leaves all previous outputs intact", async (t) => {
    const checkout = await conflictCheckout(t);
    writeFileSync(join(checkout.root, "product", PRODUCT_SKILL, "assets/defaults.json"), "{{\n");
    assertPreserved(checkout, /Unexpected token|SyntaxError|prettier/i);
  });

  test("running the preservation tests leaves an owner's existing checkout intact", async (t) => {
    const file = "tests/product/marketplace.test.mjs";
    const { root, buildPlugin } = await buildCheckout(t, [file, "tests/product/build-fixture.mjs"]);
    buildPlugin();
    mkdirSync(join(root, "skills/start"));
    for (const [name, text] of [
      ["skills/start/SKILL.md", "Legacy skill with local changes"],
      ["skills/start/owner-note.txt", "Existing note"],
      ["skills/start/unrelated.txt", "Independent notes"],
      ["plugin.json", '{"name":"local-plugin"}'],
    ]) {
      writeFileSync(join(root, name), text, { flag: "wx" });
    }
    const before = generatedTree(root);
    const result = run(
      process.execPath,
      [
        "--test",
        "--test-reporter=tap",
        "--test-name-pattern=custom file in a legacy|conflict abort",
        file,
      ],
      { cwd: root, env: { ...process.env, NODE_TEST_CONTEXT: undefined } },
    );
    assert.deepEqual(generatedTree(root), before);
    requireOk(result, "preservation tests");
    assert.match(result.stdout, /^# pass 2$/m);
  });

  test("two clean builds are byte-identical", async (t) => {
    const first = await buildCheckout(t);
    const second = await buildCheckout(t);
    first.buildPlugin();
    second.buildPlugin();
    assert.deepEqual(generatedTree(first.root), generatedTree(second.root));
  });

  test("installed plugin root and version resolve from host list records", (t) => {
    const home = scratch(t, "resolve");
    const env = isolatedEnv(home);
    const claudeRoot = join(
      env.CLAUDE_CONFIG_DIR,
      "plugins",
      "cache",
      MARKETPLACE_NAME,
      PLUGIN_NAME,
      PLUGIN_VERSION,
    );
    const codexRoot = join(
      env.CODEX_HOME,
      "plugins",
      "cache",
      MARKETPLACE_NAME,
      PLUGIN_NAME,
      PLUGIN_VERSION,
    );
    cpSync(join(repoRoot, PLUGIN_ROOT), claudeRoot, { recursive: true });
    cpSync(join(repoRoot, PLUGIN_ROOT), codexRoot, { recursive: true });
    const claude = resolveClaudeInstall(
      t,
      JSON.stringify([
        {
          id: pluginId,
          version: PLUGIN_VERSION,
          scope: "user",
          enabled: true,
          installPath: claudeRoot,
        },
      ]),
    );
    const inplace = resolveClaudeInstall(
      t,
      JSON.stringify([
        {
          id: pluginId,
          version: PLUGIN_VERSION,
          scope: "user",
          enabled: true,
          readFromFolder: claudeRoot,
          folderVersion: PLUGIN_VERSION,
        },
      ]),
    );
    const codex = resolveCodexInstall(
      t,
      JSON.stringify({
        installed: [
          {
            pluginId,
            name: PLUGIN_NAME,
            marketplaceName: MARKETPLACE_NAME,
            version: PLUGIN_VERSION,
            installed: true,
            enabled: true,
            source: { source: "local", path: join(repoRoot, PLUGIN_ROOT) },
          },
        ],
        available: [],
      }),
      JSON.stringify({
        pluginId,
        name: PLUGIN_NAME,
        marketplaceName: MARKETPLACE_NAME,
        version: PLUGIN_VERSION,
        installedPath: codexRoot,
      }),
      env,
    );
    const cached = resolveCodexInstall(
      t,
      JSON.stringify({
        installed: [
          {
            pluginId,
            name: PLUGIN_NAME,
            marketplaceName: MARKETPLACE_NAME,
            version: PLUGIN_VERSION,
            installed: true,
            enabled: true,
          },
        ],
      }),
      null,
      env,
    );
    assert.equal(claude.root, claudeRoot);
    assert.equal(inplace.root, claudeRoot);
    assert.equal(codex.root, codexRoot);
    assert.equal(cached.root, codexRoot);
    assert.equal(claude.version, PLUGIN_VERSION);
    assert.equal(codex.version, PLUGIN_VERSION);
  });

  test("customized installed copy is left in place", async (t) => {
    const { buildPlugin } = await buildCheckout(t);
    const profile = scratch(t, "profile");
    const installed = join(profile, ".agents", "skills", PRODUCT_SKILL);
    mkdirSync(installed, { recursive: true });
    writeFileSync(join(installed, "SKILL.md"), "custom v1 copy\n");
    buildPlugin();
    assert.equal(readFileSync(join(installed, "SKILL.md"), "utf8"), "custom v1 copy\n");
  });

  test(
    "host install uses isolated profiles when claude and codex exist",
    { skip: !commandExists("claude") || !commandExists("codex") },
    async (t) => {
      const { root, mirrorPlugin } = await buildCheckout(t);
      const mirrorParent = scratch(t, "mirror-src");
      const mirror = join(mirrorParent, "mirror");
      mkdirSync(mirror);
      mirrorPlugin(mirror);
      const candidate = gitCopy(t, root);
      const mirrorGit = gitCopy(t, mirror);

      function installHost(label, source) {
        const home = scratch(t, label);
        const env = isolatedEnv(home);
        const cwd = scratch(t, `${label}-cwd`);
        requireOk(
          run("claude", ["plugin", "marketplace", "add", source], { env, cwd }),
          "claude marketplace add",
        );
        requireOk(
          run("claude", ["plugin", "install", pluginId], { env, cwd }),
          "claude plugin install",
        );
        requireOk(
          run("codex", ["plugin", "marketplace", "add", source], { env, cwd }),
          "codex marketplace add",
        );
        const codexAdd = requireOk(
          run("codex", ["plugin", "add", pluginId, "--json"], { env, cwd }),
          "codex plugin add",
        );
        const claudeList = requireOk(
          run("claude", ["plugin", "list", "--json"], { env, cwd }),
          "claude plugin list",
        );
        const codexList = requireOk(
          run("codex", ["plugin", "list", "--marketplace", MARKETPLACE_NAME, "--json"], {
            env,
            cwd,
          }),
          "codex plugin list",
        );
        const claude = resolveClaudeInstall(t, claudeList.stdout);
        const codex = resolveCodexInstall(t, codexList.stdout, codexAdd.stdout, env);
        assert.equal(claude.version, PLUGIN_VERSION);
        assert.equal(codex.version, PLUGIN_VERSION);
        return { home, env, cwd, claude, codex };
      }

      const local = installHost("local", candidate);
      const relocated = installHost("mirror", mirrorGit);
      assert.notEqual(local.home, relocated.home);
    },
  );
});
