import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  mkdtempSync,
  mkdirSync,
  realpathSync,
  writeFileSync,
  readFileSync,
  rmSync,
  symlinkSync,
  renameSync,
  existsSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { releasePins, verifyReleaseCheckouts } from "../catalog/release-preflight.mjs";

function fixture(fn) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "release-pin-test-")));
  const checkout = join(root, "foundry");
  const home = join(root, "home");
  mkdirSync(checkout);
  mkdirSync(home);
  const env = {
    PATH: process.env.PATH,
    HOME: home,
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_TERMINAL_PROMPT: "0",
  };
  function git(...args) {
    const r = spawnSync("git", ["-C", checkout, ...args], { env, encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  }
  try {
    git("init");
    writeFileSync(join(checkout, "sample.txt"), "fixture\n");
    writeFileSync(join(checkout, ".gitignore"), "node_modules/\n.foundry/\n.env\n");
    git("add", ".");
    git(
      "-c",
      "user.name=Fixture",
      "-c",
      "user.email=fixture@example.invalid",
      "commit",
      "-m",
      "fixture",
    );
    git("remote", "add", "origin", "https://github.com/codebyben001/foundry.git");
    const pin = {
      commit: git("rev-parse", "HEAD"),
      tree: git("rev-parse", "HEAD^{tree}"),
      origin: "https://github.com/codebyben001/foundry.git",
    };
    function verify(phase = "prepare", override = {}) {
      return verifyReleaseCheckouts(root, {
        phase,
        pins: { foundry: pin },
        env: { ...env, ...override },
      });
    }
    return fn({ root, checkout, git, verify, pin, env });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}
test("exact clean ordinary pinned checkout; workflow refs and canonical origin map match all eleven pins", () => {
  fixture(({ verify }) => verify());
  const workflow = readFileSync(
    new URL("../.github/workflows/release-path.yml", import.meta.url),
    "utf8",
  );
  assert.equal(Object.keys(releasePins).length, 11);
  for (const [name, pin] of Object.entries(releasePins)) {
    assert.ok(
      workflow.includes(
        "repository: codebyben001/" +
          name +
          "\n          ref: " +
          pin.commit +
          "\n          path: " +
          name +
          "\n          persist-credentials: false",
      ),
    );
    assert.match(pin.tree, /^[a-f0-9]{40}$/);
    assert.equal(pin.origin, "https://github.com/codebyben001/" + name + ".git");
  }
});
test("wrong head or tree fails closed", () => {
  fixture(({ pin, verify }) => {
    pin.commit = "0".repeat(40);
    assert.throws(() => verify(), /commit or tree/);
  });
  fixture(({ pin, verify }) => {
    pin.tree = "0".repeat(40);
    assert.throws(() => verify(), /commit or tree/);
  });
});
test("dirty staged, unstaged, untracked, assume-unchanged and skip-worktree states refused", () => {
  fixture(({ checkout, git, verify }) => {
    writeFileSync(join(checkout, "sample.txt"), "change");
    assert.throws(() => verify(), /modified/);
    git("add", "sample.txt");
    assert.throws(() => verify(), /modified/);
  });
  fixture(({ checkout, verify }) => {
    writeFileSync(join(checkout, "untracked"), "new");
    assert.throws(() => verify(), /untracked/);
  });
  for (const flag of ["--assume-unchanged", "--skip-worktree"])
    fixture(({ git, verify }) => {
      git("update-index", flag, "sample.txt");
      assert.throws(() => verify(), /index flag/);
    });
});
test("foreign, userinfo, insecure and duplicate origins fail without echoing URL", () => {
  for (const value of [
    "https://github.com/elsewhere/foundry.git",
    "https://canary-secret@github.com/codebyben001/foundry.git",
    "http://github.com/codebyben001/foundry.git",
  ])
    fixture(({ git, verify }) => {
      git("remote", "set-url", "origin", value);
      assert.throws(
        () => verify(),
        (e) => /origin/.test(e.message) && !e.message.includes("canary-secret"),
      );
    });
  fixture(({ git, verify }) => {
    git("config", "--add", "remote.origin.url", "https://github.com/codebyben001/foundry");
    assert.throws(() => verify(), /duplicate/);
  });
  fixture(({ git, verify }) => {
    git("remote", "set-url", "origin", "https://github.com/codebyben001/foundry");
    verify();
  });
});
test("dangerous Git config keys refused prior to status and ambient Git environment ignored", () => {
  for (const key of [
    "include.path",
    "includeIf.gitdir:/tmp.path",
    "core.fsmonitor",
    "core.hooksPath",
    "core.worktree",
    "filter.fixture.smudge",
    "extensions.worktreeConfig",
    "http.https://github.com/.extraheader",
  ])
    fixture(({ checkout, git, verify }) => {
      // Local file written without parsing possible external include.
      const path = join(checkout, ".git/config");
      const value = join(checkout, "DO-NOT-READ");
      git("config", "--file", path, key, value);
      assert.throws(() => verify(), /unapproved local Git config key/);
      assert.ok(!existsSync(value));
    });
  fixture(({ root, verify }) => {
    const injected = join(root, "injected");
    writeFileSync(injected, "[core]\n\tfsmonitor = /nonexistent\n");
    verify("prepare", {
      GIT_DIR: injected,
      GIT_WORK_TREE: "/",
      GIT_CONFIG_GLOBAL: injected,
      GIT_CONFIG_COUNT: "1",
      GIT_CONFIG_KEY_0: "core.fsmonitor",
      GIT_CONFIG_VALUE_0: "/nonexistent",
      GIT_INDEX_FILE: injected,
    });
  });
});
test("symlinked checkout, gitdir and tracked path refused; local alternates/excludes refused", () => {
  fixture(({ root, checkout, verify }) => {
    renameSync(checkout, join(root, "other"));
    symlinkSync(join(root, "other"), checkout);
    assert.throws(() => verify(), /physical directory/);
  });
  fixture(({ root, checkout, verify }) => {
    renameSync(join(checkout, ".git"), join(root, "git-metadata"));
    symlinkSync(join(root, "git-metadata"), join(checkout, ".git"));
    assert.throws(() => verify(), /physical directory/);
  });
  fixture(({ root, checkout, verify }) => {
    writeFileSync(join(root, "other"), "fixture\n");
    rmSync(join(checkout, "sample.txt"));
    symlinkSync(join(root, "other"), join(checkout, "sample.txt"));
    assert.throws(() => verify(), /unsafe metadata or tracked file/);
  });
  fixture(({ checkout, verify }) => {
    writeFileSync(join(checkout, ".git/objects/info/alternates"), "/not-approved\n");
    assert.throws(() => verify(), /unsupported local Git metadata/);
  });
  fixture(({ checkout, verify }) => {
    writeFileSync(join(checkout, ".git/info/exclude"), "sample\n");
    assert.throws(() => verify(), /local ignore rules/);
  });
});
test("prepare rejects any ignored data; run permits only exact generated output and refuses private ignored config", () => {
  fixture(({ checkout, verify }) => {
    mkdirSync(join(checkout, "node_modules"));
    writeFileSync(join(checkout, "node_modules/package"), "synthetic");
    assert.throws(() => verify("prepare"), /unexpected ignored/);
    verify("run");
    mkdirSync(join(checkout, ".foundry/runs"), { recursive: true });
    writeFileSync(join(checkout, ".foundry/runs/synthetic.json"), "{}");
    verify("run");
    symlinkSync(join(checkout, "sample.txt"), join(checkout, ".foundry/runs/redirect"));
    assert.throws(() => verify("run"), /generated output symlink/);
    rmSync(join(checkout, ".foundry/runs/redirect"));
    writeFileSync(join(checkout, ".foundry/config.json"), "sensitive-canary");
    assert.throws(() => verify("run"), /unexpected ignored/);
    rmSync(join(checkout, ".foundry/config.json"));
    writeFileSync(join(checkout, ".env"), "sensitive-canary");
    assert.throws(
      () => verify("run"),
      (e) => /unexpected ignored/.test(e.message) && !e.message.includes("sensitive-canary"),
    );
  });
  fixture(({ root, checkout, verify }) => {
    mkdirSync(join(root, "foreign"));
    symlinkSync(join(root, "foreign"), join(checkout, "node_modules"));
    assert.throws(() => verify("run"), /modified|redirected/);
  });
});
