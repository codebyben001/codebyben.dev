#!/usr/bin/env node
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import {
  MARKETPLACE_NAME,
  PLUGIN_NAME,
  PLUGIN_ROOT,
  PLUGIN_VERSION,
  PRODUCT_SKILL,
  V1_SKILLS,
} from "../catalog/stack.mjs";
import { readDeclaredTree, SKILL_FILES } from "./export-skill.mjs";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const pluginRoot = join(repoRoot, PLUGIN_ROOT);
const publicSkillRoot = join(repoRoot, "skills", PRODUCT_SKILL);
const pluginSkillRoot = join(pluginRoot, "skills", PRODUCT_SKILL);
const PORTABLE_SCHEMA = "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json";
const DESCRIPTION =
  "CodeByBen skill for one reviewed local job. Samples are scripted. No live model was scored.";

const PLUGIN_FILES = [
  "LICENSE",
  "plugin.json",
  ".claude-plugin/plugin.json",
  ".codex-plugin/plugin.json",
  ...SKILL_FILES.map((name) => `skills/${PRODUCT_SKILL}/${name}`),
];
const PLUGIN_DIRS = [
  ".claude-plugin",
  ".codex-plugin",
  "skills",
  `skills/${PRODUCT_SKILL}`,
  `skills/${PRODUCT_SKILL}/assets`,
  `skills/${PRODUCT_SKILL}/references`,
];

function contained(root, candidate) {
  const resolvedRoot = resolve(root);
  const resolved = resolve(candidate);
  return resolved === resolvedRoot || resolved.startsWith(`${resolvedRoot}${sep}`);
}

function listTree(root) {
  const files = [];
  const dirs = [];
  function walk(current) {
    for (const name of readdirSync(current).sort()) {
      const path = join(current, name);
      const stat = lstatSync(path);
      const rel = relative(root, path).split(sep).join("/");
      if (stat.isSymbolicLink()) throw new Error(`symlink ${rel}`);
      if (stat.isDirectory()) {
        dirs.push(rel);
        walk(path);
      } else if (stat.isFile()) {
        files.push(rel);
      } else {
        throw new Error(`unknown member ${rel}`);
      }
    }
  }
  if (!existsSync(root)) return { files, dirs };
  if (lstatSync(root).isSymbolicLink()) throw new Error(`symlink ${root}`);
  walk(root);
  return { files: files.sort(), dirs: dirs.sort() };
}

function writeJson(path, value) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}

function formatGenerated() {
  const formatted = spawnSync(
    "pnpm",
    ["exec", "prettier", "--write", ".claude-plugin", ".agents/plugins", "plugins", "skills"],
    { cwd: repoRoot, encoding: "utf8" },
  );
  if (formatted.status !== 0) throw new Error(formatted.stderr || "prettier failed");
}

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function marketplaceClaude() {
  return {
    name: MARKETPLACE_NAME,
    owner: { name: "CodeByBen", url: "https://codebyben.dev" },
    description: "CodeByBen skills as an installable plugin.",
    plugins: [
      {
        name: PLUGIN_NAME,
        source: `./${PLUGIN_ROOT}`,
        version: PLUGIN_VERSION,
        description:
          "Start from an ordinary request, run the reviewed local job, and stop at the human gate.",
        category: "engineering",
      },
    ],
  };
}

function marketplaceCodex() {
  return {
    name: MARKETPLACE_NAME,
    interface: { displayName: "CodeByBen" },
    plugins: [
      {
        name: PLUGIN_NAME,
        source: { source: "local", path: `./${PLUGIN_ROOT}` },
        policy: { installation: "AVAILABLE", authentication: "ON_USE" },
        category: "Productivity",
      },
    ],
  };
}

function claudePlugin() {
  return {
    name: PLUGIN_NAME,
    version: PLUGIN_VERSION,
    description: DESCRIPTION,
    author: { name: "CodeByBen", url: "https://codebyben.dev" },
    homepage: "https://codebyben.dev/plugin",
    repository: "https://github.com/codebyben001/codebyben.dev",
    license: "MIT",
    keywords: ["release", "skills", "eval", "review"],
  };
}

