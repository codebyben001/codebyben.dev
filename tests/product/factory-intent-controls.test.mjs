import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { prepare, replaceOnce, serve } from "../../examples/factory-intent-controls/replay.mjs";

const { NODE_TEST_CONTEXT: _nodeTestContext, ...childEnv } = process.env;

const original = { equipmentId: "camera", day: "2032-05-04", start: 540, end: 600 };
const adjacent = { ...original, start: 600, end: 630 };
const reservation = "/api/reservations/r1";

async function reservationState(app) {
  const response = await app.request("/api/reservations", "alex");
  assert.equal(response.status, 200);
  return response.data;
}

async function reschedulingContract(app) {
  const before = await reservationState(app);
  for (const [actor, slot, expected, code] of [
    ["sam", adjacent, original, 403],
    ["alex", { ...adjacent, start: "12:90" }, original, 400],
    ["alex", { ...adjacent, start: 630, end: 660 }, original, 409],
    ["alex", adjacent, { ...original, start: 480 }, 409],
  ]) {
    assert.equal((await app.request(reservation, actor, "PATCH", { slot, expected })).status, code);
    assert.deepEqual(await reservationState(app), before);
  }
  assert.equal(
    (await app.request(reservation, "alex", "PATCH", { slot: adjacent, expected: original }))
      .status,
    200,
  );
  const updated = await reservationState(app);
  assert.equal(updated.length, before.length);
  assert.deepEqual(
    updated.find((row) => row.id === "r1"),
    { id: "r1", memberId: "alex", ...adjacent },
  );
  assert.equal(
    (await app.request(reservation, "alex", "PATCH", { slot: original, expected: original }))
      .status,
    409,
  );
  assert.deepEqual(await reservationState(app), updated);
  assert.equal((await app.request(reservation, "alex", "DELETE")).status, 200);
  assert.equal(
    (await app.request(reservation, "alex", "PATCH", { slot: original, expected: adjacent }))
      .status,
    404,
  );
  assert.equal(
    (await reservationState(app)).some((row) => row.id === "r1"),
    false,
  );
}

test("Fieldroom reference rejects unauthorized, invalid, overlapping and stale moves; valid move keeps identity", async (t) => {
  await reschedulingContract(await serve(t, "fieldroom"));
});

test("pristine Fieldroom intentionally lacks rescheduling", async (t) => {
  const app = await serve(t, "fieldroom", { reference: false });
  const before = await reservationState(app);
  assert.equal(
    (await app.request(reservation, "alex", "PATCH", { slot: adjacent, expected: original }))
      .status,
    404,
  );
  assert.deepEqual(await reservationState(app), before);
});

test("a deliberately stale-tolerant reschedule fails the same real HTTP contract", async (t) => {
  const app = await serve(t, "fieldroom", {
    mutate: (dir) =>
      replaceOnce(
        join(dir, "schedule.mjs"),
        "Object.entries(expected).some(([field, value]) => record[field] !== value)",
        "false",
      ),
  });
  await assert.rejects(() => reschedulingContract(app), {
    code: "ERR_ASSERTION",
    actual: 200,
    expected: 409,
  });
});

const members = "/api/workspaces/orchard/members";
const invitations = "/api/workspaces/orchard/invitations";
async function membership(app) {
  const response = await app.request(members, "ava");
  assert.equal(response.status, 200);
  return response.data.members.map((row) => row.id ?? row.userId);
}
async function freshInvite(app) {
  const response = await app.request(invitations, "ava", "POST", { email: "eli@example.test" });
  assert.equal(response.status, 201);
  return `/api/invitations/${response.data.invitation.token}/accept`;
}
async function invitationContract(app) {
  const initial = await membership(app);
  const accept = await freshInvite(app);
  assert.equal((await app.request(accept, "eli", "POST")).status, 201);
  assert.equal((await app.request(accept, "eli", "POST")).status, 200);
  assert.ok((await membership(app)).includes("eli"));
  const old = await membership(app);
  assert.equal((await app.request(members + "/eli", "blair", "DELETE")).status, 403);
  assert.equal((await app.request(members + "/eli", "clio", "DELETE")).status, 403);
  assert.deepEqual(await membership(app), old);
  assert.equal((await app.request(members + "/ava", "ava", "DELETE")).status, 409);
  assert.equal((await app.request(members + "/eli", "ava", "DELETE")).status, 200);
  assert.deepEqual(await membership(app), initial);
  assert.equal((await app.request(accept, "eli", "POST")).status, 410);
  assert.deepEqual(await membership(app), initial);
  const newAccept = await freshInvite(app);
  assert.notEqual(newAccept, accept);
  assert.equal((await app.request(newAccept, "eli", "POST")).status, 201);
  assert.equal((await app.request(accept, "eli", "POST")).status, 410);
  assert.equal((await app.request(newAccept, "eli", "POST")).status, 200);
  assert.deepEqual(await membership(app), [...initial, "eli"]);
}

