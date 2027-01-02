import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (file) => readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
const skill = (file) => read(`product/factory/skills/${file}`);
const factory = skill("codebyben-factory/SKILL.md");
const change = skill("codebyben-factory/references/change.md");
const threads = skill("codebyben-threads/SKILL.md");
const ledger = skill("codebyben-checkpoint/references/ledger.md");
const reconcile = skill("codebyben-checkpoint/references/reconcile.md");
const step = (body, number) => body.match(new RegExp(`^${number}\\. \\*\\*.+$`, "m"))?.[0];

test("bind a change and continuation to the requested active product before edits or setup", () => {
  assert.match(step(factory, 1), /complete the Start receipt before edits or environment setup/);
  assert.match(factory, /Start receipt.*Target gate.*active target/);
  assert.match(change, /\*\*Target gate\.\*\*.*user-selected project.*active product entry point/);
  assert.match(change, /build, launch, test or release configuration/);
  assert.match(change, /legacy, examples and generated outputs/);
  assert.match(change, /uncertain.*read-only inspection.*hold affected edits and resource setup/);
  assert.match(change, /Record the target.*evidence.*current snapshot/);
  assert.match(
    change,
    /Recheck the target and required user\/host permission before resource-heavy setup/,
  );
  assert.match(reconcile, /Revalidate.*active target.*before affected edits or setup/);
  assert.match(ledger, /active target.*capability check.*evidence/);

  // Offline policy replay of a wrong-workspace or wrong-entrypoint choice,
  // not a claim that a model detected these cases.
  function target({ project, requestedTarget, evidence, authorizedSetup }) {
    if (!project || !requestedTarget || !evidence) return "inspect only";
    return authorizedSetup ? "matched; setup permitted" : "matched; edits only";
  }
  assert.equal(
    target({ project: false, requestedTarget: true, evidence: true, authorizedSetup: true }),
    "inspect only",
  );
  assert.equal(
    target({ project: true, requestedTarget: false, evidence: true, authorizedSetup: true }),
    "inspect only",
  );
  assert.equal(
    target({ project: true, requestedTarget: true, evidence: false, authorizedSetup: true }),
    "inspect only",
  );
  assert.equal(
    target({ project: true, requestedTarget: true, evidence: true, authorizedSetup: false }),
    "matched; edits only",
  );
});

test("project discovery stays inside selected and explicitly authorized read scope", () => {
  assert.match(
    factory,
    /Confine reads to relevant files in the selected project and explicitly authorized external references/,
  );
  assert.match(
    factory,
    /Do not inspect unrelated home or project files, private records or unrelated memory/,
  );
  assert.match(
    change,
    /Keep inspection within this project and explicitly authorized external references/,
  );
  // Model-free scope policy controls, not evidence that Markdown enforces a sandbox.
  const allowed = ({ relevantSelectedFile, authorizedExternal, unrelatedOrPrivate }) =>
    !unrelatedOrPrivate && (relevantSelectedFile || authorizedExternal);
  assert.equal(
    allowed({ relevantSelectedFile: true, authorizedExternal: false, unrelatedOrPrivate: false }),
    true,
  );
  assert.equal(
    allowed({ relevantSelectedFile: false, authorizedExternal: true, unrelatedOrPrivate: false }),
    true,
  );
  assert.equal(
    allowed({ relevantSelectedFile: false, authorizedExternal: false, unrelatedOrPrivate: false }),
    false,
  );
  assert.equal(
    allowed({ relevantSelectedFile: false, authorizedExternal: false, unrelatedOrPrivate: true }),
    false,
  );
});

