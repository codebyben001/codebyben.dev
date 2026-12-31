import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import {
  createChildEnvironment,
  isAllowedOrigin,
  runChild,
  runTraceCanvasSample,
  runCaseQuayFixture,
  withChildEnvironment,
} from "../catalog/release-env.mjs";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const setupScript = join(repoRoot, "catalog/setup-checkouts.sh");

function withAmbientEnv(vars, callback) {
  const previous = new Map();
  for (const key of Object.keys(vars)) {
    previous.set(key, Object.hasOwn(process.env, key) ? process.env[key] : undefined);
    const value = vars[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  try {
    return callback();
  } finally {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

test("child environment drops ambient canary variables and fixes locale, TZ, HOME, TMP and PATH", () => {
  const ambientRoot = mkdtempSync(join(tmpdir(), "release-env-ambient-"));
  const ambientHome = join(ambientRoot, "home");
  const ambientTmp = join(ambientRoot, "tmp");
  mkdirSync(ambientHome);
  mkdirSync(ambientTmp);
  try {
    const basePath = process.env.PATH ?? dirname(process.execPath);
    const canaryPath = `${basePath}${delimiter}relative-canary${delimiter}/nonexistent-canary-dir`;
    withAmbientEnv(
      {
        CANARY_TOKEN: "canary_xyz",
        GITHUB_TOKEN: "ghp_canary",
        NPM_TOKEN: "npm_canary",
        NODE_OPTIONS: "--title=leak",
        TZ: "America/New_York",
        LC_ALL: "fr_FR.UTF-8",
        LANG: "fr_FR.UTF-8",
        HOME: ambientHome,
        TMPDIR: ambientTmp,
        TMP: ambientTmp,
        TEMP: ambientTmp,
        PATH: canaryPath,
      },
      () => {
        withChildEnvironment({ offline: true }, (ctx) => {
          const result = runChild(
            ctx.root,
            process.execPath,
            ["-e", "process.stdout.write(JSON.stringify(process.env))"],
            { env: ctx.env },
          );
          const child = JSON.parse(result.stdout);
          assert.equal(child.CANARY_TOKEN, undefined);
          assert.equal(child.GITHUB_TOKEN, undefined);
          assert.equal(child.NPM_TOKEN, undefined);
          assert.equal(child.NODE_OPTIONS, undefined);
          assert.equal(child.TZ, "UTC");
          assert.equal(child.LANG, "C.UTF-8");
          assert.equal(child.LC_ALL, "C.UTF-8");
          assert.equal(child.NO_COLOR, "1");
          assert.equal(child.FORCE_COLOR, "0");
          assert.equal(child.PYTHONNOUSERSITE, "1");
          assert.equal(child.PYTHONDONTWRITEBYTECODE, "1");
          assert.equal(child.COREPACK_ENABLE_DOWNLOAD_PROMPT, "0");
          assert.equal(child.npm_config_update_notifier, "false");
          assert.equal(child.npm_config_offline, "true");
          assert.equal(child.HOME, ctx.homeDir);
          assert.equal(child.TMPDIR, ctx.tmpDir);
          assert.equal(child.TMP, ctx.tmpDir);
          assert.equal(child.TEMP, ctx.tmpDir);
          assert.equal(child.HOME.startsWith(ctx.root), true);
          assert.equal(child.TMPDIR.startsWith(ctx.root), true);
          const pathEntries = child.PATH.split(delimiter);
          assert.equal(pathEntries[0], resolve(dirname(process.execPath)));
          for (const entry of pathEntries) {
            assert.equal(isAbsolute(entry), true, entry);
            assert.equal(statSync(entry).isDirectory(), true, entry);
          }
          assert.equal(child.PATH.includes("relative-canary"), false);
          assert.equal(child.PATH.includes("nonexistent-canary-dir"), false);
          assert.equal(child.PATH.includes(ambientRoot), false);
        });
      },
    );
  } finally {
    rmSync(ambientRoot, { recursive: true, force: true });
  }
});

test("offline pnpm dispatch retains trusted input PATH choice despite runtime shim shadowing", () => {
  const root = mkdtempSync(join(tmpdir(), "release-pnpm-dispatch-"));
  const selected = join(root, "selected");
  const shadow = join(root, "shadow");
  const nonExecutable = join(root, "non-executable");
  for (const dir of [selected, shadow, nonExecutable]) mkdirSync(dir);
  writeFileSync(join(selected, "pnpm"), "#!/bin/sh\nprintf selected", { mode: 0o700 });
  writeFileSync(join(shadow, "pnpm"), "#!/bin/sh\nprintf shadow", { mode: 0o700 });
  writeFileSync(join(nonExecutable, "pnpm"), "#!/bin/sh\nprintf forbidden", { mode: 0o600 });
  try {
    withAmbientEnv(
      {
        PATH: ["relative", join(root, "missing"), nonExecutable, selected, shadow].join(delimiter),
      },
      () => {
        withChildEnvironment({ offline: true }, (ctx) => {
          // Model the Node runtime directory containing a pnpm shim. It is first
          // in the child PATH, but dispatch must preserve the trusted input choice.
          const env = { ...ctx.env, PATH: [shadow, ctx.env.PATH].join(delimiter) };
          assert.equal(runChild(ctx.root, "pnpm", ["--version"], { env }).stdout, "selected");
        });
      },
    );
    withAmbientEnv(
      { PATH: ["relative", join(root, "missing"), nonExecutable].join(delimiter) },
      () => {
        withChildEnvironment({ offline: true }, (ctx) => {
          const env = { ...ctx.env, PATH: [shadow, ctx.env.PATH].join(delimiter) };
          assert.throws(
            () => runChild(ctx.root, "pnpm", ["--version"], { env }),
            /trusted pnpm executable unavailable/,
          );
        });
      },
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("TraceCanvas sample import runs in a sanitized subprocess", () => {
  const fixtureRoot = mkdtempSync(join(tmpdir(), "release-env-tracecanvas-"));
  try {
    mkdirSync(join(fixtureRoot, "site"));
    writeFileSync(
      join(fixtureRoot, "site/sample.mjs"),
      `export const sample = {
  status: "Request changes.",
  canary: process.env.CANARY_TOKEN ?? null,
  github: process.env.GITHUB_TOKEN ?? null,
  nodeOptions: process.env.NODE_OPTIONS ?? null,
  tz: process.env.TZ,
  lcAll: process.env.LC_ALL,
  home: process.env.HOME,
  tmpdir: process.env.TMPDIR,
};
`,
    );
    withAmbientEnv(
      {
        CANARY_TOKEN: "canary_xyz",
        GITHUB_TOKEN: "ghp_canary",
        NODE_OPTIONS: "--title=leak",
        TZ: "America/New_York",
        LC_ALL: "fr_FR.UTF-8",
      },
      () => {
        withChildEnvironment({ offline: true }, (ctx) => {
          const sample = runTraceCanvasSample(fixtureRoot, ctx.env);
          assert.equal(sample.status, "Request changes.");
          assert.equal(sample.canary, null);
          assert.equal(sample.github, null);
          assert.equal(sample.nodeOptions, null);
          assert.equal(sample.tz, "UTC");
          assert.equal(sample.lcAll, "C.UTF-8");
          assert.equal(sample.home, ctx.homeDir);
          assert.equal(sample.tmpdir, ctx.tmpDir);
        });
      },
    );
    for (const file of ["catalog/release-path.mjs", "catalog/benchmark.mjs"]) {
      const source = readFileSync(join(repoRoot, file), "utf8");
      assert.equal(source.includes("await import("), false, file);
      assert.equal(source.includes("pathToFileURL"), false, file);
      assert.equal(source.includes('spawnSync("cp"'), false, file);
    }
  } finally {
    rmSync(fixtureRoot, { recursive: true, force: true });
  }
});

test("private temporary HOME and TMP are removed after success and failure", () => {
  let successRoot;
  const tz = withChildEnvironment({ offline: true }, (ctx) => {
    successRoot = ctx.root;
    assert.equal(existsSync(ctx.homeDir), true);
    assert.equal(existsSync(ctx.tmpDir), true);
    assert.equal(statSync(ctx.root).mode & 0o777, 0o700);
    assert.equal(statSync(ctx.homeDir).mode & 0o777, 0o700);
    assert.equal(statSync(ctx.tmpDir).mode & 0o777, 0o700);
    assert.equal(ctx.env.HOME, ctx.homeDir);
    assert.equal(ctx.env.TMPDIR, ctx.tmpDir);
    writeFileSync(join(ctx.homeDir, "marker.txt"), "canary");
    writeFileSync(join(ctx.tmpDir, "marker.txt"), "canary");
    return ctx.env.TZ;
  });
  assert.equal(tz, "UTC");
  assert.equal(existsSync(successRoot), false);

  let failureRoot;
  assert.throws(() => {
    withChildEnvironment({ offline: true }, (ctx) => {
      failureRoot = ctx.root;
      writeFileSync(join(ctx.tmpDir, "marker.txt"), "canary");
      throw new Error("boom");
    });
  }, /boom/);
  assert.equal(existsSync(failureRoot), false);

  const ctx = createChildEnvironment({ offline: true });
  const root = ctx.root;
  ctx.dispose();
  assert.equal(existsSync(root), false);
  ctx.dispose();
});

function runSetupWithOrigin(origin, script = setupScript) {
  const root = mkdtempSync(join(tmpdir(), "release-env-setup-"));
  const binDir = mkdtempSync(join(tmpdir(), "release-env-bin-"));
  mkdirSync(join(root, "codebyben.dev"));
  writeFileSync(
    join(binDir, "git"),
    `#!/usr/bin/env bash
case "$*" in
  *"rev-parse --is-inside-work-tree"*) printf 'true\\n'; exit 0 ;;
  *"config --get remote.origin.url"*) printf '%s\\n' "$HOSTILE_ORIGIN"; exit 0 ;;
esac
exit 1
`,
  );
  chmodSync(join(binDir, "git"), 0o755);
  const result = spawnSync("bash", [script, root], {
    cwd: root,
    env: {
      ...process.env,
      PATH: `${binDir}:${process.env.PATH}`,
      HOSTILE_ORIGIN: origin,
    },
    encoding: "utf8",
  });
  return { result, root, binDir };
}

test("hostile credential-bearing HTTP(S) origins are rejected without printing URLs", () => {
  const hostileOrigins = [
    "https://x-access-token:SECRET123@github.com/codebyben001/ctxpack.git",
    "http://user:SECRET456@github.com/codebyben001/ctxpack.git",
  ];
  for (const origin of hostileOrigins) {
    const { result, root, binDir } = runSetupWithOrigin(origin);
    try {
      assert.notEqual(result.status, 0);
      const combined = `${result.stdout}${result.stderr}`;
      assert.match(result.stderr, /Refusing/);
      assert.match(result.stderr, /URL redacted/);
      assert.equal(combined.includes("SECRET"), false);
      assert.equal(combined.includes(origin), false);
      assert.equal(combined.includes("@github.com"), false);
    } finally {
      rmSync(root, { recursive: true, force: true });
      rmSync(binDir, { recursive: true, force: true });
    }
  }

  assert.equal(
    isAllowedOrigin("https://github.com/codebyben001/ctxpack.git", "codebyben001/ctxpack"),
    true,
  );
  assert.equal(
    isAllowedOrigin("git@github.com:codebyben001/ctxpack.git", "codebyben001/ctxpack"),
    true,
  );
  assert.equal(
    isAllowedOrigin("ssh://git@github.com/codebyben001/ctxpack.git", "codebyben001/ctxpack"),
    true,
  );
  assert.equal(
    isAllowedOrigin(
      "https://x-access-token:SECRET123@github.com/codebyben001/ctxpack.git",
      "codebyben001/ctxpack",
    ),
    false,
  );
  assert.equal(
    isAllowedOrigin(
      "http://user:SECRET456@github.com/codebyben001/ctxpack.git",
      "codebyben001/ctxpack",
    ),
    false,
  );
});

test("two repeated executions are deterministic and leave no report or private temp behind", () => {
  const fixtureRoot = mkdtempSync(join(tmpdir(), "release-env-repeat-"));
  const reportPath = join(fixtureRoot, "out/report.md");
  const runner = join(fixtureRoot, "runner.mjs");
  writeFileSync(
    runner,
    `import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
mkdirSync(join(process.cwd(), "out"), { recursive: true });
const report = "stale-resume | review | fail | pass | improvement\\n";
writeFileSync(join(process.cwd(), "out/report.md"), report);
process.stdout.write(JSON.stringify({
  report,
  tz: process.env.TZ,
  lcAll: process.env.LC_ALL,
  canary: process.env.CANARY_TOKEN ?? null,
  nodeOptions: process.env.NODE_OPTIONS ?? null,
}));
`,
  );
  const roots = [];
  const runOnce = () =>
    withAmbientEnv(
      {
        CANARY_TOKEN: "canary_xyz",
        GITHUB_TOKEN: "ghp_canary",
        NODE_OPTIONS: "--title=leak",
        TZ: "America/New_York",
      },
      () =>
        withChildEnvironment({ offline: true }, (ctx) => {
          roots.push(ctx.root);
          assert.equal(existsSync(reportPath), false);
          try {
            return runChild(fixtureRoot, process.execPath, [runner], { env: ctx.env }).stdout;
          } finally {
            rmSync(reportPath, { force: true });
          }
        }),
    );

  try {
    const first = runOnce();
    assert.equal(existsSync(reportPath), false);
    const second = runOnce();
    assert.equal(existsSync(reportPath), false);
    assert.equal(second, first);
    const parsed = JSON.parse(first);
    assert.equal(parsed.canary, null);
    assert.equal(parsed.nodeOptions, null);
    assert.equal(parsed.tz, "UTC");
    assert.equal(parsed.lcAll, "C.UTF-8");
    for (const root of roots) assert.equal(existsSync(root), false);
  } finally {
    rmSync(fixtureRoot, { recursive: true, force: true });
  }
});

test("trusted shell entrypoints clear ambient variables before Node and package-manager execution", () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "release-bootstrap-negative-")));
  const home = join(root, "ambient-home");
  const bin = join(root, "bin");
  const site = join(root, "codebyben.dev");
  const catalog = join(site, "catalog");
  const marker = join(root, "ambient-preload");
  const managerLog = join(root, "manager-log.jsonl");
  const corepackMarker = join(root, "corepack-called");
  const gateLog = join(root, "gate-log.jsonl");
  const preload = join(root, "preload.cjs");
  mkdirSync(home);
  mkdirSync(bin);
  mkdirSync(catalog, { recursive: true });
  for (const name of ["release-bootstrap.sh", "prepare-release-path.sh", "run-release-path.sh"]) {
    copyFileSync(join(repoRoot, "catalog", name), join(catalog, name));
  }
  for (const sibling of [
    "hold",
    "runcard",
    "baton",
    "foundry",
    "agentscope",
    "tracecanvas",
    "casequay",
    "evalbench",
    "plugkit",
    "redline",
    "ctxpack",
  ])
    mkdirSync(join(root, sibling));

  writeFileSync(
    preload,
    'require("node:fs").writeFileSync(' + JSON.stringify(marker) + ', "ambient");',
  );
  // Fake executables only; no real package manager, toolchain install, or sibling code.
  for (const name of ["pnpm", "npm"]) {
    const script =
      "#!" +
      process.execPath +
      "\n" +
      'const fs=require("node:fs");fs.appendFileSync(' +
      JSON.stringify(managerLog) +
      ",JSON.stringify({name:" +
      JSON.stringify(name) +
      ",args:process.argv.slice(2),home:process.env.HOME,canary:process.env.CANARY_ONLY??null," +
      "nodeOptions:process.env.NODE_OPTIONS??null,pythonPath:process.env.PYTHONPATH??null," +
      'repos:process.env.CODEBYBEN_REPOS??null,corepackNetwork:process.env.COREPACK_ENABLE_NETWORK??null})+"\\n");';
    writeFileSync(join(bin, name), script, { mode: 0o700 });
  }
  writeFileSync(
    join(bin, "corepack"),
    "#!/bin/sh\nprintf invoked > " + JSON.stringify(corepackMarker) + "\n",
    { mode: 0o700 },
  );
  writeFileSync(
    join(catalog, "release-preflight.mjs"),
    'import fs from "node:fs";fs.appendFileSync(' +
      JSON.stringify(gateLog) +
      ',process.argv[2]+"\\n");',
  );
  writeFileSync(
    join(catalog, "release-path.mjs"),
    'process.stdout.write(JSON.stringify({canary:process.env.CANARY_ONLY??null,nodeOptions:process.env.NODE_OPTIONS??null,pythonPath:process.env.PYTHONPATH??null,home:process.env.HOME,repos:process.env.CODEBYBEN_REPOS,args:process.argv.slice(2)})+"\\n");',
  );
  writeFileSync(
    join(catalog, "benchmark.mjs"),
    'console.log(JSON.stringify({decision:"BLOCK",liveModelScored:false}));',
  );
  mkdirSync(join(catalog, "public"));
  writeFileSync(
    join(catalog, "public/benchmarks.json"),
    '{"decision":"BLOCK","liveModelScored":false}\n',
  );
  const env = {
    PATH: [bin, dirname(process.execPath), "/usr/bin", "/bin"].join(delimiter),
    HOME: home,
    TMPDIR: root,
    NODE_OPTIONS: "--require=" + preload,
    PYTHONPATH: join(root, "synthetic-python"),
    CANARY_ONLY: "synthetic",
    CODEBYBEN_REPOS: root,
  };
  function invoke(script, args = []) {
    const result = spawnSync("/bin/bash", [join(catalog, script), ...args], {
      cwd: root,
      env,
      encoding: "utf8",
    });
    assert.equal(result.status, 0, result.stderr + result.stdout);
    assert.equal(existsSync(marker), false, "ambient Node preload executed");
    return result;
  }
  try {
    const gateScript = join(catalog, "release-preflight.mjs");
    const stub = readFileSync(gateScript, "utf8");
    writeFileSync(gateScript, 'console.error("synthetic pin mismatch");process.exit(1);');
    for (const [script, args] of [
      ["prepare-release-path.sh", []],
      ["run-release-path.sh", ["path"]],
    ]) {
      const blocked = spawnSync("/bin/bash", [join(catalog, script), ...args], {
        cwd: root,
        env,
        encoding: "utf8",
      });
      assert.equal(blocked.status, 1);
      assert.match(blocked.stderr, /synthetic pin mismatch/);
      assert.equal(existsSync(managerLog), false, "package manager ran before gate");
      assert.equal(blocked.stdout, "", "coordinator ran before gate");
    }
    writeFileSync(gateScript, stub);
    invoke("prepare-release-path.sh");
    assert.equal(readFileSync(gateLog, "utf8"), "prepare\n");
    const rows = readFileSync(managerLog, "utf8").trim().split("\n").map(JSON.parse);
    assert.equal(rows.length, 13);
    for (const row of rows) {
      assert.equal(row.canary, null);
      assert.equal(row.nodeOptions, null);
      assert.equal(row.pythonPath, null);
      assert.equal(row.corepackNetwork, "0");
      assert.equal(row.repos, null);
      assert.notEqual(row.home, home);
      assert.equal(existsSync(row.home), false);
    }
    assert.equal(existsSync(corepackMarker), false);
    const run = JSON.parse(invoke("run-release-path.sh", ["path", "--json"]).stdout);
    assert.equal(run.canary, null);
    assert.equal(run.nodeOptions, null);
    assert.equal(run.pythonPath, null);
    assert.deepEqual(run.args, ["--json"]);
    assert.equal(run.repos, realpathSync(root));
    assert.notEqual(run.home, home);
    assert.equal(existsSync(run.home), false);
    assert.equal(
      invoke("run-release-path.sh", ["benchmark-check"]).stdout.trim(),
      "benchmark matches",
    );
    assert.equal(readFileSync(gateLog, "utf8"), "prepare\nrun\nrun\n");
    const workflow = readFileSync(join(repoRoot, ".github/workflows/release-path.yml"), "utf8");
    assert.match(
      workflow,
      /pnpm\/action-setup@v4\n\s+with:\n\s+package_json_file: ctxpack\/package\.json/,
    );
    assert.doesNotMatch(workflow, /package_json_file: codebyben\.dev\/package\.json/);
    assert.doesNotMatch(
      workflow,
      /Install the site parser|run: pnpm install|node -e|run: node codebyben.dev/,
    );
    assert.match(
      workflow,
      /\/usr\/bin\/env -u BASH_ENV \/bin\/bash codebyben.dev\/catalog\/run-release-path.sh benchmark-check/,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("served and canonical checkout helpers reject credential-bearing and insecure HTTP origins identically", () => {
  const publicScript = join(repoRoot, "catalog/public/setup-checkouts.sh");
  assert.deepEqual(readFileSync(publicScript), readFileSync(setupScript));
  for (const script of [setupScript, publicScript]) {
    for (const origin of [
      "https://synthetic-user:CANARY_ONLY@github.com/codebyben001/codebyben.dev.git",
      "http://github.com/codebyben001/codebyben.dev.git",
    ]) {
      const { result, root, binDir } = runSetupWithOrigin(origin, script);
      try {
        assert.notEqual(result.status, 0);
        assert.match(result.stderr, /Refusing/);
        assert.match(result.stderr, /URL redacted/);
        assert.equal((result.stdout + result.stderr).includes("CANARY_ONLY"), false);
        assert.equal(isAllowedOrigin(origin, "codebyben001/codebyben.dev"), false);
      } finally {
        rmSync(root, { recursive: true, force: true });
        rmSync(binDir, { recursive: true, force: true });
      }
    }
  }
});

test("actual CaseQuay helper stages only reviewed fixture inputs and never overwrites sibling outputs", () => {
  const root = mkdtempSync(join(tmpdir(), "release-casequay-negative-"));
  const fixtures = join(root, "fixtures");
  const out = join(root, "out");
  const entry = join(root, "casequay.mjs");
  const names = ["private.json", "requests.json", "report.json", "report.md"];
  mkdirSync(fixtures, { mode: 0o700 });
  mkdirSync(out, { mode: 0o700 });
  for (const name of names) writeFileSync(join(out, name), "preexisting " + name, { mode: 0o600 });
  const fixturesNames = [
    "migration-history.json",
    "migration-suite.json",
    "migration-base.json",
    "migration-candidate.json",
  ];
  for (const name of fixturesNames)
    writeFileSync(join(fixtures, name), JSON.stringify({ fixture: name }));
  const common =
    'import fs from "node:fs"; import assert from "node:assert/strict";\n' +
    'assert.deepEqual(process.argv.slice(2), ["fixture","migration"]);\n' +
    'assert.deepEqual(fs.readdirSync("fixtures").sort(), ' +
    JSON.stringify([...fixturesNames].sort()) +
    ");\n";
  const create =
    'fs.mkdirSync("out",{mode:0o700}); for(const name of ' +
    JSON.stringify(names) +
    ') fs.writeFileSync("out/"+name,"new synthetic "+name,{mode:0o600});\n';
  const assertSentinels = () => {
    for (const name of names)
      assert.equal(readFileSync(join(out, name), "utf8"), "preexisting " + name);
  };
  try {
    writeFileSync(entry, common + create + 'console.log("fixture");\n');
    withChildEnvironment({ offline: true }, (context) => {
      const first = runCaseQuayFixture(root, context);
      const second = runCaseQuayFixture(root, context);
      assert.equal(first.report, "new synthetic report.md");
      assert.equal(second.report, first.report);
      assert.equal(first.output, second.output);
      assertSentinels();
    });
    writeFileSync(entry, common + create + "process.exit(1);\n");
    withChildEnvironment({ offline: true }, (context) => {
      assert.throws(() => runCaseQuayFixture(root, context), /exited 1/);
      assertSentinels();
    });
    // Exact previously dangerous situation: the child substitutes a symlink
    // to the original sibling output directory, then fails or exits successfully.
    for (const exit of [0, 1]) {
      writeFileSync(
        entry,
        common +
          "fs.symlinkSync(" +
          JSON.stringify(out) +
          ', "out", "dir");process.exit(' +
          exit +
          ");\n",
      );
      withChildEnvironment({ offline: true }, (context) => {
        assert.throws(
          () => runCaseQuayFixture(root, context),
          exit ? /exited 1/ : /physical directory/,
        );
        assertSentinels();
      });
    }
    // A replacement of the entire private cwd must fail identity-bound cleanup;
    // the outer owned temporary root may remove its own symlink, never its target.
    writeFileSync(
      entry,
      common +
        'const cwd=process.cwd();fs.renameSync(cwd,cwd+"-moved");' +
        "fs.symlinkSync(" +
        JSON.stringify(root) +
        ', cwd, "dir");process.exit(1);\n',
    );
    withChildEnvironment({ offline: true }, (context) => {
      assert.throws(() => runCaseQuayFixture(root, context), /physical directory/);
      assertSentinels();
    });
    const input = join(fixtures, fixturesNames[0]);
    const unrelated = join(root, "unrelated");
    writeFileSync(unrelated, "private canary");
    rmSync(input);
    symlinkSync(unrelated, input);
    withChildEnvironment({ offline: true }, (context) => {
      assert.throws(() => runCaseQuayFixture(root, context), /bounded regular release input/);
      assert.equal(readFileSync(unrelated, "utf8"), "private canary");
      assertSentinels();
    });
    for (const name of ["release-path.mjs", "benchmark.mjs"]) {
      const source = readFileSync(join(repoRoot, "catalog", name), "utf8");
      assert.match(source, /runCaseQuayFixture\(repo\("casequay"\), childEnv\)/);
      assert.doesNotMatch(source, /out\/report\.md|rmSync\(casequayReportPath/);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
