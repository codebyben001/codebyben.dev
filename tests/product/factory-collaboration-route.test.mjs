import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

// Source-contract regression, not a live skill activation or collaboration claim.
const read = (file) =>
  readFileSync(new URL(`../../product/factory/${file}`, import.meta.url), "utf8");
const skill = read("skills/codebyben-threads/SKILL.md");
const dispatch = read("skills/codebyben-threads/references/dispatch.md");
const factory = read("skills/codebyben-factory/SKILL.md");
const guide = read("README.md");
const step = (body, number) => body.match(new RegExp(`^${number}\\. \\*\\*.+$`, "m"))?.[0];

function checkRouteContract(threads, reference, main, userGuide) {
  assert.match(step(threads, 1), /actual callable schemas.*harness, provider and model selection/);
  assert.match(
    step(threads, 2),
    /When cross-harness work is requested or an approved alternative has a concrete benefit.*compare.*verified route/,
  );
  assert.match(
    step(threads, 2),
    /Choose the verified route that meets the required collaboration predicates within those limits/,
  );
  assert.match(
    step(threads, 2),
    /prefer the current provider and model when no approved alternative improves the role/,
  );
  assert.match(step(threads, 2), /one total distinct worker.*job-wide cap/);
  const authorize = step(threads, 2);
  assert.ok(
    authorize.indexOf("open and follow [dispatch and return]") <
      authorize.indexOf(
        "Choose the verified route that meets the required collaboration predicates",
      ),
    "read the route contract before choosing",
  );
  assert.match(
    authorize,
    /Before any worker or group change or collaboration route choice.*open and follow/,
  );
  assert.match(
    reference,
    /project binding alone does not establish read, write or credential isolation/,
  );
  assert.match(reference, /If the necessary scope cannot be verified, keep the assignment pending/);
  assert.match(reference, /same-harness dispatch.*lead-launched worker.*same effective harness/);
  assert.match(
    reference,
    /cross-harness dispatch.*lead-launched worker.*distinct execution.*different effective harness.*matches the lead’s explicit target selection.*observed permitted invocation and its target selector/,
  );
  assert.match(reference, /operator handoff.*operator transfers.*no agent launch/);
  assert.match(reference, /Different providers or models alone do not prove different harnesses/);
  assert.match(
    reference,
    /Host auto-routing to another harness is observed routing, not agent selection/,
  );
  assert.match(
    reference,
    /falls back to the same harness, report same-harness dispatch.*route mismatch/,
  );
  assert.match(
    reference,
    /Missing effective harness identity means unknown, not same or different/,
  );
  assert.match(
    reference,
    /Claim agent-selected cross-harness collaboration only after matched invocation.*distinct execution.*actual selected target.*scoped returned evidence.*without the return, report dispatch only/,
  );
  const verifiedReturn = reference.split("## Verify the return")[1];
  assert.match(
    verifiedReturn,
    /Claim agent-selected cross-harness collaboration[^\n]*without the return, report dispatch only\. A mismatched, stale, contradictory or unverified returned snapshot or artifact is no verified return: report dispatch only, not completed collaboration, even when release is already on HOLD\. Match the returned scope and snapshot before integration\./,
  );
  assert.match(
    reference,
    /Record the intended route separately from the effective route, selection actor, actual lead and worker harnesses, provider and model when observed, operation, nonsecret target selector and transport.*existing evidence fields/,
  );
  assert.match(
    reference,
    /If a required collaboration predicate is unverified.*name that gap.*no invented worker attempt/,
  );
  assert.match(
    reference,
    /Independent review:.*independent authorized non-builder.*same current input.*scoped returned evidence.*verify locally/,
  );
  assert.match(step(main, 6), /Report the observed collaboration route from the threads guide/);
  const route = reference
    .split("**Collaboration route.**")[1]
    ?.split("Before each new-launch call")[0];
  assert.match(route, /For a returned operator handoff, use checkpoint reconciliation/);
  assert.match(
    route,
    /Transfer without a verified return is not review evidence; accept a verified independent review result even if the separately required agent-selected route is unmet, and HOLD only that route gap/,
  );
  assert.doesNotMatch(
    reference.split("## Verify the return")[1],
    /Required collaboration predicates/,
  );
  assert.match(
    step(main, 6),
    /Apply only the required collaboration predicates.*unmet required predicate.*Release HOLD/,
  );
  assert.match(userGuide, /A different provider or model alone is not cross-harness collaboration/);
  assert.match(
    route,
    /Different-harness review:.*Independent review.*verified different effective harness.*named destination if required/,
  );
  assert.match(
    route,
    /Host auto-routing or operator handoff can satisfy this predicate.*does not require agent selection/,
  );
  assert.match(
    route,
    /Agent-selected cross-harness dispatch:.*requires.*explicit lead selection.*observed invocation.*matching effective target.*scoped return/,
  );
  assert.match(route, /Host auto-routing and operator handoff cannot satisfy this predicate/);
  assert.match(
    route,
    /Do not hold release for a missing agent selection.*only an independent or different-harness review is required/,
  );
  assert.match(
    userGuide,
    /Different-harness review does not require agent selection unless you ask for it/,
  );
}

