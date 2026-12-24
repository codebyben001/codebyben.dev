#!/usr/bin/env node
import { randomUUID } from "node:crypto";
import {
  closeSync,
  constants,
  copyFileSync,
  existsSync,
  fstatSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join, relative, resolve, sep } from "node:path";
import { json } from "node:stream/consumers";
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
const GENERATED_FILES = [
  ...SKILL_FILES.map((name) => `skills/${PRODUCT_SKILL}/${name}`),
  ...PLUGIN_FILES.map((name) => `${PLUGIN_ROOT}/${name}`),
  ".claude-plugin/marketplace.json",
  ".agents/plugins/marketplace.json",
];
const GENERATED_FILE_SET = new Set(GENERATED_FILES);
const FORMAT_FILES = GENERATED_FILES.filter(
  (name) => name.endsWith(".md") || name.endsWith(".json"),
);
const ROOT_PLUGIN_SOURCES = [
  "plugin.json",
  ".claude-plugin/plugin.json",
  ".codex-plugin/plugin.json",
  ".codex-plugin",
];

function contained(root, candidate) {
  const resolvedRoot = resolve(root);
  const resolved = resolve(candidate);
  return resolved === resolvedRoot || resolved.startsWith(`${resolvedRoot}${sep}`);
}

function repoRel(path) {
  return relative(repoRoot, path).split(sep).join("/");
}

function namedPath(path) {
  const resolved = resolve(path);
  if (contained(repoRoot, resolved)) return repoRel(resolved);
  return path;
}

function pathStat(path) {
  try {
    return lstatSync(path);
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
      return null;
    }
    throw error;
  }
}

function listTree(root) {
  const files = [];
  const dirs = [];
  function walk(current) {
    for (const name of readdirSync(current).sort()) {
      const path = join(current, name);
      const stat = lstatSync(path);
      const rel = relative(root, path).split(sep).join("/");
      if (stat.isSymbolicLink()) throw new Error(`symlink ${namedPath(path)}`);
      if (stat.isDirectory()) {
        dirs.push(rel);
        walk(path);
      } else if (stat.isFile()) {
        files.push(rel);
      } else {
        throw new Error(`unknown member ${namedPath(path)}`);
      }
    }
  }
  const start = pathStat(root);
  if (!start) return { files, dirs };
  if (start.isSymbolicLink()) throw new Error(`symlink ${namedPath(root)}`);
  if (!start.isDirectory()) throw new Error(`conflict ${namedPath(root)}`);
  walk(root);
  return { files: files.sort(), dirs: dirs.sort() };
}

function assertNoSymlinkPath(rel) {
  let current = repoRoot;
  for (const part of rel.split("/")) {
    current = join(current, part);
    const stat = pathStat(current);
    if (!stat) return;
    if (stat.isSymbolicLink()) throw new Error(`symlink ${repoRel(current)}`);
  }
}

function assertGeneratedFileOrMissing(rel) {
  assertNoSymlinkPath(rel);
  const stat = pathStat(join(repoRoot, rel));
  if (!stat) return;
  if (!stat.isFile()) throw new Error(`conflict ${rel}`);
  if (stat.nlink !== 1) throw new Error(`hardlink ${rel}`);
}

function assertAllowedChildren(rel, allowed) {
  assertNoSymlinkPath(rel);
  const path = join(repoRoot, rel);
  const stat = pathStat(path);
  if (!stat) return;
  if (!stat.isDirectory()) throw new Error(`conflict ${rel}`);
  for (const name of readdirSync(path).sort()) {
    const child = `${rel}/${name}`;
    const childStat = pathStat(join(path, name));
    if (childStat?.isSymbolicLink()) throw new Error(`symlink ${child}`);
    if (!allowed.includes(name)) throw new Error(`unknown entry ${child}`);
  }
}

