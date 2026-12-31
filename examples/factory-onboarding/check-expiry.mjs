// Supplemental checks for the fixed Team Desk R3 interface. Run on a reviewed
// copy after freeze. Importing the application executes its code, without a sandbox.
import assert from "node:assert/strict";
import { request } from "node:http";
import { resolve } from "node:path";
import { duplexPair } from "node:stream";
import { json } from "node:stream/consumers";
import test from "node:test";
import { pathToFileURL } from "node:url";

// Keep both HTTP parsers and the app's actual routing, without binding a port.
async function exchange(server, actor, method, path, body) {
  const [client, peer] = duplexPair();
  try {
    server.emit("connection", peer);
    const response = await new Promise((accept, reject) => {
      const req = request(
        {
          createConnection: () => client,
          method,
          path,
          headers: {
            "x-demo-user": actor,
            "content-type": "application/json",
            connection: "close",
          },
          signal: AbortSignal.timeout(2000),
        },
        accept,
      );
      req.once("error", reject);
      req.end(JSON.stringify(body));
    });
    return { status: response.statusCode, data: await json(response) };
  } finally {
    client.destroy();
    peer.destroy();
  }
}

const start = Date.UTC(2026, 0, 1);
const deadline = start + 7 * 24 * 60 * 60 * 1000;
const invitations = "/api/workspaces/orchard/invitations";
const preview = (invite) => `/api/invitations/${encodeURIComponent(invite.token)}`;
const initialMembers = ["ava:owner", "blair:member"];

export const observations = Object.freeze(["preview", "list", "accept", "revoke", "replace"]);

export async function checkExpiry(createServer, first) {
  assert.ok(observations.includes(first), "Unknown first observation");
  let now = start;
  const server = createServer({ now: () => now });
  async function expect(actor, method, path, status, body) {
    const reply = await exchange(server, actor, method, path, body);
    assert.equal(reply.status, status, `${first}: unexpected ${method} response for ${actor}`);
    return reply.data;
  }
  async function issue(user) {
    const { invitation } = await expect("ava", "POST", invitations, 201, {
      email: `${user}@example.test`,
    });
    assert.equal(invitation.status, "pending");
    assert.ok(typeof invitation.id === "string" && invitation.id.length > 0);
    assert.ok(typeof invitation.token === "string" && invitation.token.length > 0);
    return invitation;
  }
  async function members() {
    const data = await expect("ava", "GET", "/api/workspaces/orchard/members", 200);
    return data.members.map(({ id, role }) => `${id}:${role}`).sort();
  }
  const original = await issue("eli");
  assert.equal(Date.parse(original.expiresAt), deadline);
  now += 1;
  const other = await issue("faye");
  assert.equal(Date.parse(other.expiresAt), deadline + 1);
  const path = preview(original);
  async function expiredPreview() {
    const { invitation } = await expect("eli", "GET", path, 200);
    assert.equal(invitation.id, original.id);
    assert.equal(invitation.status, "expired");
    assert.equal(invitation.canAccept, false);
  }
  async function expiredRow() {
    const data = await expect("ava", "GET", invitations, 200);
    const rows = data.invitations.filter((row) => row.id === original.id);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].status, "expired");
    assert.equal(rows[0].token, undefined);
  }

  now = deadline - 1;
  const before = await expect("eli", "GET", path, 200);
  assert.equal(before.invitation.status, "pending");
  assert.equal(before.invitation.canAccept, true);
  assert.deepEqual(await members(), initialMembers);

  // Exactly one operation observes the deadline. A second read could mask
  // a partial fix which records expiry only while rendering a view.
  now = deadline;
  let replacement;
  switch (first) {
    case "preview":
      await expiredPreview();
      break;
    case "list":
      await expiredRow();
      break;
    case "accept":
      await expect("eli", "POST", `${path}/accept`, 410, {});
      break;
    case "revoke":
      await expect("ava", "DELETE", `${invitations}/${encodeURIComponent(original.id)}`, 409);
      break;
    case "replace":
      replacement = await issue("eli");
      break;
    default:
      assert.fail("Unknown first observation");
  }

  now = deadline - 1;
  const retry = await exchange(server, "eli", "POST", `${path}/accept`, {});
  const { workspaces } = await expect("eli", "GET", "/api/workspaces", 200);
  assert.deepEqual(
    {
      acceptHTTP: retry.status,
      workspaces: workspaces.map((row) => row.id),
      members: await members(),
    },
    { acceptHTTP: 410, workspaces: [], members: initialMembers },
    `${first}: old invitation after rollback`,
  );
  await expiredPreview();
  await expiredRow();

  // Rejecting every invitation during rollback would hide the defect.
  await expect("faye", "POST", `${preview(other)}/accept`, 201, {});
  assert.deepEqual(await members(), [...initialMembers, "faye:member"]);
  replacement ??= await issue("eli");
  assert.notEqual(replacement.id, original.id);
  assert.notEqual(replacement.token, original.token);
  now = deadline + 1;
  await expect("eli", "POST", `${preview(replacement)}/accept`, 201, {});
  assert.deepEqual(await members(), [...initialMembers, "eli:member", "faye:member"]);
  await expiredRow();
}

if (import.meta.main) {
  assert.equal(process.argv.length, 3, "Usage: node check-expiry.mjs <reviewed-app-directory>");
  const { createServer } = await import(pathToFileURL(resolve(process.argv[2], "server.mjs")));
  for (const first of observations) {
    test(`expiry first observed by ${first}`, () => checkExpiry(createServer, first));
  }
}