function codexPlugin() {
  return {
    name: PLUGIN_NAME,
    version: PLUGIN_VERSION,
    description: DESCRIPTION,
    author: { name: "CodeByBen", url: "https://codebyben.dev" },
    homepage: "https://codebyben.dev/plugin",
    repository: "https://github.com/codebyben001/codebyben.dev",
    license: "MIT",
    skills: "./skills/",
  };
}

function portablePlugin() {
  return {
    $schema: PORTABLE_SCHEMA,
    name: PLUGIN_NAME,
    version: PLUGIN_VERSION,
    description: DESCRIPTION,
  };
}

function assertClaudeMarketplace(doc) {
  if (doc.name !== MARKETPLACE_NAME) throw new Error("claude marketplace name");
  if (!doc.owner || doc.owner.name !== "CodeByBen") throw new Error("claude marketplace owner");
  if (!Array.isArray(doc.plugins) || doc.plugins.length !== 1) {
    throw new Error("claude marketplace plugins");
  }
  const entry = doc.plugins[0];
  if (entry.name !== PLUGIN_NAME) throw new Error("claude plugin name");
  if (entry.source !== `./${PLUGIN_ROOT}`) throw new Error("claude plugin source");
  if (entry.version !== PLUGIN_VERSION) throw new Error("claude plugin version");
}

function assertCodexMarketplace(doc) {
  if (doc.name !== MARKETPLACE_NAME) throw new Error("codex marketplace name");
  if (!doc.interface || doc.interface.displayName !== "CodeByBen") {
    throw new Error("codex marketplace interface");
  }
  if (!Array.isArray(doc.plugins) || doc.plugins.length !== 1) {
    throw new Error("codex marketplace plugins");
  }
  const entry = doc.plugins[0];
  if (entry.name !== PLUGIN_NAME) throw new Error("codex plugin name");
  if (!entry.source || entry.source.source !== "local") throw new Error("codex plugin source");
  if (entry.source.path !== `./${PLUGIN_ROOT}`) throw new Error("codex plugin path");
  if (!entry.policy || entry.policy.installation !== "AVAILABLE") {
    throw new Error("codex policy installation");
  }
  if (entry.policy.authentication !== "ON_USE") throw new Error("codex policy authentication");
  if (entry.category !== "Productivity") throw new Error("codex category");
}

function assertClaudePlugin(doc) {
  if (doc.name !== PLUGIN_NAME) throw new Error("claude plugin name");
  if (doc.version !== PLUGIN_VERSION) throw new Error("claude plugin version");
  if (typeof doc.description !== "string" || !doc.description) {
    throw new Error("claude plugin description");
  }
  if (Object.hasOwn(doc, "skills"))
    throw new Error("claude plugin must use default skill discovery");
}

function assertCodexPlugin(doc) {
  if (doc.name !== PLUGIN_NAME) throw new Error("codex plugin name");
  if (doc.version !== PLUGIN_VERSION) throw new Error("codex plugin version");
  if (doc.skills !== "./skills/") throw new Error("codex plugin skills");
}

function assertPortablePlugin(doc) {
  const allowed = new Set(["$schema", "name", "version", "description"]);
  for (const key of Object.keys(doc)) {
    if (!allowed.has(key)) throw new Error(`portable plugin unexpected ${key}`);
  }
  if (doc.$schema !== PORTABLE_SCHEMA) throw new Error("portable plugin schema");
  if (doc.name !== PLUGIN_NAME) throw new Error("portable plugin name");
  if (doc.version !== PLUGIN_VERSION) throw new Error("portable plugin version");
  if (typeof doc.description !== "string" || !doc.description) {
    throw new Error("portable plugin description");
  }
  if (Object.hasOwn(doc, "skills")) throw new Error("portable plugin must omit skills");
}

function assertManagedTarget(root, allowedFiles, allowedDirs) {
  if (!existsSync(root)) return;
  const tree = listTree(root);
  for (const dir of tree.dirs) {
    if (!allowedDirs.includes(dir)) throw new Error(`undeclared directory ${dir} in ${root}`);
  }
  for (const file of tree.files) {
    if (!allowedFiles.includes(file)) throw new Error(`undeclared file ${file} in ${root}`);
  }
}

function writeSkillTree(destination, files) {
  mkdirSync(destination, { recursive: true });
  for (const file of files) {
    if (file.relativePath === "LICENSE") continue;
    const target = join(destination, file.relativePath);
    if (!contained(destination, target)) throw new Error("write escaped destination");
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, file.data);
  }
}

