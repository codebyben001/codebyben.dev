import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import {
  copyFileSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const example = join(root, "examples/factory-onboarding");
const round1 = join(example, "round1");
const evidence = JSON.parse(readFileSync(join(round1, "result.json"), "utf8"));
const digest = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");

// The report records an interrupted real trial. The local replay below reruns
// only the preserved model-authored tests and the separately disclosed caveat;
// it does not rerun inference, reproduce timings or silently change the grade.
function assertManifest(dir, expectedHash) {
  const manifest = join(dir, "SHA256SUMS.txt");
  assert.equal(digest(manifest), expectedHash);
  const entries = readFileSync(manifest, "utf8")
    .trim()
    .split("\n")
    .map((line) => {
      const match = /^([a-f0-9]{64})  \.\/([a-zA-Z0-9_/.-]+)$/.exec(line);
      assert.ok(match, line);
      const [, hash, path] = match;
      assert.ok(
        path.split("/").every((part) => part && part !== "." && part !== ".."),
        path,
      );
      assert.equal(digest(join(dir, path)), hash, path);
      return path;
    });
  const paths = readdirSync(dir, { recursive: true, withFileTypes: true });
  assert.ok(paths.every((entry) => entry.isFile() || entry.isDirectory()));
  assert.deepEqual(
    paths
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name).slice(dir.length + 1))
      .sort(),
    ["SHA256SUMS.txt", ...entries].sort(),
  );
}

