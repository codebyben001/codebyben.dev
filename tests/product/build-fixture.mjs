import {
  constants,
  copyFileSync,
  cpSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { PRODUCT_SKILL, V1_SKILLS } from "../../catalog/stack.mjs";
import { SKILL_FILES } from "../../scripts/export-skill.mjs";

const source = join(dirname(fileURLToPath(import.meta.url)), "../..");

export function scratch(t, label) {
  const dir = mkdtempSync(join(realpathSync(tmpdir()), `codebyben-${label}-`));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

// A copied symlink could redirect a later fixture mutation back into the source.
export function copyFixture(source, destination) {
  cpSync(source, destination, {
    recursive: true,
    force: false,
    errorOnExist: true,
    filter(path) {
      if (lstatSync(path).isSymbolicLink()) throw new Error("symlink in fixture");
      return true;
    },
  });
}

// Both scripts resolve their roots from import.meta.url. Copy only their inputs,
// never a developer's existing output trees, legacy folders or root manifests.
export async function buildCheckout(t, extraFiles = []) {
  const root = join(scratch(t, "build"), "repo");
  for (const name of [
    "scripts/build-plugin.mjs",
    "scripts/export-skill.mjs",
    "catalog/stack.mjs",
    "catalog/inventory.mjs",
    "catalog/historical-site-inventory.json",
    "catalog/public/plugin.html",
    "catalog/public/skills/index.html",
    "catalog/public/skills/plugin.json",
    ...V1_SKILLS.map((skill) => `catalog/public/skills/${skill}/SKILL.md`),
    ...SKILL_FILES.map((file) => `product/${PRODUCT_SKILL}/${file}`),
    "LICENSE",
    "package.json",
    "prettier.config.js",
    ".prettierignore",
    ...extraFiles,
  ]) {
    const target = join(root, name);
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(join(source, name), target, constants.COPYFILE_EXCL);
  }
  symlinkSync(join(source, "node_modules"), join(root, "node_modules"), "dir");
  const builder = await import(pathToFileURL(join(root, "scripts/build-plugin.mjs")));
  return { root, ...builder };
}