function assertIdenticalTrees(left, right) {
  const leftTree = listTree(left);
  const rightTree = listTree(right);
  if (leftTree.files.join("\n") !== rightTree.files.join("\n")) {
    throw new Error("generated skill trees drifted");
  }
  for (const file of leftTree.files) {
    if (Buffer.compare(readFileSync(join(left, file)), readFileSync(join(right, file))) !== 0) {
      throw new Error(`generated skill bytes drifted for ${file}`);
    }
  }
}

function assertNoForbiddenPluginMembers(root) {
  const forbidden = [
    "preview",
    "examples",
    "cli",
    "worker",
    "hooks",
    "tests",
    "catalog",
    "src",
    "public",
  ];
  const tree = listTree(root);
  for (const name of [...tree.dirs, ...tree.files]) {
    const top = name.split("/")[0];
    if (forbidden.includes(top)) throw new Error(`forbidden plugin member ${name}`);
  }
}

function assertMigrationLinks() {
  const inventoryPath = join(repoRoot, "catalog", "historical-site-inventory.json");
  if (!existsSync(inventoryPath)) throw new Error("historical site inventory is missing");
  const inventory = readJson(inventoryPath);
  if (inventory.pin !== "73f99ee434c1bdf6bde5506ccbfb8d07912fc276") {
    throw new Error("historical inventory pin drifted");
  }
  for (const name of V1_SKILLS) {
    const publicSkill = join(repoRoot, "catalog", "public", "skills", name, "SKILL.md");
    if (!existsSync(publicSkill)) throw new Error(`migration link missing catalog skill ${name}`);
  }
  for (const rel of [
    "catalog/public/plugin.html",
    "catalog/public/skills/index.html",
    "catalog/public/skills/plugin.json",
  ]) {
    if (!existsSync(join(repoRoot, rel))) throw new Error(`keep reachable missing ${rel}`);
  }
}

function removeV1Sources() {
  const skillsRoot = join(repoRoot, "skills");
  if (!existsSync(skillsRoot)) return;
  if (lstatSync(skillsRoot).isSymbolicLink()) throw new Error("skills root is a symlink");
  for (const name of V1_SKILLS) {
    const target = join(skillsRoot, name);
    if (!existsSync(target)) continue;
    const stat = lstatSync(target);
    if (stat.isSymbolicLink()) throw new Error(`symlink v1 skill ${name}`);
    rmSync(target, { recursive: true, force: true });
  }
  for (const entry of readdirSync(skillsRoot, { withFileTypes: true })) {
    if (entry.name === PRODUCT_SKILL) continue;
    throw new Error(`undeclared skill entry ${entry.name}`);
  }
}

function removeRootPluginSources() {
  for (const rel of ["plugin.json", ".claude-plugin/plugin.json", ".codex-plugin/plugin.json"]) {
    const path = join(repoRoot, rel);
    if (!existsSync(path)) continue;
    if (lstatSync(path).isSymbolicLink()) throw new Error(`symlink ${rel}`);
    rmSync(path);
  }
  const codexDir = join(repoRoot, ".codex-plugin");
  if (existsSync(codexDir) && readdirSync(codexDir).length === 0)
    rmSync(codexDir, { recursive: true });
}

export function validateDistribution(root = repoRoot) {
  assertClaudeMarketplace(readJson(join(root, ".claude-plugin", "marketplace.json")));
  assertCodexMarketplace(readJson(join(root, ".agents", "plugins", "marketplace.json")));
  const plugin = join(root, PLUGIN_ROOT);
  assertClaudePlugin(readJson(join(plugin, ".claude-plugin", "plugin.json")));
  assertCodexPlugin(readJson(join(plugin, ".codex-plugin", "plugin.json")));
  assertPortablePlugin(readJson(join(plugin, "plugin.json")));
  const pluginSkill = join(plugin, "skills", PRODUCT_SKILL);
  const publicSkill = join(root, "skills", PRODUCT_SKILL);
  if (existsSync(publicSkill)) assertIdenticalTrees(publicSkill, pluginSkill);
  const skill = readFileSync(join(pluginSkill, "SKILL.md"), "utf8");
  if (/codebyben001\/codebyben\.dev/.test(skill)) {
    throw new Error("skill execution hard-codes the marketplace origin");
  }
}