test("nontrivial goals discover actual orchestration capability before planning assignments", () => {
  assert.match(
    factory,
    /Start receipt.*ambitious, multi-slice or material-risk.*requested independent review.*codebyben-threads.*read-only capability check.*before choosing solo or delegated work/,
  );
  assert.match(factory, /actual observed operation.*denial.*unknown.*not permission to launch/);
  assert.match(step(threads, 1), /top-level tool namespaces first/);
  assert.match(step(threads, 1), /nested catalog.*omit native collaboration tools/);
  assert.match(step(threads, 1), /actual callable schemas.*launch.*wait.*follow-up/);
  assert.match(step(threads, 1), /capability check ends here/);
  assert.match(step(threads, 1), /observed schema or denial.*incomplete discovery remains unknown/);
  assert.match(step(factory, 5), /Dispatch only with current user and host permission/);
  assert.match(factory, /Default to one distinct worker over a group's lifetime/);
  assert.match(
    factory,
    /Keep changes local\. A person decides production\. Never merge, deploy, publish or send messages externally/,
  );
  // Discovery without dispatch authority remains read-only. Unknown does not
  // prove absence, and a callable tool alone never authorizes extra spend.
  const next = ({ discovered, callable, authorized, value }) =>
    !discovered ? "check" : callable && authorized && value ? "consider worker" : "solo or pending";
  assert.equal(next({ discovered: false, callable: true, authorized: true, value: true }), "check");
  assert.equal(
    next({ discovered: true, callable: true, authorized: false, value: true }),
    "solo or pending",
  );
  assert.equal(
    next({ discovered: true, callable: false, authorized: true, value: true }),
    "solo or pending",
  );
  assert.equal(
    next({ discovered: true, callable: true, authorized: true, value: false }),
    "solo or pending",
  );
});

test("stateful proof checks replay after invalidation against current effect and response", () => {
  assert.match(change, /Replay a previously successful action after an intervening invalidation/);
  assert.match(change, /response.*current effect.*permissions/);
  assert.match(change, /still-valid control/);
  // Example derived from an observed synthetic failure: an old action says
  // success despite its access having been removed. No runtime/model here.
  const proof = ({ responseSuccess, currentEffect, expectedSuccess, expectedEffect, observed }) =>
    !observed
      ? "missing"
      : responseSuccess === expectedSuccess && currentEffect === expectedEffect
        ? "pass"
        : "fail";
  assert.equal(
    proof({
      responseSuccess: true,
      currentEffect: false,
      expectedSuccess: false,
      expectedEffect: false,
      observed: true,
    }),
    "fail",
  );
  assert.equal(
    proof({
      responseSuccess: false,
      currentEffect: false,
      expectedSuccess: false,
      expectedEffect: false,
      observed: true,
    }),
    "pass",
  );
  assert.equal(
    proof({
      responseSuccess: true,
      currentEffect: true,
      expectedSuccess: true,
      expectedEffect: true,
      observed: true,
    }),
    "pass",
  );
  assert.equal(
    proof({
      responseSuccess: false,
      currentEffect: false,
      expectedSuccess: false,
      expectedEffect: false,
      observed: false,
    }),
    "missing",
  );
});

test("optional project activation covers vague changes without claiming universal skill selection", () => {
  const guide = read("product/factory/README.md");
  const page = read("catalog/public/factory-kit.html");
  const preference =
    "For software changes or vague improvement goals, load and follow codebyben-factory first unless the task is a trivial mechanical edit or I ask otherwise.";
  assert.match(
    guide,
    /If you want Factory by default, add this line once to your existing project instructions/,
  );
  assert.match(
    page,
    /<summary>Use Factory by default<\/summary>\s*<p id="factory-activation">Add this line once to your existing project instructions/,
  );
  assert.match(factory, /Skip informational questions and trivial mechanical edits/);
  assert.match(preference, /unless the task is a trivial mechanical edit/);
  for (const body of [guide, page]) {
    assert.ok(body.includes(preference));
    assert.match(body, /Installation alone does not guarantee activation/);
    assert.ok(body.includes("npx skills add codebyben.dev"));
    assert.ok(body.includes("$codebyben-factory"));
    assert.ok(body.includes("/codebyben-factory"));
    assert.ok(body.includes("@codebyben-factory"));
  }
});
