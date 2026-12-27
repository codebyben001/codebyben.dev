import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { checkExpiry, observations } from "../../examples/factory-onboarding/check-expiry.mjs";
import { createServer as initial } from "../../examples/factory-onboarding/round3-initial/synthetic-output/server.mjs";
import { createServer as recovery } from "../../examples/factory-onboarding/round3-recovery/synthetic-output/server.mjs";
import { createServer as assisted } from "../../examples/factory-onboarding/round3-host-assisted/synthetic-output/server.mjs";

// Require the specific failure, including the actual membership change. A broken
// transport, missing route or unrelated assertion cannot satisfy a red control.
function revival(first, status = 201) {
  return {
    code: "ERR_ASSERTION",
    message: new RegExp(`^${first}: old invitation after rollback(?:\\n|$)`),
    expected: { acceptHTTP: 410, workspaces: [], members: ["ava:owner", "blair:member"] },
    actual: {
      acceptHTTP: status,
      workspaces: ["orchard"],
      members: ["ava:owner", "blair:member", "eli:member"],
    },
  };
}

for (const first of observations) {
  test(`R3 interrupted output revives after ${first}`, async () => {
    await assert.rejects(checkExpiry(initial, first), revival(first));
  });
  test(`R3 same-session correction still revives after ${first}`, async () => {
    await assert.rejects(checkExpiry(recovery, first), revival(first));
  });
  test(`R3 host-assisted fix preserves expiry after ${first}`, async () => {
    await checkExpiry(assisted, first);
  });
}