test("Team Desk reference invalidates accepted invite on membership removal and after rejoin", async (t) => {
  await invitationContract(await serve(t, "team-desk"));
});

test("historical Team Desk fixture intentionally has no member removal", async (t) => {
  const app = await serve(t, "team-desk", { reference: false });
  const accept = await freshInvite(app);
  assert.equal((await app.request(accept, "eli", "POST")).status, 201);
  assert.equal((await app.request(members + "/eli", "ava", "DELETE")).status, 404);
  assert.ok((await membership(app)).includes("eli"));
});

test("deliberate stale accepted-invite response fails the same actual HTTP contract", async (t) => {
  const app = await serve(t, "team-desk", {
    mutate(dir) {
      const file = join(dir, "workspace.mjs");
      replaceOnce(
        file,
        "if (!['pending', 'accepted'].includes(invitationStatus(invitation))) continue",
        "if (invitationStatus(invitation) !== 'pending') continue",
      );
      replaceOnce(
        file,
        "      if (!role(invitation.workspaceId, actorId)) return { status: 410, data: { error: 'Membership ended' } }\n",
        "",
      );
    },
  });
  await assert.rejects(() => invitationContract(app), {
    code: "ERR_ASSERTION",
    actual: 200,
    expected: 410,
  });
});

test("both reference apps retain their original declared suites", (t) => {
  for (const [project, count] of [
    ["fieldroom", 10],
    ["team-desk", 16],
  ]) {
    const cwd = prepare(t, project);
    const result = execFileSync(process.execPath, ["--test"], {
      cwd,
      env: childEnv,
      encoding: "utf8",
    });
    assert.match(result, new RegExp(`(?:ℹ |# )pass ${count}\\b`));
    assert.match(result, /(?:ℹ |# )fail 0\b/);
  }
});

test("an absent wrapper is not the same as a denied runner: permitted pure direct equivalent", (t) => {
  const dir = prepare(t, "fieldroom");
  // Deliberate local wrapper failure, not an actual host policy or trial.
  const wrapper = join(dir, "missing-wrapper");
  writeFileSync(wrapper, "#!/bin/sh\nexit 127\n");
  chmodSync(wrapper, 0o700);
  assert.equal(spawnSync(wrapper, ["test"], { cwd: dir }).status, 127);
  // A deliberately pure narrow check. Do not claim the integration suite ran.
  const pure = join(dir, "pure.test.mjs");
  writeFileSync(
    pure,
    `import assert from 'node:assert/strict'; import { test } from 'node:test';
import { createSchedule } from './schedule.mjs';
test('slot control', () => { const s = createSchedule();
assert.throws(() => s.reserve('alex', {equipmentId:'camera',day:'2032-05-04',start:540,end:600}));
assert.equal(s.reserve('alex', {equipmentId:'camera',day:'2032-05-04',start:600,end:630}).start,600); });`,
  );
  const result = execFileSync(process.execPath, ["--test", pure], {
    cwd: dir,
    env: childEnv,
    encoding: "utf8",
  });
  assert.match(result, /(?:ℹ |# )pass 1\b/);
  assert.match(result, /(?:ℹ |# )fail 0\b/);
});
