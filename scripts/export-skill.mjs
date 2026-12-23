import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const defaultSkillRoot = join(repoRoot, "product", "codebyben");
const MAX_FILE_BYTES = 1024 * 1024;
const MAX_TOTAL_BYTES = 4 * 1024 * 1024;
const ZIP_TIME = 0;
const ZIP_DATE = ((2020 - 1980) << 9) | (1 << 5) | 1;

export const DECLARED_FILES = [
  "LICENSE",
  "SKILL.md",
  "assets/compare.schema.json",
  "assets/defaults.json",
  "assets/handoff.schema.json",
  "assets/inspect.schema.json",
  "assets/plan.schema.json",
  "assets/preferences.schema.json",
  "assets/result.schema.json",
  "assets/results.schema.json",
  "assets/review.html",
  "assets/review.schema.json",
  "assets/verify.schema.json",
  "references/compare.md",
  "references/context.md",
  "references/contract.md",
  "references/customize.md",
  "references/inspect.md",
  "references/plan.md",
  "references/resume.md",
  "references/review.md",
  "references/verify.md",
  "references/visual.md",
];

const DECLARED_DIRS = ["assets", "references"];

export const SKILL_FILES = DECLARED_FILES.filter((name) => name !== "LICENSE");

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let i = 0; i < 8; i += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function u16(value) {
  const buffer = Buffer.alloc(2);
  buffer.writeUInt16LE(value);
  return buffer;
}

function u32(value) {
  const buffer = Buffer.alloc(4);
  buffer.writeUInt32LE(value);
  return buffer;
}

function zipStore(entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name, "utf8");
    const data = entry.data;
    const crc = crc32(data);
    const local = Buffer.concat([
      u32(0x04034b50),
      u16(20),
      u16(0),
      u16(0),
      u16(ZIP_TIME),
      u16(ZIP_DATE),
      u32(crc),
      u32(data.length),
      u32(data.length),
      u16(name.length),
      u16(0),
      name,
      data,
    ]);
    const central = Buffer.concat([
      u32(0x02014b50),
      u16(20),
      u16(20),
      u16(0),
      u16(0),
      u16(ZIP_TIME),
      u16(ZIP_DATE),
      u32(crc),
      u32(data.length),
      u32(data.length),
      u16(name.length),
      u16(0),
      u16(0),
      u16(0),
      u16(0),
      u32(entry.directory ? 0x10 : 0),
      u32(offset),
      name,
    ]);
    locals.push(local);
    centrals.push(central);
    offset += local.length;
  }
  const centralDir = Buffer.concat(centrals);
  const end = Buffer.concat([
    u32(0x06054b50),
    u16(0),
    u16(0),
    u16(entries.length),
    u16(entries.length),
    u32(centralDir.length),
    u32(offset),
    u16(0),
  ]);
  return Buffer.concat([...locals, centralDir, end]);
}

function contained(root, candidate) {
  const resolvedRoot = resolve(root);
  const resolved = resolve(candidate);
  return resolved === resolvedRoot || resolved.startsWith(`${resolvedRoot}${sep}`);
}

function assertSafeRelative(relativePath) {
  if (!relativePath || relativePath.startsWith("/") || relativePath.includes("\\")) {
    throw new Error(`unsafe path ${relativePath}`);
  }
  if (relativePath.split("/").includes("..")) throw new Error(`unsafe path ${relativePath}`);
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
  walk(root);
  return { files: files.sort(), dirs: dirs.sort() };
}

function collectReferences(text) {
  const found = new Set();
  const pattern = /(?:references|assets)\/[A-Za-z0-9._-]+/g;
  for (const match of text.matchAll(pattern)) found.add(match[0]);
  return [...found];
}

function looksPersonal(text) {
  return (
    /\/home\/[A-Za-z0-9._-]+/.test(text) ||
    /\/Users\/[A-Za-z0-9._-]+/.test(text) ||
    /BEGIN [A-Z ]*PRIVATE KEY/.test(text)
  );
}

