import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (file) =>
  readFileSync(new URL(`../../product/factory/skills/${file}`, import.meta.url), "utf8");
const factory = read("codebyben-factory/SKILL.md");
const change = read("codebyben-factory/references/change.md");
const threads = read("codebyben-threads/SKILL.md");
const dispatch = read("codebyben-threads/references/dispatch.md");
const handoff = factory.split(/^## Final handoff$/m)[1];
const start = factory.match(/^\*\*Start receipt .*$/m)?.[0];

// These are source-policy controls, not evidence that a model obeys Markdown.
test("Start receipt is an observable checkpoint before the first product write", () => {
  assert.match(start, /Start receipt.*before the first affected write/);
  assert.match(start, /Target gate.*active target.*snapshot/);
  assert.match(start, /material-risk.*authorization, ownership, data integrity or concurrency/);
  assert.match(
    start,
    /codebyben-threads.*read-only capability check.*before choosing solo or delegated work/,
  );
  assert.match(start, /actual observed operation.*denial.*unknown/);
  assert.match(start, /unless explicitly limited to solo.*explicit solo restriction/);
  assert.match(start, /first runnable check.*baseline result or specific gap/);
  assert.match(start, /one concise visible receipt.*without a progress channel.*gap/);
  assert.match(start, /not permission to launch/);
  assert.match(factory, /Default to one distinct worker over a group's lifetime/);
  assert.match(factory, /Dispatch only with current user and host permission/);
  assert.match(factory, /One task suffices for a simple fix/);
  assert.match(threads, /If the host exposes a read-only capability probe, call it/);

  // Mutate the actual source sentence; the ordering assertion must reject it.
  const afterWrite = start.replace("before the first affected write", "after implementation");
  assert.notEqual(afterWrite, start);
  assert.throws(() => assert.match(afterWrite, /Start receipt.*before the first affected write/));
  const noProbe = start.replace("before choosing solo or delegated work", "after choosing work");
  assert.notEqual(noProbe, start);
  assert.throws(() =>
    assert.match(
      noProbe,
      /codebyben-threads.*read-only capability check.*before choosing solo or delegated work/,
    ),
  );
});

test("verification tries a trusted available equivalent runner without bypassing restrictions", () => {
  assert.match(
    change,
    /wrapper or package-manager command is unavailable.*declared script.*available runtime/,
  );
  assert.match(change, /equivalent entry point.*same checks.*working directory.*permissions/);
  assert.match(change, /retain the wrapper failure.*actual command.*scope/);
  assert.match(change, /execution is denied.*unverified.*permitted narrower check/);
  assert.match(change, /Report the wider gap/);
  assert.match(change, /Only a completed passing result on this version earns a pass/);
});

test("intent boundary controls observe user gestures and persisted state", () => {
  assert.match(change, /Intent boundary.*opening.*canceling.*no mutation/);
  assert.match(change, /explicit submit.*current actor.*item/);
  assert.match(change, /invalid raw input.*before normalization/);
  assert.match(change, /Actor change.*cancellation.*invalidate stale/);
  assert.match(change, /current effect and permissions.*still-valid control/);
});

test("task completion is distinct from worker termination and requires current proof", () => {
  assert.match(handoff, /planned.*working.*blocked.*review.*done/);
  assert.match(handoff, /done.*current acceptance proof/);
  assert.match(handoff, /edits exist.*missing required check.*blocked/);
  assert.match(handoff, /Worker.*complete.*not task completion/);
  assert.match(handoff, /Release HOLD/);
  const uncheckedDone = handoff.replace(
    "`done` requires current acceptance proof",
    "`done` may be reported before required tests",
  );
  assert.notEqual(uncheckedDone, handoff);
  assert.throws(() => assert.match(uncheckedDone, /done.*current acceptance proof/));
});

test("different worker and run handles fit the existing private ledger, not extra schema keys", () => {
  assert.match(dispatch, /operation-specific handle in the existing attempt `id`/);
  assert.match(dispatch, /additional verified nonsecret.*private evidence text; add no keys/);
  assert.match(dispatch, /exact handle each callable operation expects/);
  assert.match(dispatch, /same worker only after host-confirmed child identity/);
  assert.match(dispatch, /redact both for transfers outside the originating host/);
});