function ensureParentDirs(filePath, root = repoRoot) {
  if (!contained(root, filePath)) throw new Error("write escaped destination");
  if (!pathStat(root)?.isDirectory()) throw new Error(`conflict ${namedPath(root)}`);
  const parts = [];
  let current = dirname(filePath);
  while (contained(root, current) && current !== root) {
    parts.push(current);
    current = dirname(current);
  }
  parts.reverse();
  for (const dir of parts) {
    const stat = pathStat(dir);
    if (!stat) {
      mkdirSync(dir);
      continue;
    }
    if (stat.isSymbolicLink()) throw new Error(`symlink ${namedPath(dir)}`);
    if (!stat.isDirectory()) throw new Error(`conflict ${namedPath(dir)}`);
  }
}

function writeDeclared(rel, data) {
  if (!GENERATED_FILE_SET.has(rel)) throw new Error(`undeclared write ${rel}`);
  const path = join(repoRoot, rel);
  ensureParentDirs(path);
  assertGeneratedFileOrMissing(rel);

  // Never open the destination for writing. A late link swap cannot redirect
  // the bytes, and a failed write leaves the previous file intact.
  const temp = join(dirname(path), `.codebyben-${randomUUID()}.tmp`);
  const fd = openSync(
    temp,
    constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW,
    0o644,
  );
  try {
    try {
      if (fstatSync(fd).nlink !== 1) throw new Error(`hardlink ${rel}`);
      writeFileSync(fd, data);
    } finally {
      closeSync(fd);
    }
    assertGeneratedFileOrMissing(rel);
    renameSync(temp, path);
  } catch (error) {
    unlinkSync(temp);
    throw error;
  }
}

// Keep the synchronous build API, but give Prettier only in-memory content.
// No formatter process opens a generated path for writing.
function formatGenerated(outputs) {
  const input = FORMAT_FILES.map((name) => outputs.get(name).toString("utf8"));
  const formatted = spawnSync(
    process.execPath,
    [fileURLToPath(import.meta.url), "--format-stdin"],
    {
      cwd: repoRoot,
      input: JSON.stringify(input),
      encoding: "utf8",
      maxBuffer: 32 * 1024 * 1024,
    },
  );
  if (formatted.error) throw formatted.error;
  if (formatted.status !== 0) throw new Error(formatted.stderr || "prettier failed");
  const result = JSON.parse(formatted.stdout);
  if (
    !Array.isArray(result) ||
    result.length !== FORMAT_FILES.length ||
    result.some((text) => typeof text !== "string")
  ) {
    throw new Error("invalid prettier output");
  }
  FORMAT_FILES.forEach((name, index) => outputs.set(name, result[index]));
}