export function readDeclaredTree(skillRoot = defaultSkillRoot) {
  if (!existsSync(skillRoot) || lstatSync(skillRoot).isSymbolicLink()) {
    throw new Error("skill root is missing or a symlink");
  }
  const licensePath = join(repoRoot, "LICENSE");
  if (!existsSync(licensePath) || lstatSync(licensePath).isSymbolicLink()) {
    throw new Error("LICENSE is missing or a symlink");
  }
  const files = [];
  let total = 0;
  for (const relativePath of DECLARED_FILES) {
    assertSafeRelative(relativePath);
    const source = relativePath === "LICENSE" ? licensePath : join(skillRoot, relativePath);
    if (!contained(relativePath === "LICENSE" ? repoRoot : skillRoot, source)) {
      throw new Error(`path escapes ${relativePath}`);
    }
    if (!existsSync(source)) throw new Error(`missing ${relativePath}`);
    const stat = lstatSync(source);
    if (stat.isSymbolicLink()) throw new Error(`symlink ${relativePath}`);
    if (!stat.isFile()) throw new Error(`not a file ${relativePath}`);
    const data = readFileSync(source);
    if (data.includes(0)) throw new Error(`unknown binary ${relativePath}`);
    if (data.length > MAX_FILE_BYTES) throw new Error(`oversize ${relativePath}`);
    const text = data.toString("utf8");
    if (looksPersonal(text)) throw new Error(`personal data ${relativePath}`);
    total += data.length;
    files.push({ relativePath, data, text });
  }
  if (total > MAX_TOTAL_BYTES) throw new Error("export exceeds size limit");
  const present = new Set(DECLARED_FILES.filter((name) => name !== "LICENSE"));
  for (const file of files) {
    if (file.relativePath === "LICENSE" || file.relativePath.endsWith(".html")) continue;
    for (const ref of collectReferences(file.text)) {
      if (!present.has(ref) && !DECLARED_FILES.includes(ref)) {
        throw new Error(`unresolved reference ${ref} in ${file.relativePath}`);
      }
      if (!existsSync(join(skillRoot, ref))) {
        throw new Error(`missing reference ${ref} in ${file.relativePath}`);
      }
    }
  }
  const tree = listTree(skillRoot);
  for (const dir of tree.dirs) {
    if (!DECLARED_DIRS.includes(dir)) throw new Error(`unrecognized directory ${dir}`);
  }
  for (const file of tree.files) {
    if (!present.has(file)) throw new Error(`unrecognized member ${file}`);
  }
  return files;
}

function writeTree(destination, files) {
  mkdirSync(join(destination, "codebyben"));
  mkdirSync(join(destination, "codebyben", "assets"));
  mkdirSync(join(destination, "codebyben", "references"));
  for (const file of files) {
    const target = join(destination, "codebyben", file.relativePath);
    if (!contained(destination, target)) throw new Error("write escaped destination");
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, file.data);
  }
}

function archiveEntries(files) {
  const entries = [
    { name: "codebyben/", data: Buffer.alloc(0), directory: true },
    { name: "codebyben/assets/", data: Buffer.alloc(0), directory: true },
    { name: "codebyben/references/", data: Buffer.alloc(0), directory: true },
  ];
  for (const file of files) {
    entries.push({
      name: `codebyben/${file.relativePath}`,
      data: file.data,
      directory: false,
    });
  }
  entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  return entries;
}

export function inspectArchive(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 22) throw new Error("unrecognized archive");
  let offset = 0;
  const members = [];
  while (offset + 4 <= buffer.length) {
    const signature = buffer.readUInt32LE(offset);
    if (signature === 0x02014b50 || signature === 0x06054b50) break;
    if (signature !== 0x04034b50) throw new Error("unrecognized archive");
    const method = buffer.readUInt16LE(offset + 8);
    const nameLen = buffer.readUInt16LE(offset + 26);
    const extraLen = buffer.readUInt16LE(offset + 28);
    const size = buffer.readUInt32LE(offset + 18);
    const name = buffer.subarray(offset + 30, offset + 30 + nameLen).toString("utf8");
    if (method !== 0) throw new Error(`unrecognized archive member ${name}`);
    if (!name.startsWith("codebyben/")) throw new Error(`unrecognized archive member ${name}`);
    if (name.includes("..") || name.startsWith("/") || name.includes("\\")) {
      throw new Error(`unrecognized archive member ${name}`);
    }
    members.push(name);
    offset += 30 + nameLen + extraLen + size;
  }
  const allowed = new Set([
    "codebyben/",
    "codebyben/assets/",
    "codebyben/references/",
    ...DECLARED_FILES.map((name) => `codebyben/${name}`),
  ]);
  for (const name of members) {
    if (!allowed.has(name)) throw new Error(`unrecognized archive member ${name}`);
  }
  for (const name of allowed) {
    if (!members.includes(name)) throw new Error(`missing archive member ${name}`);
  }
  return members;
}

export function exportSkill({ out, skillRoot = defaultSkillRoot } = {}) {
  if (!out) throw new Error("missing --out");
  const destination = resolve(out);
  try {
    const stat = lstatSync(destination);
    if (stat.isSymbolicLink()) throw new Error("overwrite refused: destination is a symlink");
    throw new Error("overwrite refused: destination exists");
  } catch (error) {
    if (!(error instanceof Error) || !("code" in error) || error.code !== "ENOENT") throw error;
  }
  const parent = dirname(destination);
  if (!existsSync(parent) || lstatSync(parent).isSymbolicLink()) {
    throw new Error("destination parent is missing or a symlink");
  }
  const files = readDeclaredTree(skillRoot);
  mkdirSync(destination);
  writeTree(destination, files);
  const zip = zipStore(archiveEntries(files));
  inspectArchive(zip);
  writeFileSync(join(destination, "codebyben.zip"), zip);
  return { destination, files: files.map((file) => file.relativePath) };
}

function parseArgs(argv) {
  const outIndex = argv.indexOf("--out");
  if (outIndex === -1 || !argv[outIndex + 1])
    throw new Error("usage: node scripts/export-skill.mjs --out <new-directory>");
  return { out: argv[outIndex + 1] };
}

const invoked = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) {
  try {
    const result = exportSkill(parseArgs(process.argv.slice(2)));
    process.stdout.write(`${result.destination}\n`);
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