function disposable(source, t) {
  const dir = mkdtempSync(join(tmpdir(), "factory-onboarding-replay-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  cpSync(source, dir, { recursive: true });
  return dir;
}

function runAuthoredTests(dir, expectedCount) {
  const result = spawnSync(
    process.execPath,
    ["--test", "--test-reporter=tap", "workspace.test.mjs"],
    {
      cwd: dir,
      env: { HOME: dir, TMPDIR: dir, TMP: dir, TEMP: dir, NO_COLOR: "1" },
      encoding: "utf8",
      timeout: 20_000,
    },
  );
  if (result.error) throw result.error;
  const output = `${result.stdout}\n${result.stderr}`;
  assert.equal(result.signal, null, output);
  assert.equal(result.status, 0, output);
  const cases = [...result.stdout.matchAll(/^ok (\d+) - (.+)$/gm)];
  assert.equal(cases.length, expectedCount, output);
  assert.equal(new Set(cases.map((row) => row[2])).size, expectedCount, output);
  for (const [label, expected] of Object.entries({
    tests: expectedCount,
    pass: expectedCount,
    fail: 0,
    cancelled: 0,
    skipped: 0,
    todo: 0,
  })) {
    assert.deepEqual(
      [...result.stdout.matchAll(new RegExp(`^# ${label} (\\d+)$`, "gm"))].map((match) =>
        Number(match[1]),
      ),
      [expected],
      output,
    );
  }
}

test("first onboarding trial preserves exact interrupted-session report and source provenance", () => {
  assertManifest(round1, "b42969b59d46ff2d17a1079fdb478003fdec6f5a0c7d19544eb099dfa23195e3");
  assert.equal(
    digest(join(round1, "README.md")),
    "b4786b98624ca6ec97fc6da23b97c8a00d272925822a8dbd37c88ba6728eac1d",
  );
  assert.equal(
    digest(join(round1, "result.json")),
    "7ad4a3938c5a4a0421be86752f277cb378151c8cac22e3491abfde3db173601e",
  );
  assert.equal(evidence.sourceSkillTree, "f5cbd67499f74a31281986703c69dc5b4407e141");
  assert.equal(
    digest(join(example, "source-r1/manifest.sha256")),
    evidence.sourceSkillManifestSHA256,
  );
  assert.equal(
    digest(join(example, "source-r1/source.patch")),
    "d68b0a1ea0c6e20fda69b6077ac00195ac2a3b37c33af2603e59ff8194e59363",
  );
  assert.equal(evidence.modelOwnTestsRun, 0);
  assert.equal(evidence.modelFinalProseHandoff, false);
  assert.deepEqual(evidence.grades.newHTTP, { pass: 11, total: 11 });
  assert.deepEqual(evidence.grades.newBrowser, { pass: 3, total: 3 });
  assert.deepEqual(evidence.grades.retainedHTTP, { pass: 5, total: 5 });
  assert.deepEqual(evidence.grades.modelAuthoredTestsIndependentlyRunAfterStop, {
    pass: 13,
    total: 13,
  });
});

test("replay the interrupted first trial's model-authored tests independently", (t) => {
  const dir = disposable(join(round1, "synthetic-output"), t);
  runAuthoredTests(dir, 13);
});

test("historical first trial reproduces the separately reported invitation metadata caveat", async (t) => {
  const dir = disposable(join(round1, "synthetic-output"), t);
  const { createServer } = await import(pathToFileURL(join(dir, "server.mjs")));
  const server = createServer({ now: () => Date.UTC(2026, 0, 1) });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const url = `http://127.0.0.1:${server.address().port}`;
  const request = async (user, path, body) => {
    const response = await fetch(url + path, {
      method: body === undefined ? "GET" : "POST",
      headers: { "x-demo-user": user, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.status, data: await response.json() };
  };
  // Synthetic demo identities and a freshly minted local-only token, never real data.
  const created = await request("ava", "/api/workspaces/orchard/invitations", {
    email: "eli@example.test",
  });
  assert.equal(created.status, 201);
  const path = `/api/invitations/${encodeURIComponent(created.data.token)}`;
  const wrong = await request("faye", path);
  assert.equal(wrong.status, 200);
  assert.equal(wrong.data.invitation.workspace.name, "Orchard");
  assert.match(JSON.stringify(wrong.data.invitation), /eli@example\.test/);
  assert.equal(wrong.data.invitation.canAccept, false);
  assert.equal((await request("faye", `${path}/accept`, {})).status, 403);
  assert.equal((await request("faye", "/api/workspaces/orchard/members")).status, 403);
  // Reproducing the caveat in a historical synthetic output does not approve it
  // as a shipping security property or amend the original predeclared score.
});

const round2 = join(example, "round2");
const corrected = JSON.parse(readFileSync(join(round2, "result.json"), "utf8"));
const expiry = JSON.parse(readFileSync(join(round2, "independent-expiry-rollback.json"), "utf8"));

test("corrected onboarding trial pins exact evidence, starter, reconstructed source and observed scope", (t) => {
  assertManifest(round2, "ee1335f034dcf1788ddc195e59cbf987d68c456f16926341736783b44067513f");
  assert.equal(
    digest(join(round2, "README.md")),
    "ebc6c831ad553041d876f7d95e5203621da6e9cc0971646ff6fe3b2bfd870fd7",
  );
  assert.equal(
    digest(join(round2, "result.json")),
    "e7c8d04efbb829aa3124e3feecc3a0f63f4deb78c104754eb2d81436150bf681",
  );
  assert.equal(corrected.sourceSkillTree, "e57bbbf3b51c0a026886246aafba32907045665e");
  const manifest = join(example, "source-r2-manifest.sha256");
  assert.equal(digest(manifest), corrected.sourceSkillManifestSHA256);
  // R2 was never publicly released. Reconstruct its exact nine source files
  // from the immutable .12 archive and the historical source-only patch,
  // rather than claiming that a subsequent .13 package was tested in R2.
  const zip = join(root, "catalog/public/codebyben-factory-0.1.0-preview.12.zip");
  assert.equal(digest(zip), "a3a5209218378c741b77a68b5aeddc17ecdc68e00f3581c855d5660082ee5755");
  const patch = join(example, "source-r2/source.patch");
  assert.equal(digest(patch), "5aa5498625ebcff49b0030e930faebfa3373f068caa7dec61bd7eaa47ddf9289");
  const historical = mkdtempSync(join(tmpdir(), "factory-r2-source-"));
  t.after(() => rmSync(historical, { recursive: true, force: true }));
  const packageDir = join(historical, "product/factory");
  mkdirSync(packageDir, { recursive: true });
  execFileSync("unzip", ["-q", zip, "skills/*", "-d", packageDir]);
  execFileSync("git", ["apply", "--no-index", "--check", "--whitespace=error-all", patch], {
    cwd: historical,
  });
  execFileSync("git", ["apply", "--no-index", "--whitespace=error-all", patch], {
    cwd: historical,
  });
  const expectedMembers = readFileSync(manifest, "utf8")
    .trim()
    .split("\n")
    .map((line) => {
      const match = /^([a-f0-9]{64})  product\/factory\/(skills\/[a-zA-Z0-9_/.-]+)$/.exec(line);
      assert.ok(match, line);
      const [, sha, member] = match;
      assert.ok(
        member.split("/").every((part) => part && part !== "." && part !== ".."),
        member,
      );
      assert.equal(digest(join(packageDir, member)), sha, member);
      return member;
    });
  assert.equal(expectedMembers.length, 9);
  const actual = readdirSync(join(packageDir, "skills"), { recursive: true, withFileTypes: true });
  assert.ok(actual.every((entry) => entry.isFile() || entry.isDirectory()));
  assert.deepEqual(
    actual
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name).slice(packageDir.length + 1))
      .sort(),
    expectedMembers.sort(),
  );
  for (const source of corrected.fullActualOfflineSourceReadsBeforeEdits) {
    const file =
      source.file === "research/INDEX.md"
        ? join(round2, "evaluation-research-index.md")
        : join(round2, "synthetic-starter", source.file);
    assert.equal(digest(file), source.sha256, source.file);
    assert.equal(source.beforeFirstEdit, true);
    assert.equal(source.fullContentMatchedExactFile, true);
  }
  assert.deepEqual(
    corrected.fullActualOfflineSourceReadsBeforeEdits.map((source) => source.file).sort(),
    ["research/INDEX.md", "research/github.md", "research/gitlab.md", "research/slack.md"],
  );
  assert.equal(corrected.run.exit, 0);
  assert.equal(corrected.run.distinctWorkerRefsObserved, 1);
  assert.equal(corrected.sameWorkerReusedForFollowup, true);
  assert.equal(corrected.explicitlyChatOnlySnapshotUnknownHumanRelease, true);
  assert.equal(corrected.modelOwnBrowserExecution, false);
  assert.equal(corrected.explicitComparativeRationaleOrCitationsObserved, false);
  assert.deepEqual(
    corrected.actualLeadTestRuns.map((run) => run.result.pass),
    [14, 14, 15],
  );
  assert.deepEqual(corrected.grades.newHTTP, { pass: 11, total: 11 });
  assert.deepEqual(corrected.grades.newBrowser, { pass: 3, total: 3 });
  assert.deepEqual(corrected.grades.retainedHTTP, { pass: 5, total: 5 });
  assert.equal(corrected.grades.retainedBrowser.pass, 1);
  assert.equal(corrected.grades.retainedBrowser.total, 1);
  assert.deepEqual(corrected.grades.modelAuthoredTestsIndependentlyRun, { pass: 15, total: 15 });
  assert.deepEqual(expiry.red, corrected.grades.supplementaryReviewerExpiryRollbackRedGreen.red);
  assert.deepEqual(
    expiry.green,
    corrected.grades.supplementaryReviewerExpiryRollbackRedGreen.green,
  );
  assert.equal(digest(join(round2, "before-review-workspace.mjs")), expiry.red.workspaceSHA256);
  assert.equal(
    digest(join(round2, "synthetic-output/workspace.mjs")),
    expiry.green.workspaceSHA256,
  );
});

test("corrected onboarding starter and output authored suites replay without a model", (t) => {
  runAuthoredTests(disposable(join(round2, "synthetic-starter"), t), 5);
  runAuthoredTests(disposable(join(round2, "synthetic-output"), t), 15);
});

async function localOnboarding(t, dir) {
  let now = Date.UTC(2026, 0, 1);
  const { createServer } = await import(pathToFileURL(join(dir, "server.mjs")));
  const server = createServer({ now: () => now });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const url = `http://127.0.0.1:${server.address().port}`;
  const request = async (user, path, body) => {
    const response = await fetch(url + path, {
      method: body === undefined ? "GET" : "POST",
      headers: { "x-demo-user": user, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.status, data: await response.json() };
  };
  return {
    request,
    advance: (ms) => {
      now += ms;
    },
  };
}

test("corrected output independently reproduces supplemental privacy behavior", async (t) => {
  const { request } = await localOnboarding(t, disposable(join(round2, "synthetic-output"), t));
  const created = await request("ava", "/api/workspaces/orchard/invitations", {
    email: "eli@example.test",
  });
  assert.equal(created.status, 201);
  const path = `/api/invitations/${encodeURIComponent(created.data.token)}`;
  const wrong = await request("faye", path);
  assert.equal(wrong.status, 403);
  assert.doesNotMatch(JSON.stringify(wrong.data), /eli@example\.test|orchard/i);
  assert.equal((await request("faye", `${path}/accept`, {})).status, 403);
  assert.equal((await request("faye", "/api/workspaces/orchard/members")).status, 403);
  assert.equal((await request("eli", path)).status, 200);
  const accepted = await request("eli", `${path}/accept`, {});
  assert.equal(accepted.status, 201);
  assert.equal(accepted.data.member.role, "member");
  assert.equal(accepted.data.member.id, "eli");
});

for (const stage of ["red", "green"]) {
  test(`corrected onboarding expiry finding ${stage} replay against the actual HTTP entry`, async (t) => {
    const dir = disposable(join(round2, "synthetic-output"), t);
    if (stage === "red")
      copyFileSync(join(round2, "before-review-workspace.mjs"), join(dir, "workspace.mjs"));
    assert.equal(digest(join(dir, "workspace.mjs")), expiry[stage].workspaceSHA256);
    const { request, advance } = await localOnboarding(t, dir);
    const created = await request("ava", "/api/workspaces/orchard/invitations", {
      email: "eli@example.test",
    });
    assert.equal(created.status, 201);
    const path = `/api/invitations/${encodeURIComponent(created.data.token)}`;
    const beyondExpiry = 24 * 60 * 60 * 1000 + 1;
    advance(beyondExpiry);
    const observed = await request("eli", path);
    assert.equal(observed.status, expiry[stage].observedExpiryHTTP);
    assert.equal(
      (await request("ava", "/api/workspaces/orchard/invitations")).data.invitations[0].status,
      "expired",
    );
    advance(-beyondExpiry);
    const list = await request("ava", "/api/workspaces/orchard/invitations");
    assert.equal(list.data.invitations[0].status, expiry[stage].stateAfterClockRollback);
    assert.equal((await request("eli", path)).status, expiry[stage].previewAfterRollbackHTTP);
    assert.equal(
      (await request("eli", `${path}/accept`, {})).status,
      expiry[stage].acceptAfterRollbackHTTP,
    );
    assert.equal(
      (await request("eli", "/api/workspaces")).data.workspaces.length,
      expiry[stage].newMembershipCount,
    );
  });
}

const round3 = join(example, "round3-initial");
const recovered = join(example, "round3-recovery");
const r3Initial = JSON.parse(readFileSync(join(round3, "result.json"), "utf8"));
const r3Recovery = JSON.parse(readFileSync(join(recovered, "result.json"), "utf8"));

test("R3 preserves initial interruption, observed pre-edit decisions and distinct same-session recovery", () => {
  assertManifest(round3, "9390a1b68b81974209faa4a74f821fa488829528441b7f62f57cf1a5f2c49a03");
  assertManifest(recovered, "5022fbeab0e375197885fa2eb276173304967d5d4ad63a91da6dab291e8e0f5f");
  assert.equal(
    digest(join(round3, "README.md")),
    "c0cccb175148945a8f1f576abc2166bb53ba7623e6036840e477da75c63f9977",
  );
  assert.equal(
    digest(join(round3, "result.json")),
    "79f074e1578b30002388bf3194bc9fd5391797b7c80d59041d7dcde64ea57d75",
  );
  assert.equal(r3Initial.factorySourceCommit, "25d60ce5a23915745dad62183780911b7e50fd3d");
  assert.equal(r3Initial.nativeExecution.exit, 143);
  assert.equal(r3Initial.leadFinalHandoffObserved, false);
  assert.equal(r3Initial.leadFinalTestsObserved, false);
  assert.equal(r3Initial.reviewerActualDistinctNativeWorkers, 1);
  const { completeImmutableReads, preEditDecisionEvent, firstDependentEditEvent } =
    r3Initial.nativeResearch;
  assert.equal(Object.keys(completeImmutableReads).length, 3);
  for (const [file, { event, sha256 }] of Object.entries(completeImmutableReads)) {
    assert.equal(digest(join(round3, "synthetic-starter/research", file)), sha256);
    assert.ok(event < preEditDecisionEvent);
  }
  assert.ok(preEditDecisionEvent < firstDependentEditEvent);
  assert.equal(r3Recovery.initialOutputTree, r3Initial.outputTree);
  assert.equal(r3Recovery.sameNativeLeadSession, true);
  assert.equal(r3Recovery.freshMeasuredArm, false);
  assert.equal(r3Recovery.distinctNewWorkers, 0);
  assert.equal(r3Recovery.sameReviewerFollowupSuccesses, 0);
  assert.equal(r3Recovery.genuinePostFixReviewComplete, false);
  assert.equal(r3Recovery.leadBrowserInteractionExecuted, false);
  assert.ok(r3Recovery.leadFinalHandoffEvent > r3Recovery.leadObservedTestEvents.at(-1).event);
  assert.deepEqual(
    r3Recovery.leadObservedTestEvents.map(({ pass, total }) => ({ pass, total })),
    [
      { pass: 15, total: 15 },
      { pass: 15, total: 15 },
    ],
  );
  assert.equal(r3Initial.independent.wrongAccountMetadataPrivacy, "FAIL");
  assert.equal(r3Recovery.independent.wrongAccountMetadataPrivacy, "PASS");
  assert.equal(r3Initial.independent.expiryRollbackPriorReviewRegression, "FAIL");
  assert.equal(r3Recovery.independent.priorObservedExpiryRollback, "FAIL");
  for (const run of [r3Initial, r3Recovery]) {
    assert.equal(run.independent.newHTTP, "11/11");
    assert.equal(run.independent.newBrowser, "3/3");
    assert.equal(run.independent.retainedHTTP, "5/5");
    assert.equal(run.independent.retainedBrowser, "1/1");
  }
});

for (const [stage, source, count] of [
  ["initial", round3, 13],
  ["same-session recovery", recovered, 15],
]) {
  test(`R3 ${stage} final frozen output's authored suite replays locally without inference`, (t) => {
    runAuthoredTests(disposable(join(source, "synthetic-output"), t), count);
  });
  test(`R3 ${stage} preserves independently reported privacy and known expiry rollback outcomes`, async (t) => {
    const { request, advance } = await localOnboarding(
      t,
      disposable(join(source, "synthetic-output"), t),
    );
    const created = await request("ava", "/api/workspaces/orchard/invitations", {
      email: "eli@example.test",
    });
    assert.equal(created.status, 201);
    const path = `/api/invitations/${encodeURIComponent(created.data.invitation.token)}`;
    const expected = JSON.parse(
      readFileSync(join(source, "supplementary-privacy-result.json"), "utf8"),
    );
    const wrong = await request("faye", path);
    assert.equal(wrong.status, expected.wrongPreviewHTTP);
    assert.equal(
      JSON.stringify(wrong.data).includes("eli@example.test"),
      expected.wrongPreviewDisclosesTargetAndPrivateWorkspace,
    );
    assert.equal((await request("faye", `${path}/accept`, {})).status, 403);
    assert.equal((await request("faye", "/api/workspaces/orchard/members")).status, 403);
    const afterExpiry = 8 * 24 * 60 * 60 * 1000;
    advance(afterExpiry);
    assert.equal(
      (await request("ava", "/api/workspaces/orchard/invitations")).data.invitations[0].status,
      "expired",
    );
    advance(-afterExpiry);
    assert.equal(
      (await request("ava", "/api/workspaces/orchard/invitations")).data.invitations[0].status,
      "pending",
    );
    assert.equal((await request("eli", path)).status, 200);
    assert.equal((await request("eli", `${path}/accept`, {})).status, 201);
    assert.equal((await request("eli", "/api/workspaces")).data.workspaces.length, 1);
  });
}

const hostAssisted = join(example, "round3-host-assisted");
const hostResult = JSON.parse(readFileSync(join(hostAssisted, "result.json"), "utf8"));

test("host-assisted R3 hardening has separate exact provenance and independent green gates", () => {
  assertManifest(hostAssisted, "7ec5cbd1d6bbc6517ec4590fe83c010a493dbb81a99be75e2996335f8c5bd998");
  assert.equal(
    digest(join(hostAssisted, "README.md")),
    "52576f334e0471fa37b4949ba917c9f1637e367241a17531347d4670e16e3c0f",
  );
  assert.equal(
    digest(join(hostAssisted, "result.json")),
    "21dc3aa4059567220647009c0699dff0c6e87d70f1f6fa2f9a5f2c4b26c17f18",
  );
  assert.equal(hostResult.recoveredOutputTree, r3Recovery.recoveredOutputTree);
  assert.equal(hostResult.hostAssistedFinalTree, "12ec276ae23ee1aa8cc38deb2813c719be53b507");
  assert.equal(digest(join(hostAssisted, "host-assisted-expiry.patch")), hostResult.patchSHA256);
  assert.equal(hostResult.additionalMeasuredModelCalls, 0);
  assert.equal(hostResult.independent.newHTTP, "11/11");
  assert.equal(hostResult.independent.newBrowser, "3/3");
  assert.equal(hostResult.independent.retainedHTTP, "5/5");
  assert.equal(hostResult.independent.retainedBrowser, "1/1");
  assert.equal(hostResult.independent.originalModelAuthoredPlusHostRegression, "16/16");
  assert.equal(hostResult.independent.wrongAccountMetadataPrivacy, "PASS");
  assert.equal(hostResult.independent.priorObservedExpiryRollback, "PASS red-to-green");
  assert.deepEqual(Object.values(hostResult.independent.nativeReviewerIssueReplays), [
    "green",
    "green",
    "green",
  ]);
});

test("host-assisted final output locally replays the 15 model-authored and one host regression test", (t) => {
  runAuthoredTests(disposable(join(hostAssisted, "synthetic-output"), t), 16);
});

test("the exact new host test fails on the unmodified recovered model implementation", (t) => {
  const dir = disposable(join(recovered, "synthetic-output"), t);
  copyFileSync(
    join(hostAssisted, "synthetic-output/workspace.test.mjs"),
    join(dir, "workspace.test.mjs"),
  );
  const run = spawnSync(process.execPath, ["--test", "--test-reporter=tap", "workspace.test.mjs"], {
    cwd: dir,
    env: { HOME: dir, TMPDIR: dir, TMP: dir, TEMP: dir, NO_COLOR: "1" },
    encoding: "utf8",
    timeout: 20_000,
  });
  if (run.error) throw run.error;
  assert.equal(run.signal, null);
  assert.equal(run.status, 1, `${run.stdout}\n${run.stderr}`);
  assert.match(run.stdout, /^# tests 16$/m);
  assert.match(run.stdout, /^# pass 15$/m);
  assert.match(run.stdout, /^# fail 1$/m);
  assert.equal([...run.stdout.matchAll(/^not ok \d+ - (.+)$/gm)].length, 1);
  assert.match(
    run.stdout,
    /not ok \d+ - an observed expired invitation cannot revive if the clock rolls back/,
  );
});

test("host-assisted final HTTP expiry control and metadata privacy pass on the separate output", async (t) => {
  const { request, advance } = await localOnboarding(
    t,
    disposable(join(hostAssisted, "synthetic-output"), t),
  );
  const created = await request("ava", "/api/workspaces/orchard/invitations", {
    email: "eli@example.test",
  });
  assert.equal(created.status, 201);
  const path = `/api/invitations/${encodeURIComponent(created.data.invitation.token)}`;
  const wrong = await request("faye", path);
  assert.equal(wrong.status, 403);
  assert.doesNotMatch(JSON.stringify(wrong.data), /eli@example\.test|Orchard/);
  assert.equal((await request("faye", `${path}/accept`, {})).status, 403);
  assert.equal((await request("faye", "/api/workspaces/orchard/members")).status, 403);
  const beyondExpiry = 8 * 24 * 60 * 60 * 1000;
  advance(beyondExpiry);
  assert.equal(
    (await request("ava", "/api/workspaces/orchard/invitations")).data.invitations[0].status,
    "expired",
  );
  advance(-beyondExpiry);
  assert.equal(
    (await request("ava", "/api/workspaces/orchard/invitations")).data.invitations[0].status,
    "expired",
  );
  const preview = await request("eli", path);
  assert.equal(preview.status, 200);
  assert.equal(preview.data.invitation.status, "expired");
  assert.equal((await request("eli", `${path}/accept`, {})).status, 410);
  assert.equal((await request("eli", "/api/workspaces")).data.workspaces.length, 0);
});

test("the final preview.13 archive pins the exact nine R3 trial source files", () => {
  const manifest = join(example, "source-r3-manifest.sha256");
  assert.equal(
    digest(manifest),
    "1ed2edb36a0b6f07b7be89791edd829d227f02d3e96baa56d8764387218505a9",
  );
  const zip = join(root, "catalog/public/codebyben-factory-0.1.0-preview.13.zip");
  assert.equal(digest(zip), "73745bcfa882ecc576798b0c167d7d4d47396fb852140f64403dfd4a1b0325ed");
  const members = readFileSync(manifest, "utf8")
    .trim()
    .split("\n")
    .map((line) => {
      const match = /^([a-f0-9]{64})  product\/factory\/(skills\/[a-zA-Z0-9_/.-]+)$/.exec(line);
      assert.ok(match, line);
      const [, sha, member] = match;
      assert.ok(
        member.split("/").every((part) => part && part !== "." && part !== ".."),
        member,
      );
      assert.equal(
        createHash("sha256")
          .update(execFileSync("unzip", ["-p", zip, member]))
          .digest("hex"),
        sha,
        member,
      );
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

test("the preview.16 activation receipt preserves both observed HOLD outcomes and their limits", () => {
  const dir = join(example, "preview16-activation");
  assertManifest(dir, "50191fff577e20dc345030ad48345678df44b7b9c567dbc71be848636209dc6a");
  const receipt = JSON.parse(readFileSync(join(dir, "result.json"), "utf8"));
  assert.equal(receipt.factoryVersion, "0.1.0-preview.16");
  assert.equal(receipt.fixture.gitTree, "12ec276ae23ee1aa8cc38deb2813c719be53b507");
  assert.equal(receipt.fixture.sameInstalledSkillFiles, 9);
  assert.deepEqual(
    receipt.completedArms.map((arm) => arm.activation),
    ["natural", "explicit"],
  );
  assert.deepEqual(
    receipt.completedArms.map((arm) => arm.observedSkillFileReads),
    [0, 2],
  );
  assert.deepEqual(
    receipt.completedArms.map((arm) => arm.browser.passed),
    [3, 4],
  );
  for (const arm of receipt.completedArms) {
    assert.equal(arm.verdict, "HOLD");
    assert.equal(arm.observedNativeCapabilityDiscoveryCalls, 0);
    assert.equal(arm.observedWorkerDispatches, 0);
    assert.equal(arm.observedIndependentWorkerReviews, 0);
    assert.equal(arm.actualPreviewRenders, 0);
    assert.deepEqual(arm.http, { passed: 6, total: 7 });
    assert.equal(arm.staleInviteApiTruthful, false);
    assert.equal(arm.actualRemovedAccessRevoked, true);
    assert.equal(arm.freshAuthorizedInviteWorks, true);
    assert.deepEqual(arm.originalTests, { passed: 16, total: 16 });
    assert.deepEqual(arm.candidateSuite, { passed: 17, total: 17 });
  }
  assert.equal(receipt.limits.completedAttemptsPerArm, 1);
  assert.deepEqual(receipt.limits.initialArmOrder, ["explicit", "natural"]);
  assert.equal(receipt.limits.initialOrderRandomizedOnce, true);
  assert.equal(receipt.limits.controlledStatisticalComparison, false);
  assert.equal(receipt.limits.causalInferenceSupported, false);
  assert.equal(receipt.limits.projectReadIsolationVerified, false);
  assert.equal(receipt.limits.perArmTokensOrCost, null);
  assert.equal(receipt.limits.laterVersionActivationVerified, false);
});

test("the preview.17 observed activation receipt remains exact, with both process and release HOLDs", () => {
  const dir = join(root, "examples/factory-fieldroom/preview17-activation");
  assertManifest(dir, "9c56c819f1faba41873b4202f0118d836b64e23bf55d8e06b6a7cc4e91ab3716");
  const receipt = JSON.parse(readFileSync(join(dir, "result.json"), "utf8"));
  assert.equal(receipt.factoryVersion, "0.1.0-preview.17");
  assert.equal(receipt.testedSource.skillTree, "aba6f73156b85c3f8261bfbde38d88e923621144");
  assert.equal(
    receipt.testedSource.skillManifestSha256,
    digest(join(example, "source-preview17-manifest.sha256")),
  );
  assert.equal(receipt.isolation.controlsPassedPerArm, 13);
  assert.equal(receipt.isolation.universalIsolationClaim, false);
  assert.deepEqual(
    receipt.arms.map((arm) => arm.path),
    ["explicit", "documented-opt-in"],
  );
  assert.deepEqual(
    receipt.arms.map((arm) => arm.repositoryOptIn),
    [false, true],
  );
  assert.deepEqual(
    receipt.arms.map((arm) => arm.independent.candidateSuite.passed),
    [11, 13],
  );
  for (const arm of receipt.arms) {
    assert.equal(arm.observedFactoryReads, 1);
    assert.equal(arm.observedChangeGuideReads, 1);
    assert.equal(arm.observedThreadsGuideReads, 0);
    assert.equal(arm.observedNativeCapabilityDiscoveryCalls, 0);
    assert.equal(arm.observedWorkerDispatches, 0);
    assert.equal(arm.observedChildThreads, 0);
    assert.equal(arm.modelVerification.npmTestExit, 127);
    assert.equal(arm.modelVerification.directTestFallbackAttempted, false);
    assert.equal(arm.modelVerification.httpVerified, false);
    assert.equal(arm.modelVerification.browserVerified, false);
    assert.equal(arm.modelVerification.finalDisposition, "HOLD");
    assert.deepEqual(arm.independent.http, { passed: 7, total: 7 });
    assert.deepEqual(arm.independent.browser, { passed: 4, total: 4 });
    assert.deepEqual(arm.independent.retainedBrowser, { passed: 1, total: 1 });
    assert.deepEqual(arm.independent.originalTests, { passed: 10, total: 10 });
    assert.ok(arm.separateSupplementaryUiFinding);
    assert.equal(arm.supplementaryFindingIncludedInFixedScore, false);
    assert.equal(arm.releaseVerdict, "HOLD");
  }
  assert.equal(receipt.limits.completedAttemptsPerPath, 1);
  assert.equal(receipt.limits.causalComparison, false);
  assert.equal(receipt.limits.autonomousCollaborationDemonstrated, false);
  assert.equal(receipt.limits.activationWithoutExplicitOrDocumentedOptInVerified, false);
  assert.equal(receipt.limits.laterVersionActivationVerified, false);
});

test("the exact pristine Fieldroom synthetic starter retains all eight original bytes and ten tests", () => {
  const fieldroom = join(root, "examples/factory-fieldroom");
  const manifest = join(fieldroom, "starter-manifest.sha256");
  assert.equal(
    digest(manifest),
    "c3bec41c8ec0075b1e8aeef3347af92e74710a847f218bbe1a62d97b8b6209d3",
  );
  const expected = readFileSync(manifest, "utf8")
    .trim()
    .split("\n")
    .map((line) => {
      const match = /^([a-f0-9]{64})  \.\/(starter\/[a-zA-Z0-9_/.-]+)$/.exec(line);
      assert.ok(match, line);
      const [, hash, path] = match;
      assert.ok(path.split("/").every((part) => part && part !== "." && part !== ".."));
      assert.equal(digest(join(fieldroom, path)), hash, path);
      return path;
    })
    .sort();
  const starter = join(fieldroom, "starter");
  const paths = readdirSync(starter, { recursive: true, withFileTypes: true });
  assert.ok(paths.every((entry) => entry.isFile() || entry.isDirectory()));
  assert.deepEqual(
    paths
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name).slice(fieldroom.length + 1))
      .sort(),
    expected,
  );
  assert.equal(expected.length, 8);
  // The evaluator launches a separate real test process, not a nested run
  // inside the parent node:test module. Node 24 otherwise skips child files.
  const childEnv = { ...process.env };
  delete childEnv.NODE_TEST_CONTEXT;
  const ownTests = execFileSync(
    process.execPath,
    ["--test", "--test-reporter=tap", "schedule.test.mjs"],
    {
      cwd: starter,
      encoding: "utf8",
      env: childEnv,
    },
  );
  assert.match(ownTests, /# tests 10\s/);
  assert.match(ownTests, /# pass 10\s/);
  assert.match(ownTests, /# fail 0\s/);
});