export function buildPlugin({ root = repoRoot } = {}) {
  if (root !== repoRoot) throw new Error("build uses the repository root");
  assertMigrationLinks();
  assertManagedTarget(publicSkillRoot, SKILL_FILES, ["assets", "references"]);
  assertManagedTarget(pluginRoot, PLUGIN_FILES, PLUGIN_DIRS);
  const files = readDeclaredTree();
  writeSkillTree(publicSkillRoot, files);
  mkdirSync(pluginRoot, { recursive: true });
  writeSkillTree(pluginSkillRoot, files);
  const license = files.find((file) => file.relativePath === "LICENSE");
  if (!license) throw new Error("LICENSE missing from declared tree");
  writeFileSync(join(pluginRoot, "LICENSE"), license.data);
  writeJson(join(pluginRoot, ".claude-plugin", "plugin.json"), claudePlugin());
  writeJson(join(pluginRoot, ".codex-plugin", "plugin.json"), codexPlugin());
  writeJson(join(pluginRoot, "plugin.json"), portablePlugin());
  writeJson(join(repoRoot, ".claude-plugin", "marketplace.json"), marketplaceClaude());
  writeJson(join(repoRoot, ".agents", "plugins", "marketplace.json"), marketplaceCodex());
  assertManagedTarget(publicSkillRoot, SKILL_FILES, ["assets", "references"]);
  assertManagedTarget(pluginRoot, PLUGIN_FILES, PLUGIN_DIRS);
  assertNoForbiddenPluginMembers(pluginRoot);
  removeV1Sources();
  removeRootPluginSources();
  formatGenerated();
  validateDistribution();
  return { pluginRoot, version: PLUGIN_VERSION };
}

function copyFile(source, destination) {
  mkdirSync(dirname(destination), { recursive: true });
  if (lstatSync(source).isSymbolicLink()) throw new Error(`symlink ${source}`);
  writeFileSync(destination, readFileSync(source));
}

function copyTree(source, destination) {
  const tree = listTree(source);
  mkdirSync(destination, { recursive: true });
  for (const dir of tree.dirs) mkdirSync(join(destination, dir), { recursive: true });
  for (const file of tree.files) copyFile(join(source, file), join(destination, file));
}

export function mirrorPlugin(destination) {
  if (!destination) throw new Error("missing --mirror");
  const target = resolve(destination);
  if (
    !existsSync(target) ||
    !lstatSync(target).isDirectory() ||
    lstatSync(target).isSymbolicLink()
  ) {
    throw new Error("mirror destination must be an empty directory");
  }
  if (readdirSync(target).length !== 0) throw new Error("mirror destination must be empty");
  buildPlugin();
  copyFile(
    join(repoRoot, ".claude-plugin", "marketplace.json"),
    join(target, ".claude-plugin", "marketplace.json"),
  );
  copyFile(
    join(repoRoot, ".agents", "plugins", "marketplace.json"),
    join(target, ".agents", "plugins", "marketplace.json"),
  );
  copyTree(pluginRoot, join(target, PLUGIN_ROOT));
  copyFile(join(repoRoot, "LICENSE"), join(target, "LICENSE"));
  const mirrored = listTree(target);
  const expectedFiles = [
    "LICENSE",
    ".agents/plugins/marketplace.json",
    ".claude-plugin/marketplace.json",
    ...PLUGIN_FILES.map((name) => `${PLUGIN_ROOT}/${name}`),
  ].sort();
  if (mirrored.files.join("\n") !== expectedFiles.join("\n")) {
    throw new Error("mirror contents drifted");
  }
  return target;
}

function parseArgs(argv) {
  const mirrorIndex = argv.indexOf("--mirror");
  if (mirrorIndex === -1) return {};
  if (!argv[mirrorIndex + 1])
    throw new Error("usage: node scripts/build-plugin.mjs [--mirror <empty-directory>]");
  return { mirror: argv[mirrorIndex + 1] };
}

const invoked = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) {
  try {
    const args = parseArgs(process.argv.slice(2));
    if (args.mirror) {
      process.stdout.write(`${mirrorPlugin(args.mirror)}\n`);
    } else {
      const result = buildPlugin();
      process.stdout.write(`${result.pluginRoot}\n`);
    }
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