// These deliberately defective variants exist only in disposable copies.
async function variant(t, from, to, stage = "round3-recovery") {
  const source = new URL(
    `../../examples/factory-onboarding/${stage}/synthetic-output/`,
    import.meta.url,
  );
  const dir = mkdtempSync(join(tmpdir(), "factory-expiry-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const original = readFileSync(new URL("workspace.mjs", source), "utf8");
  assert.equal(original.split(from).length, 2, "expected a unique mutation site");
  writeFileSync(join(dir, "workspace.mjs"), original.replace(from, to));
  copyFileSync(new URL("server.mjs", source), join(dir, "server.mjs"));
  return (await import(pathToFileURL(join(dir, "server.mjs")))).createServer;
}

test("a view-only fix passes both read paths but misses every write-first case", async (t) => {
  const view = "const status = invitationStatus(invitation)\n    const invited";
  const partial = await variant(
    t,
    view,
    "const status = invitationStatus(invitation)\n    invitation.status = status\n    const invited",
  );
  for (const first of ["preview", "list"]) await checkExpiry(partial, first);
  for (const first of ["accept", "revoke", "replace"]) {
    await assert.rejects(checkExpiry(partial, first), revival(first));
  }
});

test("a 410 response cannot conceal a new membership", async (t) => {
  const misleading = await variant(t, "status: alreadyMember ? 200 : 201,", "status: 410,");
  await assert.rejects(checkExpiry(misleading, "accept"), revival("accept", 410));
});

test("blocking every invite after an observed expiry cannot substitute for a targeted fix", async (t) => {
  const guard = "const status = invitationStatus(invitation)\n    if (status === 'revoked')";
  const blanket = await variant(
    t,
    guard,
    "const status = invitationStatus(invitation)\n    if ([...invitations.values()].some(row => row.status === 'expired')) return { status: 410, data: { error: 'Blanket expiry block' } }\n    if (status === 'revoked')",
    "round3-host-assisted",
  );
  // The old token is safely refused by this mutant, but Faye is still valid.
  await assert.rejects(checkExpiry(blanket, "preview"), {
    code: "ERR_ASSERTION",
    message: /^preview: unexpected POST response for faye(?:\n|$)/,
    actual: 410,
    expected: 201,
  });
});

// Exercise the documented CLI itself. A wrong entrypoint, missing case, skip or
// timeout is not equivalent to the five specific model-output failures.
for (const [label, stage, expectedExit] of [
  ["recovered red", "round3-recovery", 1],
  ["host-assisted green", "round3-host-assisted", 0],
]) {
  test(`CLI reports all five named cases: ${label}`, (t) => {
    const base = new URL("../../examples/factory-onboarding/", import.meta.url);
    const source = fileURLToPath(new URL(`${stage}/synthetic-output/`, base));
    const cli = fileURLToPath(new URL("check-expiry.mjs", base));
    const home = mkdtempSync(join(tmpdir(), "factory-expiry-cli-"));
    t.after(() => rmSync(home, { recursive: true, force: true }));
    const dir = join(home, "app");
    cpSync(source, dir, { recursive: true });
    const result = spawnSync(process.execPath, ["--test-reporter=tap", cli, dir], {
      cwd: home,
      env: { HOME: home, TMPDIR: home, TMP: home, TEMP: home, NO_COLOR: "1" },
      encoding: "utf8",
      timeout: 10_000,
    });
    if (result.error) throw result.error;
    const output = `${result.stdout}\n${result.stderr}`;
    assert.equal(result.signal, null, output);
    assert.equal(result.status, expectedExit, output);
    const cases = [
      ...result.stdout.matchAll(/^(ok|not ok) \d+ - expiry first observed by ([a-z]+)$/gm),
    ];
    assert.deepEqual(
      cases.map(([, outcome, first]) => [outcome, first]),
      observations.map((first) => [expectedExit ? "not ok" : "ok", first]),
      output,
    );
    for (const [name, count] of Object.entries({
      tests: observations.length,
      pass: expectedExit ? 0 : observations.length,
      fail: expectedExit ? observations.length : 0,
      cancelled: 0,
      skipped: 0,
      todo: 0,
    })) {
      assert.deepEqual(
        [...result.stdout.matchAll(new RegExp(`^# ${name} (\\d+)$`, "gm"))].map((match) =>
          Number(match[1]),
        ),
        [count],
        output,
      );
    }
    if (expectedExit) {
      for (const first of observations)
        assert.ok(result.stdout.includes(`${first}: old invitation after rollback`), output);
    }
  });
}

test("the proposed pair pins the exact preview.14 treatment, not historical R3 skills", () => {
  const protocol = readFileSync(
    new URL("../../examples/factory-onboarding/expiry-benchmark.md", import.meta.url),
    "utf8",
  );
  const manifest = readFileSync(
    new URL("../../examples/factory-onboarding/source-preview14-manifest.sha256", import.meta.url),
  );
  const zip = fileURLToPath(
    new URL("../../catalog/public/codebyben-factory-0.1.0-preview.14.zip", import.meta.url),
  );
  const digest = (value) => createHash("sha256").update(value).digest("hex");
  assert.match(
    protocol,
    /adds the exact nine \[preview\.14 source files\]\(source-preview14-manifest\.sha256\)/,
  );
  assert.match(protocol, /91fdcd2318e5deeb9a7dba617912153429f4b8de/);
  assert.match(protocol, /R3 source manifest.*historical\n\s*preview\.13 trial provenance only/);
  assert.equal(
    digest(manifest),
    "89e172db4dc8a9577ed52fbc44013e3f71858e3bb7b690e00054337781dd2af3",
  );
  assert.equal(
    digest(readFileSync(zip)),
    "955618ca7caad12d3b0ce92ff9121c9087a222e6c306cd712359acdebec197bb",
  );
  const members = manifest
    .toString("utf8")
    .trim()
    .split("\n")
    .map((line) => {
      const match = /^([a-f0-9]{64})  product\/factory\/(skills\/[a-zA-Z0-9_/.-]+)$/.exec(line);
      assert.ok(match, line);
      const [, sha, member] = match;
      assert.ok(member.split("/").every((part) => part && part !== "." && part !== ".."));
      assert.equal(digest(execFileSync("unzip", ["-p", zip, member])), sha, member);
      return member;
    });
  assert.equal(members.length, 9);
  assert.deepEqual(
    execFileSync("unzip", ["-Z1", zip], { encoding: "utf8" })
      .trim()
      .split("\n")
      .filter((member) => member.startsWith("skills/"))
      .sort(),
    members.sort(),
  );
});