test("collaboration route is discovered, selected and reported without weakening authority", () => {
  checkRouteContract(skill, dispatch, factory, guide);
});

test("contract rejects mode conflation, unchecked scope and missing handoff evidence", () => {
  for (const [label, invalid] of [
    [
      "no route discovery",
      skill.replace("harness, provider and model selection", "model selection"),
    ],
    [
      "no route selection",
      skill.replace("When cross-harness work is requested", "When work is requested"),
    ],
    [
      "required route not selected",
      skill.replace(
        "Choose the verified route that meets the required collaboration predicates",
        "Consider a route",
      ),
    ],
    [
      "missing pre-choice guide",
      skill.replace("or collaboration route choice, open and follow", "open and follow"),
    ],
  ]) {
    assert.notEqual(invalid, skill, label);
    assert.throws(() => checkRouteContract(invalid, dispatch, factory, guide), label);
  }
  for (const [label, phrase] of [
    [
      "unchecked access",
      "project binding alone does not establish read, write or credential isolation",
    ],
    ["provider confusion", "Different providers or models alone do not prove different harnesses"],
    ["operator conflation", "operator handoff"],
    ["missing route receipt", "Record the intended route separately from the effective route"],
    [
      "implicit auto-routing selection",
      "Host auto-routing to another harness is observed routing, not agent selection",
    ],
    ["unverified target selection", "matches the lead’s explicit target selection"],
    ["unverified invocation", "observed permitted invocation and its target selector"],
    ["fallback conflation", "falls back to the same harness, report same-harness dispatch"],
    [
      "unknown harness conflation",
      "Missing effective harness identity means unknown, not same or different",
    ],
    ["premature collaboration claim", "without the return, report dispatch only"],
    [
      "unverified returned evidence falsely upgrades the collaboration claim on HOLD",
      "A mismatched, stale, contradictory or unverified returned snapshot or artifact is no verified return: report dispatch only, not completed collaboration, even when release is already on HOLD.",
    ],
    [
      "missing return scope and snapshot match",
      "Match the returned scope and snapshot before integration.",
    ],
    [
      "missing operator reconciliation",
      "For a returned operator handoff, use checkpoint reconciliation",
    ],
    ["agent-selection ambiguity", "Claim agent-selected cross-harness collaboration"],
    ["unverified manual review", "same current input"],
    [
      "verified result lost on route gap",
      "accept a verified independent review result even if the separately required agent-selected route is unmet",
    ],
    ["distinct harness not required", "verified different effective harness"],
    [
      "automatic route excluded from review",
      "Host auto-routing or operator handoff can satisfy this predicate",
    ],
    ["explicit selection not required", "explicit lead selection"],
    [
      "manual route conflated with selection",
      "Host auto-routing and operator handoff cannot satisfy this predicate",
    ],
    ["unnecessary selection hold", "Do not hold release for a missing agent selection"],
  ]) {
    const invalid = dispatch.replace(phrase, "[removed]");
    assert.notEqual(invalid, dispatch, label);
    assert.throws(() => checkRouteContract(skill, invalid, factory, guide), label);
  }
  const invalidHandoff = factory.replace(
    "Report the observed collaboration route",
    "Report the review",
  );
  assert.notEqual(invalidHandoff, factory);
  assert.throws(() => checkRouteContract(skill, dispatch, invalidHandoff, guide));
  const invalidRelease = factory.replace("use Release HOLD for that gap", "report readiness");
  assert.notEqual(invalidRelease, factory);
  assert.throws(() => checkRouteContract(skill, dispatch, invalidRelease, guide));
});
