import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { PRODUCT_SKILL, V1_SKILLS, skillFrontMatter } from "../catalog/stack.mjs";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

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
  test("candidate install copies the reviewed CodeByBen skill", () => {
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
      assert.equal(listedText.includes(PRODUCT_SKILL), true);
      for (const name of V1_SKILLS) {
        assert.equal(listedText.includes(` ${name} `) || listedText.includes(`\n${name}\n`), false);
      }

      run(
        "npx",
        ["skills@latest", "add", repoRoot, "--agent", "codex", "--skill", "*", "--copy", "-y"],
        { env, cwd: project },
      );

      const installed = join(project, ".agents", "skills");
      assert.deepEqual(skillNames(installed), [PRODUCT_SKILL]);
      assert.deepEqual(skillNames(join(repoRoot, "skills")), [PRODUCT_SKILL]);
      const root = readFileSync(join(repoRoot, "skills", PRODUCT_SKILL, "SKILL.md"), "utf8");
      const copy = readFileSync(join(installed, PRODUCT_SKILL, "SKILL.md"), "utf8");
      const product = readFileSync(join(repoRoot, "product", PRODUCT_SKILL, "SKILL.md"), "utf8");
      assert.equal(root, product);
      assert.equal(copy, root);
      const front = skillFrontMatter(root);
      assert.equal(front.name, PRODUCT_SKILL);
      assert.equal(root.includes("codebyben001/codebyben.dev"), false);

      for (const name of V1_SKILLS) {
        assert.equal(existsSync(join(repoRoot, "skills", name)), false);
        assert.equal(
          existsSync(join(repoRoot, "catalog", "public", "skills", name, "SKILL.md")),
          true,
        );
      }
      const plugin = JSON.parse(
        readFileSync(join(repoRoot, "catalog", "public", "skills", "plugin.json"), "utf8"),
      );
      assert.equal(plugin.name, "codebyben-skills");
      assert.deepEqual(
        plugin.skills.map((item) => item.name),
        [PRODUCT_SKILL],
      );
      for (const file of [
        "plugins/codebyben-skills/plugin.json",
        "plugins/codebyben-skills/.codex-plugin/plugin.json",
        "plugins/codebyben-skills/.claude-plugin/plugin.json",
        ".claude-plugin/marketplace.json",
        ".agents/plugins/marketplace.json",
      ]) {
        const parsed = JSON.parse(readFileSync(join(repoRoot, file), "utf8"));
        assert.equal(typeof parsed, "object");
      }
      assert.equal(
        JSON.parse(
          readFileSync(join(repoRoot, "plugins", "codebyben-skills", "plugin.json"), "utf8"),
        ).skills,
        undefined,
      );
      assert.equal(
        JSON.parse(
          readFileSync(
            join(repoRoot, "plugins", "codebyben-skills", ".codex-plugin", "plugin.json"),
            "utf8",
          ),
        ).skills,
        "./skills/",
      );
    } finally {
      rmSync(home, { recursive: true, force: true });
      rmSync(project, { recursive: true, force: true });
    }
  });

  test("public aliases stay reachable beside the current skill", () => {
    assert.equal(existsSync(join(repoRoot, "catalog", "public", "plugin.html")), true);
    assert.equal(existsSync(join(repoRoot, "catalog", "public", "skills", "index.html")), true);
    assert.equal(existsSync(join(repoRoot, "catalog", "public", "skills", "plugin.json")), true);
    assert.equal(
      existsSync(join(repoRoot, "catalog", "public", "skills", PRODUCT_SKILL, "SKILL.md")),
      true,
    );
    for (const name of V1_SKILLS) {
      assert.equal(
        existsSync(join(repoRoot, "catalog", "public", "skills", name, "SKILL.md")),
        true,
      );
    }
  });

  test("rejects duplicate names and stale extras in the rendered stack", () => {
    const names = skillNames(join(repoRoot, "skills"));
    assert.equal(new Set(names).size, names.length);
    assert.deepEqual(names, [PRODUCT_SKILL]);
  });

  test("install success is not product success", () => {
    const plugin = JSON.parse(
      readFileSync(join(repoRoot, "catalog", "public", "skills", "plugin.json"), "utf8"),
    );
    assert.equal(plugin.skills.length, 1);
    assert.equal(plugin.skills.length === 18, false);
    assert.equal(plugin.skills[0].name, PRODUCT_SKILL);
    const home = readFileSync(join(repoRoot, "catalog", "public", "index.html"), "utf8");
    assert.equal(home.includes("npx skills@latest add"), false);
    const sample = readFileSync(join(repoRoot, "catalog", "public", "path.html"), "utf8");
    assert.equal(sample.includes("Decision: block"), true);
    const acceptance = readFileSync(join(repoRoot, "product", "ACCEPTANCE.md"), "utf8");
    assert.equal(
      acceptance.includes("Do not infer completion from mocks, static checks or plugin listing."),
      true,
    );
    assert.equal(
      readFileSync(join(repoRoot, "skills", PRODUCT_SKILL, "SKILL.md"), "utf8").includes(
        "Do not install a CLI",
      ),
      true,
    );
  });

  test("historical helper install stays separate from product success", () => {
    assert.equal(existsSync(join(repoRoot, "catalog", "public", "install.sh")), true);
    assert.equal(existsSync(join(repoRoot, "tests", "install-helper.test.mjs")), true);
    assert.equal(existsSync(join(repoRoot, "tests", "checkout.test.mjs")), true);
    const helper = readFileSync(join(repoRoot, "tests", "install-helper.test.mjs"), "utf8");
    assert.equal(helper.includes("install.sh"), true);
  });
});