async function formatStdin() {
  const { format, resolveConfig } = await import("prettier");
  const input = await json(process.stdin);
  const formatted = [];
  for (const [index, name] of FORMAT_FILES.entries()) {
    const filepath = join(repoRoot, name);
    const config = await resolveConfig(filepath);
    formatted.push(await format(input[index], { ...config, filepath }));
  }
  process.stdout.write(JSON.stringify(formatted));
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
  if (!pathStat(root)) return;
  const tree = listTree(root);
  for (const dir of tree.dirs) {
    if (!allowedDirs.includes(dir)) {
      throw new Error(`undeclared directory ${namedPath(join(root, dir))}`);
    }
  }
  for (const file of tree.files) {
    if (!allowedFiles.includes(file)) {
      throw new Error(`undeclared file ${namedPath(join(root, file))}`);
    }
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

function assertSkillsRoot() {
  assertNoSymlinkPath("skills");
  const skillsRoot = join(repoRoot, "skills");
  const stat = pathStat(skillsRoot);
  if (!stat) return;
  if (!stat.isDirectory()) throw new Error("conflict skills");
  for (const name of readdirSync(skillsRoot).sort()) {
    const rel = `skills/${name}`;
    assertNoSymlinkPath(rel);
    const entry = pathStat(join(skillsRoot, name));
    if (!entry) continue;
    if (V1_SKILLS.includes(name)) throw new Error(`legacy folder ${rel}`);
    if (name !== PRODUCT_SKILL) throw new Error(`unknown entry ${rel}`);
    if (!entry.isDirectory()) throw new Error(`conflict ${rel}`);
  }
}

function assertRootPluginSourcesAbsent() {
  for (const rel of ROOT_PLUGIN_SOURCES) {
    assertNoSymlinkPath(rel);
    const stat = pathStat(join(repoRoot, rel));
    if (!stat) continue;
    if (rel === ".codex-plugin") throw new Error(`conflict ${rel}`);
    throw new Error(`custom manifest ${rel}`);
  }
}

function preflightBuild() {
  for (const rel of [
    "skills",
    `skills/${PRODUCT_SKILL}`,
    "plugins",
    PLUGIN_ROOT,
    ".claude-plugin",
    ".agents",
    ".agents/plugins",
    ...GENERATED_FILES,
    ...V1_SKILLS.map((name) => `skills/${name}`),
    ...ROOT_PLUGIN_SOURCES,
  ]) {
    assertNoSymlinkPath(rel);
  }
  assertRootPluginSourcesAbsent();
  assertSkillsRoot();
  assertAllowedChildren(".claude-plugin", ["marketplace.json"]);
  assertAllowedChildren(".agents", ["plugins"]);
  assertAllowedChildren(".agents/plugins", ["marketplace.json"]);
  assertAllowedChildren("plugins", [PLUGIN_NAME]);
  assertManagedTarget(publicSkillRoot, SKILL_FILES, ["assets", "references"]);
  assertManagedTarget(pluginRoot, PLUGIN_FILES, PLUGIN_DIRS);
  for (const rel of GENERATED_FILES) assertGeneratedFileOrMissing(rel);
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
  preflightBuild();
  const outputs = new Map();
  for (const { relativePath, data } of readDeclaredTree()) {
    if (relativePath === "LICENSE") {
      outputs.set(`${PLUGIN_ROOT}/LICENSE`, data);
    } else {
      const skill = `skills/${PRODUCT_SKILL}/${relativePath}`;
      outputs.set(skill, data);
      outputs.set(`${PLUGIN_ROOT}/${skill}`, data);
    }
  }
  for (const [name, manifest] of [
    [`${PLUGIN_ROOT}/.claude-plugin/plugin.json`, claudePlugin()],
    [`${PLUGIN_ROOT}/.codex-plugin/plugin.json`, codexPlugin()],
    [`${PLUGIN_ROOT}/plugin.json`, portablePlugin()],
    [".claude-plugin/marketplace.json", marketplaceClaude()],
    [".agents/plugins/marketplace.json", marketplaceCodex()],
  ]) {
    outputs.set(name, JSON.stringify(manifest, null, 2));
  }
  formatGenerated(outputs);
  preflightBuild();
  for (const [name, data] of outputs) writeDeclared(name, data);
  preflightBuild();
  assertNoForbiddenPluginMembers(pluginRoot);
  validateDistribution();
  return { pluginRoot, version: PLUGIN_VERSION };
}

function assertEmptyMirror(target) {
  const stat = pathStat(target);
  if (!stat?.isDirectory()) throw new Error("mirror destination must be an empty directory");
  if (readdirSync(target).length !== 0) throw new Error("mirror destination must be empty");
  return stat;
}

export function mirrorPlugin(destination) {
  if (!destination) throw new Error("missing --mirror");
  const target = resolve(destination);
  const initial = assertEmptyMirror(target);
  buildPlugin();
  const current = assertEmptyMirror(target);
  if (initial.dev !== current.dev || initial.ino !== current.ino) {
    throw new Error("mirror destination changed");
  }
  const expectedFiles = [
    "LICENSE",
    ".agents/plugins/marketplace.json",
    ".claude-plugin/marketplace.json",
    ...PLUGIN_FILES.map((name) => `${PLUGIN_ROOT}/${name}`),
  ].sort();
  for (const name of expectedFiles) {
    const path = join(target, name);
    ensureParentDirs(path, target);
    assertNoSymlinkPath(name);
    copyFileSync(join(repoRoot, name), path, constants.COPYFILE_EXCL);
  }
  const mirrored = listTree(target);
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

async function main(argv) {
  if (argv[0] === "--format-stdin") return formatStdin();
  const { mirror } = parseArgs(argv);
  const path = mirror ? mirrorPlugin(mirror) : buildPlugin().pluginRoot;
  process.stdout.write(`${path}\n`);
}

const invoked = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) {
  main(process.argv.slice(2)).catch((error) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  });
}
