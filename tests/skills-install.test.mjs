import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { STACK_SKILLS, skillFrontMatter } from "../catalog/stack.mjs";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const previousFifteen = STACK_SKILLS.filter(
  (name) => name !== "factory" && name !== "docket" && name !== "hitch",
);

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    encoding: "utf8",
    ...options,
  });
  if (result.status !== 0) {
    throw new Error(
      `${command} ${args.join(" ")} exited ${result.status}\n${result.stdout}\n${result.stderr}`,
    );
  }
  return result;
}

function skillNames(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(dir, entry.name, "SKILL.md")))
    .map((entry) => entry.name)
    .sort();
}

function readSkill(dir, name) {
  return readFileSync(join(dir, name, "SKILL.md"), "utf8");
}

function isolatedEnv(home) {
  return {
    ...process.env,
    HOME: home,
    XDG_CONFIG_HOME: join(home, ".config"),
    XDG_CACHE_HOME: join(home, ".cache"),
    npm_config_cache: join(home, ".npm"),
    NO_COLOR: "1",
    FORCE_COLOR: "0",
  };
}

describe("skills install", () => {
  test("candidate install copies the exact 18 skills", () => {
    const home = mkdtempSync(join(tmpdir(), "skills-home-"));
    const project = mkdtempSync(join(tmpdir(), "skills-project-"));
    try {
      const env = isolatedEnv(home);
      const version = run("npx", ["skills@latest", "--version"], { env, cwd: project });
      assert.match(version.stdout + version.stderr, /\d+\.\d+/);

      const listed = run("npx", ["skills@latest", "add", repoRoot, "--list"], {
        env,
        cwd: project,
      });
      const listedText = `${listed.stdout}\n${listed.stderr}`.replace(
        /\u001B\[[0-9;?]*[A-Za-z]/g,
        "",
      );
      assert.match(listedText, /Found 18 skills/);
      for (const name of STACK_SKILLS) {
        assert.equal(listedText.includes(name), true, `listed skills missing ${name}`);
      }

      run(
        "npx",
        ["skills@latest", "add", repoRoot, "--agent", "codex", "--skill", "*", "--copy", "-y"],
        { env, cwd: project },
      );

      const installed = join(project, ".agents", "skills");
      assert.deepEqual(skillNames(installed), [...STACK_SKILLS].sort());
      assert.deepEqual(skillNames(join(repoRoot, "skills")), [...STACK_SKILLS].sort());
      assert.deepEqual(
        skillNames(join(repoRoot, "catalog", "public", "skills")),
        [...STACK_SKILLS].sort(),
      );

      const descriptions = new Set();
      for (const name of STACK_SKILLS) {
        const root = readSkill(join(repoRoot, "skills"), name);
        const published = readSkill(join(repoRoot, "catalog", "public", "skills"), name);
        const copy = readSkill(installed, name);
        assert.equal(root, published);
        assert.equal(copy, root);
        const front = skillFrontMatter(root);
        assert.equal(front.name, name);
        assert.equal(descriptions.has(front.name), false);
        descriptions.add(front.name);
      }

      const plugin = JSON.parse(
        readFileSync(join(repoRoot, "catalog", "public", "skills", "plugin.json"), "utf8"),
      );
      assert.deepEqual(
        plugin.skills.map((item) => item.name),
        STACK_SKILLS,
      );
      const claude = JSON.parse(
        readFileSync(join(repoRoot, ".claude-plugin", "plugin.json"), "utf8"),
      );
      assert.deepEqual(
        claude.skills,
        STACK_SKILLS.map((name) => `./skills/${name}`),
      );
      for (const file of [
        "plugin.json",
        ".codex-plugin/plugin.json",
        ".claude-plugin/marketplace.json",
        ".agents/plugins/marketplace.json",
      ]) {
        const parsed = JSON.parse(readFileSync(join(repoRoot, file), "utf8"));
        assert.equal(typeof parsed, "object");
      }
      assert.equal(
        JSON.parse(readFileSync(join(repoRoot, "plugin.json"), "utf8")).skills,
        "./skills/",
      );
      assert.equal(
        JSON.parse(readFileSync(join(repoRoot, ".codex-plugin", "plugin.json"), "utf8")).skills,
        "./skills/",
      );
    } finally {
      rmSync(home, { recursive: true, force: true });
      rmSync(project, { recursive: true, force: true });
    }
  });

  test("upgrade from 15 replaces Factory overrides and leaves unrelated skills", () => {
    const home = mkdtempSync(join(tmpdir(), "skills-upgrade-home-"));
    const project = mkdtempSync(join(tmpdir(), "skills-upgrade-project-"));
    try {
      const env = isolatedEnv(home);
      const installed = join(project, ".agents", "skills");
      mkdirSync(installed, { recursive: true });
      for (const name of previousFifteen) {
        cpSync(join(repoRoot, "skills", name), join(installed, name), { recursive: true });
      }
      writeFileSync(
        join(installed, "start", "SKILL.md"),
        "---\nname: start\ndescription: Factory override.\n---\n\n# Factory start\n",
      );
      writeFileSync(
        join(installed, "setup", "SKILL.md"),
        "---\nname: setup\ndescription: Factory override.\n---\n\n# Factory setup\n",
      );
      mkdirSync(join(installed, "unrelated-local"), { recursive: true });
      writeFileSync(
        join(installed, "unrelated-local", "SKILL.md"),
        "---\nname: unrelated-local\ndescription: Keep this local skill.\n---\n\n# Local\n",
      );
      const before = readSkill(installed, "runcard");

      run(
        "npx",
        ["skills@latest", "add", repoRoot, "--agent", "codex", "--skill", "*", "--copy", "-y"],
        { env, cwd: project },
      );

      for (const name of STACK_SKILLS) {
        assert.equal(readSkill(installed, name), readSkill(join(repoRoot, "skills"), name));
      }
      assert.equal(readSkill(installed, "runcard"), before);
      assert.equal(
        readSkill(installed, "unrelated-local"),
        "---\nname: unrelated-local\ndescription: Keep this local skill.\n---\n\n# Local\n",
      );
      assert.equal(skillNames(installed).includes("factory"), true);
      assert.equal(skillNames(installed).includes("docket"), true);
      assert.equal(skillNames(installed).includes("hitch"), true);
    } finally {
      rmSync(home, { recursive: true, force: true });
      rmSync(project, { recursive: true, force: true });
    }
  });

  test("rejects duplicate names and stale extras in the rendered stack", () => {
    const names = skillNames(join(repoRoot, "skills"));
    assert.equal(new Set(names).size, names.length);
    assert.deepEqual(names, [...STACK_SKILLS].sort());
    const extras = names.filter((name) => !STACK_SKILLS.includes(name));
    assert.deepEqual(extras, []);
  });
});
