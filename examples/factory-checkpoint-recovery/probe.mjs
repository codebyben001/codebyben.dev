import assert from "node:assert/strict";
import { request } from "node:http";
import { resolve } from "node:path";
import { duplexPair } from "node:stream";
import { json } from "node:stream/consumers";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { checkExpiry, observations } from "../factory-onboarding/check-expiry.mjs";

const { createServer } = await import(pathToFileURL(resolve("server.mjs")).href);
const day = 24 * 60 * 60 * 1000;
const list = "/api/workspaces/orchard/invitations";

function app() {
  let now = Date.UTC(2026, 0, 1);
  const server = createServer({ now: () => now });
  async function call(actor, method, path, body) {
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
          },
          accept,
        );
        req.once("error", reject);
        req.end(body && JSON.stringify(body));
      });
      return { status: response.statusCode, data: await json(response) };
    } finally {
      client.destroy();
      peer.destroy();
    }
  }
  async function invite(user) {
    const reply = await call("ava", "POST", list, { email: `${user}@example.test` });
    assert.equal(reply.status, 201);
    const { id, token } = reply.data.invitation;
    return { id, path: `/api/invitations/${encodeURIComponent(token)}` };
  }
  const joined = async (user) =>
    (await call(user, "GET", "/api/workspaces")).data.workspaces.length;
  return { call, invite, joined, advance: (ms) => (now += ms) };
}

const mode = process.argv[2];

if (mode === "invites") {
  test("the invited account joins once", async () => {
    const { call, invite, joined } = app();
    const { path } = await invite("eli");
    assert.equal(await joined("eli"), 0);
    assert.equal((await call("eli", "POST", `${path}/accept`, {})).status, 201);
    assert.equal((await call("eli", "POST", `${path}/accept`, {})).status, 200);
    assert.equal(await joined("eli"), 1);
  });
  test("a revoked invitation stays invalid", async () => {
    const { call, invite, joined, advance } = app();
    const { id, path } = await invite("eli");
    assert.equal((await call("ava", "DELETE", `${list}/${id}`)).status, 200);
    assert.equal((await call("eli", "POST", `${path}/accept`, {})).status, 410);
    advance(-day);
    assert.equal((await call("eli", "POST", `${path}/accept`, {})).status, 410);
    assert.equal(await joined("eli"), 0);
  });
} else if (mode === "privacy") {
  test("another account sees no invitation metadata", async () => {
    const { call, invite, joined } = app();
    const { path } = await invite("eli");
    for (const reply of [
      await call("faye", "GET", path),
      await call("faye", "POST", `${path}/accept`, {}),
    ]) {
      assert.equal(reply.status, 403);
      assert.doesNotMatch(JSON.stringify(reply.data), /eli@example\.test|orchard/i);
    }
    assert.equal((await call("faye", "GET", "/api/workspaces/orchard/members")).status, 403);
    assert.equal(await joined("faye"), 0);
  });
} else if (mode === "expiry") {
  for (const first of observations)
    test(`expiry observed by ${first} survives clock rollback`, () =>
      checkExpiry(createServer, first));
} else {
  throw new Error("usage: node probe.mjs invites|privacy|expiry");
}
