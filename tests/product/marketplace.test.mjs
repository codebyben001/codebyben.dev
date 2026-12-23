import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, sep } from "node:path";
import { fileURLToPath } from "node:url";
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
import { buildPlugin, mirrorPlugin, validateDistribution } from "../../scripts/build-plugin.mjs";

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

function gitCopy(source) {
  const dest = mkdtempSync(join(tmpdir(), "codebyben-git-"));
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
  const result = run("bash", ["-lc", `command -v ${name}`]);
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

function assertInstalledPlugin(pluginRoot, listedVersion) {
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
  const workspace = mkdtempSync(join(tmpdir(), "codebyben-installed-read-"));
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
  rmSync(workspace, { recursive: true, force: true });
  return { root: pluginRoot, version, skillRoot };
}

function resolveClaudeInstall(listStdout) {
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
  return assertInstalledPlugin(root, entry.folderVersion || entry.version);
}

function resolveCodexInstall(listStdout, addStdout, env) {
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
  return assertInstalledPlugin(root, entry.version);
}

describe("marketplace plugin", () => {
  test("build is reproducible and trees match the product source", () => {
    const first = buildPlugin();
    const pluginFiles = walkFiles(join(repoRoot, PLUGIN_ROOT));
    const publicFiles = walkFiles(join(repoRoot, "skills", PRODUCT_SKILL));
    const snapshot = pluginFiles.map((name) => [
      name,
      readFileSync(join(repoRoot, PLUGIN_ROOT, name)),
    ]);
    const publicSnapshot = publicFiles.map((name) => [
      name,
      readFileSync(join(repoRoot, "skills", PRODUCT_SKILL, name)),
    ]);
    const marketplaceSnapshot = [
      [
        ".claude-plugin/marketplace.json",
        readFileSync(join(repoRoot, ".claude-plugin", "marketplace.json")),
      ],
      [
        ".agents/plugins/marketplace.json",
        readFileSync(join(repoRoot, ".agents", "plugins", "marketplace.json")),
      ],
    ];
    buildPlugin();
    assert.deepEqual(walkFiles(join(repoRoot, PLUGIN_ROOT)), pluginFiles);
    assert.deepEqual(walkFiles(join(repoRoot, "skills", PRODUCT_SKILL)), publicFiles);
    for (const [name, data] of snapshot) {
      assert.equal(Buffer.compare(data, readFileSync(join(repoRoot, PLUGIN_ROOT, name))), 0, name);
    }
    for (const [name, data] of publicSnapshot) {
      assert.equal(
        Buffer.compare(data, readFileSync(join(repoRoot, "skills", PRODUCT_SKILL, name))),
        0,
        name,
      );
    }
    for (const [name, data] of marketplaceSnapshot) {
      assert.equal(Buffer.compare(data, readFileSync(join(repoRoot, name))), 0, name);
    }
    assert.equal(first.version, PLUGIN_VERSION);
    validateDistribution();
    for (const name of SKILL_FILES) {
      assert.equal(
        Buffer.compare(
          readFileSync(join(repoRoot, "product", PRODUCT_SKILL, name)),
          readFileSync(join(repoRoot, "skills", PRODUCT_SKILL, name)),
        ),
        0,
        name,
      );
    }
  });

  test("manifests match host contracts and omit root plugin sources", () => {
    const claudeMarket = JSON.parse(
      readFileSync(join(repoRoot, ".claude-plugin", "marketplace.json"), "utf8"),
    );
    const codexMarket = JSON.parse(
      readFileSync(join(repoRoot, ".agents", "plugins", "marketplace.json"), "utf8"),
    );
    const portable = JSON.parse(readFileSync(join(repoRoot, PLUGIN_ROOT, "plugin.json"), "utf8"));
    const claude = JSON.parse(
      readFileSync(join(repoRoot, PLUGIN_ROOT, ".claude-plugin", "plugin.json"), "utf8"),
    );
    const codex = JSON.parse(
      readFileSync(join(repoRoot, PLUGIN_ROOT, ".codex-plugin", "plugin.json"), "utf8"),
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
    assert.equal(existsSync(join(repoRoot, "plugin.json")), false);
    assert.equal(existsSync(join(repoRoot, ".claude-plugin", "plugin.json")), false);
    assert.equal(existsSync(join(repoRoot, ".codex-plugin", "plugin.json")), false);
    for (const name of V1_SKILLS) {
      assert.equal(existsSync(join(repoRoot, "skills", name)), false);
    }
    const pluginFiles = walkFiles(join(repoRoot, PLUGIN_ROOT));
    for (const banned of ["preview", "examples", "worker", "hooks", "tests", "catalog"]) {
      assert.equal(
        pluginFiles.some((name) => name === banned || name.startsWith(`${banned}/`)),
        false,
        banned,
      );
    }
    assert.equal(pluginFiles.filter((name) => name.endsWith("SKILL.md")).length, 1);
  });

  test("mirror exports only marketplace descriptors, plugin subtree and license", () => {
    const parent = mkdtempSync(join(tmpdir(), "codebyben-mirror-"));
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

  test("rejects undeclared files and symlinks in managed targets", () => {
    const extra = join(repoRoot, "skills", PRODUCT_SKILL, "extra.txt");
    writeFileSync(extra, "nope\n");
    assert.throws(() => buildPlugin(), /undeclared file/);
    rmSync(extra);
    const link = join(repoRoot, PLUGIN_ROOT, "skills", PRODUCT_SKILL, "SKILL.link");
    symlinkSync(join(repoRoot, "product", PRODUCT_SKILL, "SKILL.md"), link);
    assert.throws(() => buildPlugin(), /symlink|undeclared file/);
    rmSync(link);
    buildPlugin();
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

  test("relative resource reads work from an unrelated workspace", () => {
    const workspace = mkdtempSync(join(tmpdir(), "codebyben-workspace-"));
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

  test("missing asset is rejected by the declared tree", () => {
    const hidden = join(repoRoot, "product", PRODUCT_SKILL, "assets", "review.html");
    const backup = readFileSync(hidden);
    rmSync(hidden);
    try {
      assert.throws(() => buildPlugin(), /missing assets\/review.html|missing/);
    } finally {
      writeFileSync(hidden, backup);
      buildPlugin();
    }
  });

  test("custom file in a legacy skill folder is preserved", () => {
    const folder = join(repoRoot, "skills", "start");
    const note = join(folder, "owner-note.txt");
    const skill = join(repoRoot, "skills", PRODUCT_SKILL, "SKILL.md");
    const beforeSkill = readFileSync(skill);
    mkdirSync(folder, { recursive: true });
    writeFileSync(note, "keep owner note\n");
    try {
      assert.throws(() => buildPlugin(), /skills\/start/);
      assert.equal(readFileSync(note, "utf8"), "keep owner note\n");
      assert.equal(Buffer.compare(readFileSync(skill), beforeSkill), 0);
    } finally {
      rmSync(folder, { recursive: true, force: true });
      buildPlugin();
    }
  });

  test("conflict abort names the path and leaves every existing byte intact", () => {
    const manifest = join(repoRoot, "plugin.json");
    const skill = join(repoRoot, "skills", PRODUCT_SKILL, "SKILL.md");
    const pluginManifest = join(repoRoot, PLUGIN_ROOT, "plugin.json");
    const beforeSkill = readFileSync(skill);
    const beforePlugin = readFileSync(pluginManifest);
    writeFileSync(manifest, '{"custom":true}\n');
    try {
      assert.throws(() => buildPlugin(), /plugin\.json/);
      assert.equal(readFileSync(manifest, "utf8"), '{"custom":true}\n');
      assert.equal(Buffer.compare(readFileSync(skill), beforeSkill), 0);
      assert.equal(Buffer.compare(readFileSync(pluginManifest), beforePlugin), 0);
    } finally {
      rmSync(manifest, { force: true });
      buildPlugin();
    }
  });

  test("build does not follow a symlink at a generated path", () => {
    const outside = mkdtempSync(join(tmpdir(), "codebyben-symlink-"));
    const secret = join(outside, "secret.txt");
    writeFileSync(secret, "outside-bytes\n");
    const skill = join(repoRoot, "skills", PRODUCT_SKILL, "SKILL.md");
    const backup = readFileSync(skill);
    rmSync(skill);
    symlinkSync(secret, skill);
    try {
      assert.throws(() => buildPlugin(), /symlink/);
      assert.equal(readFileSync(secret, "utf8"), "outside-bytes\n");
      assert.equal(lstatSync(skill).isSymbolicLink(), true);
    } finally {
      rmSync(skill, { force: true });
      writeFileSync(skill, backup);
      rmSync(outside, { recursive: true, force: true });
      buildPlugin();
    }
  });

  test("two clean builds are byte-identical", () => {
    buildPlugin();
    const files = [
      ...walkFiles(join(repoRoot, PLUGIN_ROOT)).map((name) => `${PLUGIN_ROOT}/${name}`),
      ...walkFiles(join(repoRoot, "skills", PRODUCT_SKILL)).map(
        (name) => `skills/${PRODUCT_SKILL}/${name}`,
      ),
      ".claude-plugin/marketplace.json",
      ".agents/plugins/marketplace.json",
    ].sort();
    const first = files.map((name) => [name, readFileSync(join(repoRoot, name))]);
    buildPlugin();
    const secondFiles = [
      ...walkFiles(join(repoRoot, PLUGIN_ROOT)).map((name) => `${PLUGIN_ROOT}/${name}`),
      ...walkFiles(join(repoRoot, "skills", PRODUCT_SKILL)).map(
        (name) => `skills/${PRODUCT_SKILL}/${name}`,
      ),
      ".claude-plugin/marketplace.json",
      ".agents/plugins/marketplace.json",
    ].sort();
    assert.deepEqual(secondFiles, files);
    for (const [name, data] of first) {
      assert.equal(Buffer.compare(data, readFileSync(join(repoRoot, name))), 0, name);
    }
  });

  test("installed plugin root and version resolve from host list records", () => {
    const home = mkdtempSync(join(tmpdir(), "codebyben-resolve-"));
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
    rmSync(home, { recursive: true, force: true });
  });

  test("customized installed copy is left in place", () => {
    const profile = mkdtempSync(join(tmpdir(), "codebyben-profile-"));
    const installed = join(profile, ".agents", "skills", PRODUCT_SKILL);
    mkdirSync(installed, { recursive: true });
    writeFileSync(join(installed, "SKILL.md"), "custom v1 copy\n");
    buildPlugin();
    assert.equal(readFileSync(join(installed, "SKILL.md"), "utf8"), "custom v1 copy\n");
  });

  test(
    "host install uses isolated profiles when claude and codex exist",
    { skip: !commandExists("claude") || !commandExists("codex") },
    () => {
      const candidate = gitCopy(repoRoot);
      const mirrorParent = mkdtempSync(join(tmpdir(), "codebyben-mirror-src-"));
      const mirror = join(mirrorParent, "mirror");
      mkdirSync(mirror);
      mirrorPlugin(mirror);
      const mirrorGit = gitCopy(mirror);

      function installHost(label, source) {
        const home = mkdtempSync(join(tmpdir(), `codebyben-${label}-`));
        const env = isolatedEnv(home);
        const cwd = mkdtempSync(join(tmpdir(), `codebyben-${label}-cwd-`));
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
        const claude = resolveClaudeInstall(claudeList.stdout);
        const codex = resolveCodexInstall(codexList.stdout, codexAdd.stdout, env);
        assert.equal(claude.version, PLUGIN_VERSION);
        assert.equal(codex.version, PLUGIN_VERSION);
        return { home, env, cwd, claude, codex };
      }

      const local = installHost("local", candidate);
      const relocated = installHost("mirror", mirrorGit);
      assert.notEqual(local.home, relocated.home);
      rmSync(local.home, { recursive: true, force: true });
      rmSync(relocated.home, { recursive: true, force: true });
      rmSync(candidate, { recursive: true, force: true });
      rmSync(mirrorGit, { recursive: true, force: true });
    },
  );
});
