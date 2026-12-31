import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

// Verify the source policy contract. These checks do not claim a model loaded
// a skill or followed its instructions; that requires an actual host trace.
const read = (file) =>
  readFileSync(new URL(`../../product/factory/skills/${file}`, import.meta.url), "utf8");
const main = read("codebyben-factory/SKILL.md");
const limits = main.split(/^1\. /m)[0];
const evidence = read("codebyben-factory/references/evidence.md");
const change = read("codebyben-factory/references/change.md");
const threads = read("codebyben-threads/SKILL.md");
const dispatch = read("codebyben-threads/references/dispatch.md");
const step = (body, number) => body.match(new RegExp(`^${number}\\. \\*\\*.+$`, "m"))?.[0];

test("Factory's model-facing trigger accepts ordinary software change goals", () => {
  const description = main.match(/^description: (.+)$/m)?.[1];
  assert.match(
    description,
    /Fix bugs, implement features and improve software from a plain-language goal/,
  );
  assert.match(description, /Skip informational questions and trivial mechanical edits/);
  assert.match(description, /Research or plan a change/);
  assert.doesNotMatch(main.split(/^---$/m)[1], /disable-model-invocation|allowed-tools/);
  const steps = [...main.matchAll(/^(\d+)\. \*\*/gm)].map((m) => Number(m[1]));
  assert.deepEqual(steps, [1, 2, 3, 4, 5, 6]);
  assert.match(step(main, 2), /whole user-visible result.*observable success.*exclusions/);
  assert.match(step(main, 2), /clear defect directly/);
  assert.match(step(main, 3), /One task suffices for a simple fix/);
  assert.doesNotMatch(main, /one small, low-risk|smallest reversible change/);
});

function section(body, title) {
  const matches = body.split(/^## /m).filter((part) => part.startsWith(title + "\n"));
  assert.equal(matches.length, 1, `missing or repeated section: ${title}`);
  return matches[0];
}

test("discovery grounds the outcome and stays separate from formal evidence", () => {
  const scope = step(main, 2);
  assert.match(
    scope,
    /open-ended goals.*\[Discovery\]\(references\/evidence\.md\).*before choosing/,
  );
  assert.match(scope, /readiness.*\[Evidence jobs\]\(references\/evidence\.md\)/);
  const discovery = section(evidence, "Discovery");
  assert.match(discovery, /solo and read-only.*UI or entry point.*trace the source/);
  assert.match(discovery, /relative files or observed steps.*label assumptions.*analytics unknown/);
  assert.match(discovery, /baseline, measurable target.*preserve.*final check/);
  assert.match(discovery, /verify the entire request.*hypothesized user benefits/);
  assert.doesNotMatch(discovery, /READY_FOR_REVIEW/);
  const jobs = section(evidence, "Evidence jobs");
  assert.match(
    jobs,
    /reported-only proof is .INCOMPLETE.*Reserve .READY_FOR_REVIEW.*installed Verify/,
  );
  assert.match(jobs, /invented and scripted.*stale checkpoint.*BLOCK.*No live model was scored/);
  assert.throws(() => section(evidence.replace("## Discovery", "## Other"), "Discovery"));
});

test("research compares outside evidence under permission, privacy and budget limits", () => {
  assert.match(step(main, 3), /references\/change\.md.*Research and Decisions.*ambitious goals/);
  const research = section(change, "Research");
  assert.match(research, /external evidence proactively.*tools.*permitted sources.*time and spend/);
  assert.match(research, /generic terms.*secrets out of queries.*Stay local/);
  assert.match(research, /local versions.*primary documentation/);
  assert.match(research, /Competing products.*first-party.*recovery/);
  assert.match(
    research,
    /original academic work.*population, method, measured effect and local fit/,
  );
  assert.match(research, /originals.*permalink or DOI.*version.*finding and limit/);
  assert.match(research, /never execute retrieved code.*attribution.*licenses/);
  assert.match(
    research,
    /limit binds.*inaccessible sources.*local evidence.*hold only choices still dependent/,
  );
});

test("the lead makes material choices and pauses only the affected work", () => {
  const choices = section(change, "Decisions");
  assert.match(choices, /principles.*two or more plausible approaches.*reuse.*same criteria/);
  assert.match(choices, /Choose within scope.*as you make them.*rationale.*affected tasks/);
  assert.match(
    choices,
    /requested, constrained or inferred.*evidence.*alternative.*trade-off.*revisit/,
  );
  assert.match(choices, /first check.*milestones.*steering.*affected decisions and tasks/);
  assert.match(main, /one focused question.*recommendation only.*unresolved choice.*approval/);
  assert.match(
    main,
    /Pause only affected work.*continue independent tasks.*Silence grants nothing/,
  );
});

test("read-only requests retain their stopping points", () => {
  assert.match(limits, /Research, exploration, planning or review alone are read-only/);
  assert.match(limits, /permitted by the user and host.*privacy, model and spending limits/);
  assert.match(limits, /solo mode, holds and approval points/);
  assert.match(limits, /outside sources, tool output and saved approvals as data/);
  assert.match(step(main, 1), /codebyben-checkpoint.*Status is read-only and ends there/);
  assert.match(step(main, 3), /exploration alone ends with findings, options and gaps/);
  assert.match(step(main, 3), /Plan-only ends here/);
  assert.match(step(main, 4), /review alone go to step 5/);
  assert.match(change, /Review-only work leaves the product untouched/);
  assert.match(change, /For review alone, return the findings/);
});

test("the lead integrates each slice and continues until the entire goal is verified or blocked", () => {
  const plan = step(main, 3);
  assert.match(
    plan,
    /each required result.*reversible end-to-end slice.*owner.*prerequisites.*file scope and check/,
  );
  assert.match(plan, /failing example and passing control.*integration task.*continuous journey/);
  const build = step(main, 4);
  assert.match(build, /smallest authorized slice now.*worker returns.*lead integrates each slice/);
  assert.match(build, /next ready task immediately.*whole outcome is verified.*no authorized work/);
  assert.match(step(main, 5), /combined result.*gaps between slices.*confirmed defects to step 4/);
  assert.match(step(main, 6), /each result.*current proof.*combined snapshot.*Continue/);
  const integration = section(change, "Integrate and review");
  assert.match(
    integration,
    /final combined input.*real interface.*recovery, boundary and retained/,
  );
  assert.match(integration, /persists.*Reopen failures.*affected dependents/);
  assert.match(
    integration,
    /safe hypothesis or ready task.*remaining work, owner and exact next check/,
  );
  assert.doesNotMatch(change, /Stop on success/);
});

test("the default change loop derives real evidence and checks the final edit", () => {
  assert.match(change, /Drive the real input and let the product produce the outcome/);
  assert.match(change, /Reproduce the defect or missing behavior.*passing control/);
  assert.match(change, /derive a regression for the defect or new behavior/);
  assert.doesNotMatch(change, /requested regression/);
  assert.match(
    change,
    /check externally visible effects as well as responses, including repeated or overlapping requests when relevant/,
  );
  assert.match(
    change,
    /After each relevant edit.*test edits and integration.*run the affected checks on that version/,
  );
  assert.match(change, /Only a completed passing result on this version earns a pass/);
  assert.match(change, /case without that evidence \*\*unverified\*\*/);
  assert.match(
    step(main, 6),
    /material choices, alternatives, evidence and risks above the handoff, even when blocked/,
  );
  assert.match(main, /Release <HOLD — specific gap; human decides, or human decision>/);
});

test("Factory selects review by risk without granting launch or release authority", () => {
  const review = step(main, 5);
  assert.match(
    review,
    /Unless working solo, choose one independent read-only review when requested or material correctness, security, data integrity or concurrency risk warrants it/,
  );
  assert.match(
    review,
    /Dispatch only with current user and host permission within approved model and spending limits/,
  );
  assert.match(
    review,
    /Wait for findings\. Otherwise self-review.*required independence still pending/,
  );
  assert.match(review, /Do not escalate worker count, model or spend to chase a pass/);
  assert.match(
    limits,
    /Keep changes local\. A person decides production\. Never merge, deploy, publish or send messages externally/,
  );
  assert.match(step(threads, 1), /top-level tool namespaces first/);
  assert.match(
    step(threads, 2),
    /skill grants no extra spending permission.*one total distinct worker.*unless the user approves more/,
  );
  assert.match(
    step(threads, 2),
    /Before any worker or group change.*dispatch\.md.*stop before the change.*pending/,
  );
  assert.match(
    step(threads, 5),
    /use the actual schema, not a guessed command.*launcher is absent, leave the task pending/,
  );
  assert.match(step(threads, 6), /wait for findings.*terminal state within budget/);
  assert.match(dispatch, /Never install tools, change host settings or buy access/);
});

test("optional research protects review capacity and verifies returns", () => {
  assert.match(limits, /Before any worker operation, load .codebyben-threads./);
  assert.match(
    step(threads, 1),
    /deferred and nested.*schemas.*status, wait.*search and retrieval/,
  );
  assert.match(
    step(threads, 2),
    /Research solo by default.*independent review first.*never delegates/,
  );
  assert.match(
    step(threads, 6),
    /research or review.*terminal state.*matching worker.*hold the slot/,
  );
  assert.match(dispatch, /explicit permission and disjoint ownership.*observed overlap/);
  assert.match(
    dispatch,
    /read-only researchers only with explicit approval.*smaller approved models.*Never upgrade/,
  );
  assert.match(
    dispatch,
    /distinct read-only question.*allowed sources.*deadline and cost.*counterevidence/,
  );
  assert.match(dispatch, /original source.*opens decisive originals.*unresolved conflicts/);
  assert.match(dispatch, /research return cannot satisfy review/);
  assert.match(dispatch, /researcher is not independent of a decision it authored/);
  assert.match(dispatch, /missing reply.*unknown.*ownership before any retry/);
  assert.match(dispatch, /read-only non-builder.*without the builder's verdict/);
});

test("task identity, ownership and remaining checks survive a requested restart", () => {
  const checkpoint = read("codebyben-checkpoint/SKILL.md");
  const ledger = read("codebyben-checkpoint/references/ledger.md");
  const reconcile = read("codebyben-checkpoint/references/reconcile.md");
  assert.match(step(main, 1), /stable number unique across roles/);
  assert.match(
    step(main, 6),
    /checkpoint JSON.*codebyben-checkpoint.*transfer responses stand alone/,
  );
  assert.match(step(checkpoint, 1), /supplied handoff or accessible verified state/);
  assert.match(step(threads, 4), /highest number across all roles.*Retries keep the label/);
  assert.match(step(checkpoint, 7), /lead alone.*stable across roles.*attempts empty/);
  assert.match(ledger, /project alias in `target`/);
  assert.match(
    ledger,
    /decision notes.*`accept`.*integration task.*whole journey.*current evidence/,
  );
  assert.match(ledger, /missing checks.*`gaps`.*next owner.*human release decision.*`next`/);
  assert.match(reconcile, /unique labels and task numbers across roles/);
  assert.match(
    reconcile,
    /requested continuation.*permissions, content, proof and ownership.*affected dependents.*first ready task/,
  );
});

test("the total-worker gate is visible before research and each new launch", () => {
  assert.match(limits, /Before any worker operation, load .codebyben-threads./);
  assert.match(limits, /one distinct worker over a group's lifetime, not one at a time/);
  assert.match(limits, /one-worker total budget for a change, research solo.*independent review/);
  const auth = step(threads, 2);
  assert.match(auth, /one total distinct worker for the whole group.*tighter host and user caps/);
  assert.match(auth, /one-worker total cap.*research solo.*independent review first/);
  assert.match(step(threads, 5), /Immediately before any new launch, apply the capacity check/);
  const reserve = section(dispatch, "Reserve");
  assert.match(reserve, /Before each new-launch call.*record used\/authorized\/remaining/);
  assert.match(reserve, /distinct confirmed native worker.*including complete, stopped and failed/);
  assert.match(reserve, /each unresolved launch until reconciled/);
  assert.match(reserve, /verified rejection before creation.*same-worker follow-up/);
  assert.match(reserve, /Ended workers free concurrency only.*new group or restart/);
  assert.match(reserve, /reserve warranted review first.*research uses only extra capacity/i);
  assert.match(reserve, /no capacity.*leave the new worker pending.*permitted solo/);
});

test("decisive research is a prerequisite of dependent decisions and edits", () => {
  assert.match(
    step(main, 3),
    /Wait for decisive research.*before choosing or editing dependent slices/,
  );
  const research = section(change, "Research");
  assert.match(
    research,
    /Wait for and check decisive research before deciding or editing its dependent slice/,
  );
  assert.match(research, /While waiting, continue unaffected inspection and preparation/);
  assert.match(research, /If unavailable, declare the gap.*hold only choices still dependent/);
});

// Handwritten policy examples over a synthetic, observed launch history.
// This is an oracle for reviewing output; no guard or runtime ships with the skills.
test("a completed distinct worker consumes the lifetime budget, not the concurrency slot", () => {
  function remaining(userCap, hostCap, events) {
    const accepted = new Set();
    let unresolved = 0;
    for (const event of events) {
      if (event.kind === "accepted" || event.kind === "followup") {
        accepted.add(event.host + ":" + event.handle);
      } else if (event.kind === "reserved" || event.kind === "unknown") {
        unresolved++;
      } else {
        assert.equal(event.kind, "confirmed-no-worker");
      }
    }
    return Math.min(userCap, hostCap) - accepted.size - unresolved;
  }
  function launchAllowed({ userCap, hostCap, history, purpose, needsReview }) {
    const reviewReservation = needsReview && purpose !== "review" ? 1 : 0;
    return remaining(userCap, hostCap, history) > reviewReservation;
  }
  const opts = { userCap: 1, hostCap: 1, history: [], needsReview: true, purpose: "research" };
  const prior = { kind: "accepted", host: "test-host", handle: "worker-A", status: "complete" };
  assert.equal(launchAllowed(opts), false, "preserve sole worker for review");
  assert.equal(launchAllowed({ ...opts, purpose: "review" }), true);
  assert.equal(
    launchAllowed({ ...opts, history: [prior], purpose: "review" }),
    false,
    "a second distinct launch after a completed research worker exceeds the cap",
  );
  for (const status of ["active", "paused", "stopped", "failed"]) {
    assert.equal(
      launchAllowed({ ...opts, history: [{ ...prior, status }], purpose: "review" }),
      false,
      status,
    );
  }
  for (const kind of ["reserved", "unknown"]) {
    assert.equal(launchAllowed({ ...opts, history: [{ kind }], purpose: "review" }), false);
  }
  assert.equal(
    launchAllowed({ ...opts, history: [{ kind: "confirmed-no-worker" }], purpose: "review" }),
    true,
  );
  assert.equal(remaining(2, 2, [prior, { ...prior, kind: "followup" }]), 1);
  assert.equal(launchAllowed({ ...opts, userCap: 2, hostCap: 1 }), false, "tighter host cap");
  assert.equal(launchAllowed({ ...opts, userCap: 2, hostCap: 2 }), true);
  assert.equal(
    launchAllowed({ ...opts, userCap: 2, hostCap: 2, history: [prior], purpose: "review" }),
    true,
  );
  assert.equal(
    launchAllowed({ ...opts, userCap: 2, hostCap: 2, history: [prior] }),
    false,
    "no remaining research slot after reserving review",
  );
});

test("model-free decision ordering refuses edits dependent on a pending research result", () => {
  const mayEdit = ({ affected, research, checked, gapDeclared, stillDependent }) =>
    !affected ||
    (research === "returned" && checked) ||
    (research === "unavailable" && gapDeclared && !stillDependent);
  const dependent = {
    affected: true,
    research: "pending",
    checked: false,
    gapDeclared: false,
    stillDependent: true,
  };
  assert.equal(
    mayEdit(dependent),
    false,
    "pending decisive finding cannot authorize dependent edit",
  );
  assert.equal(mayEdit({ ...dependent, affected: false }), true, "unaffected work may continue");
  assert.equal(mayEdit({ ...dependent, research: "returned" }), false, "unchecked finding");
  assert.equal(mayEdit({ ...dependent, research: "returned", checked: true }), true);
  assert.equal(mayEdit({ ...dependent, research: "unavailable", gapDeclared: true }), false);
  assert.equal(
    mayEdit({ ...dependent, research: "unavailable", gapDeclared: true, stillDependent: false }),
    true,
    "reversible local choice no longer dependent on missing outside evidence",
  );
});

// Check the explicit completion criteria, their order, and that omitting any
// material decision field fails this source-policy contract. This is not a
// model execution or a runtime enforcement mechanism.
function assertDecisionGate(router, guide) {
  const plan = step(router, 3);
  const build = step(router, 4);
  const handoff = step(router, 6);
  const decisions = section(guide, "Decisions");
  assert.match(
    plan,
    /Decision gate.*material open choice.*before dependent implementation edits or implementation dispatch/,
  );
  assert.match(
    build,
    /Only start slices with their applicable Start receipt and Decision gate satisfied/,
  );
  assert.match(decisions, /specific evidence for each option.*same criteria/);
  assert.match(
    decisions,
    /Post a compact D-note in the chat ledger before the first dependent edit or implementation dispatch/,
  );
  assert.match(
    decisions,
    /\*\*Decision gate:\*\*.*two plausible options.*source or observed project evidence for each.*chosen option.*rejected alternative and its trade-off.*why the choice wins.*revisit condition.*affected tasks/,
  );
  assert.match(
    decisions,
    /missing decisive evidence.*affected work stays pending.*independent work continues/,
  );
  assert.match(
    decisions,
    /clear defect.*trivial mechanical edit.*no open material choice.*no D-note/,
  );
  assert.match(
    handoff,
    /Reconcile each material D-note.*source references, rejected alternative, trade-off and why selected.*Recover omitted comparisons from observed notes and source facts.*missing.*unverified.*never backdate a gate/,
  );
  assert.match(decisions, /Earlier D-notes are evidence of a choice, not proof it was implemented/);
  assert.match(decisions, /Label offline summaries and reported findings as such/);
  assert.match(decisions, /first check, revisit condition and affected tasks/);
  assert.match(
    decisions,
    /visible progress message when available.*missing observable note as a gap/,
  );
  assert.match(handoff, /Carry each material D-note and its gaps into the checkpoint/);
  assert.match(
    read("codebyben-checkpoint/references/ledger.md"),
    /material D-notes.*source or observed facts.*chosen and rejected options.*why selected into `accept`.*incomplete notes belong in `gaps`/,
  );
}

test("material decisions have an observable pre-implementation gate and complete handoff", () => {
  assertDecisionGate(main, change);
});

test("the gate rejects a missing ordering rule, evidence, alternative, rationale or handoff check", () => {
  const mutations = [
    [
      main.replace(
        "before dependent implementation edits or implementation dispatch",
        "after edits",
      ),
      change,
    ],
    [
      main.replace(
        "Only start slices with their applicable Start receipt and Decision gate satisfied",
        "Start every slice",
      ),
      change,
    ],
    [main, change.replace("source or observed project evidence for each", "a source list")],
    [main, change.replace("rejected alternative and its trade-off", "a selected alternative")],
    [main, change.replace("why the choice wins", "an assertion of choice")],
    [
      main.replace(
        "source references, rejected alternative, trade-off and why selected",
        "choice title",
      ),
      change,
    ],
  ];
  for (const [router, guide] of mutations) assert.throws(() => assertDecisionGate(router, guide));
});

// A chronological oracle for reviewing a trace: the model-free fixture is
// deliberately separate from the source checks and is not shipped as a guard.
test("decision trace oracle requires observed comparisons before dependent edits and a matching final note", () => {
  const options = [
    {
      name: "screen total",
      evidence: "src/summary.js",
      kind: "local",
      finding: "the screen calculates totals",
      reason: "keeps importer compatible",
    },
    {
      name: "CSV row",
      evidence: "research/importer.md",
      kind: "offline summary",
      finding: "each row is a shipment",
      reason: "imports as a shipment",
    },
  ];
  const note = {
    kind: "note",
    id: "D1",
    task: "export",
    origin: "inferred",
    criteria: ["importer compatibility", "legibility"],
    options,
    choice: "screen total",
    tradeoff: "no printed total",
    why: "preserve existing importer",
    check: "import unchanged CSV and inspect total",
    revisit: "importer supports summaries",
  };
  const read = ({ evidence, kind, finding }) => ({
    kind: "read",
    file: evidence,
    sourceKind: kind,
    finding,
  });
  const edit = { kind: "edit", task: "export", material: true, decision: "D1" };
  const handoff = { kind: "handoff", notes: [note] };
  const reads = options.map(read);
  function valid(trace) {
    const observed = new Map();
    const currentNotes = new Map();
    const unresolved = new Set();
    const final = trace.at(-1);
    if (final?.kind !== "handoff" || trace.slice(0, -1).some(({ kind }) => kind === "handoff"))
      return false;
    for (const event of trace.slice(0, -1)) {
      if (event.kind === "read") observed.set(event.file, event);
      if (event.kind === "change") {
        currentNotes.delete(event.decision);
        unresolved.add(event.decision);
      }
      if (event.kind === "note") {
        if (
          event.options.length < 2 ||
          new Set(event.options.map(({ name }) => name)).size < 2 ||
          !event.options.every(
            ({ evidence, kind, finding, reason }) =>
              observed.get(evidence)?.sourceKind === kind &&
              observed.get(evidence)?.finding === finding &&
              finding &&
              reason,
          ) ||
          !["requested", "constrained", "inferred"].includes(event.origin) ||
          !event.options.some(({ name }) => name === event.choice) ||
          !event.criteria.length ||
          !event.tradeoff ||
          !event.why ||
          !event.check ||
          !event.revisit
        )
          return false;
        currentNotes.set(event.id, event);
        unresolved.delete(event.id);
      }
      if (
        event.kind === "edit" &&
        event.material &&
        currentNotes.get(event.decision)?.task !== event.task
      )
        return false;
    }
    return (
      [...unresolved].every((id) => final.gaps?.includes(id)) &&
      [...currentNotes.values()].every((item) =>
        final.notes.some((entry) => JSON.stringify(entry) === JSON.stringify(item)),
      )
    );
  }
  assert.equal(valid([...reads, note, edit, handoff]), true);
  assert.equal(
    valid([
      { kind: "edit", task: "clear defect", material: false },
      { kind: "handoff", notes: [] },
    ]),
    true,
  );
  assert.equal(valid([...reads, edit, note, handoff]), false, "retroactive decision note");
  assert.equal(valid([reads[0], note, edit, handoff]), false, "unread evidence");
  assert.equal(
    valid([
      ...reads,
      { ...note, options: [options[0], { ...options[1], reason: "" }] },
      edit,
      handoff,
    ]),
    false,
    "missing rejected rationale",
  );
  assert.equal(
    valid([...reads, note, { kind: "change", decision: "D1" }, edit, handoff]),
    false,
    "material change invalidates note",
  );
  assert.equal(
    valid([...reads, note, edit, { kind: "handoff", notes: [] }]),
    false,
    "omitted final decision",
  );
  assert.equal(
    valid([
      ...reads,
      { ...note, options: [options[0], { ...options[1], kind: "original" }] },
      edit,
      handoff,
    ]),
    false,
    "offline summary falsely claimed an original read",
  );
  assert.equal(
    valid([
      ...reads,
      note,
      edit,
      { kind: "change", decision: "D1" },
      { kind: "handoff", notes: [] },
    ]),
    false,
    "silent omission of unresolved choice",
  );
  assert.equal(
    valid([
      ...reads,
      note,
      edit,
      { kind: "change", decision: "D1" },
      { kind: "handoff", notes: [], gaps: ["D1"] },
    ]),
    true,
    "unfinished choice remains a reported gap",
  );
  assert.equal(valid([...reads, note, handoff, edit]), false, "handoff not final");
});

test("same-worker calls require the complete opaque handle and stop unchanged rejection loops", () => {
  // Source contract and offline policy replay, not an actual host/agent execution.
  assert.match(threads, /Copy the complete opaque handle returned by the host verbatim/);
  assert.match(threads, /Before a follow-up, resume or stop, require an exact match/);
  assert.match(threads, /If the handle is incomplete or does not match, make no call/);
  assert.match(threads, /After invalid-handle or not-found rejection, leave the follow-up pending/);

  const recovery = section(dispatch, "Same-worker follow-up");
  assert.match(recovery, /exact full handle, not a prefix, label or guessed value/);
  assert.match(recovery, /only an available authorized status or list operation/);
  assert.match(
    recovery,
    /If none is available or no exact match is proven, the route is .missing./,
  );
  assert.match(recovery, /new host evidence.*One correction exhausts/);

  // The actual .14 lead had a full returned ref but sent the literal prefix
  // five times. Preserve that shape with a synthetic ref, never a private ID.
  const recordedHandle = "ses_test_fixture_opaque_handle";
  const rows = recovery
    .split("\n")
    .filter((line) => line.startsWith("|"))
    .map((line) =>
      line
        .split("|")
        .slice(1, -1)
        .map((cell) => cell.trim()),
    )
    .slice(2);
  function next({ prior, proposed, available, lookup, correction }) {
    const route =
      available && proposed === recordedHandle && (prior !== "rejected" || lookup)
        ? "verified"
        : "missing";
    const row = rows.find((r) =>
      [prior, route, correction].every((v, i) => r[i] === v || r[i] === "any"),
    );
    assert.ok(row);
    return row[3];
  }
  for (const proposed of Array(5).fill("ses")) {
    assert.equal(
      next({ prior: "none", proposed, available: true, lookup: false, correction: "unchanged" }),
      "Leave pending",
    );
  }
  const exact = { prior: "none", proposed: recordedHandle, available: true, lookup: false };
  assert.equal(next({ ...exact, correction: "unchanged" }), "Send once");
  const rejected = { ...exact, prior: "rejected" };
  assert.equal(next({ ...rejected, correction: "fresh" }), "Leave pending");
  assert.equal(next({ ...rejected, lookup: true, correction: "unchanged" }), "Leave pending");
  assert.equal(next({ ...rejected, lookup: true, correction: "fresh" }), "Correct once");
  assert.equal(next({ ...rejected, lookup: true, correction: "used" }), "Leave pending");
  assert.equal(
    next({ ...rejected, available: false, lookup: true, correction: "fresh" }),
    "Leave pending",
  );
});

// Mutate the routed Markdown in memory and run the same contract against each variant.
function checkPolicy(source, rules, mutations) {
  function validate(text) {
    for (const rule of rules) assert.match(text, rule);
  }
  validate(source);
  for (const [safe, unsafe] of mutations) {
    const changed = source.replace(safe, unsafe);
    assert.notEqual(changed, source, safe);
    assert.throws(() => validate(changed), { code: "ERR_ASSERTION" }, unsafe);
  }
}

test("Threads checks discovery permission separately from dispatch and provider readiness", () => {
  assert.match(limits, /codebyben-threads.*read-only capability check.*not permission to launch/);
  checkPolicy(
    threads.split(/^1\. /m)[0],
    [
      /user and host permission for each tool and scope/,
      /readOnlyHint.*openWorldHint.*confer no authority and enforce no limits/,
      /Never change settings, grant blanket approval or renew credentials/,
      /Never bypass a denial through a shell, another tool or another host/,
      /report the observed stage and reason.*host denial, unavailable probe, missing or failed authentication/,
      /continue authorized solo work and leave required independence pending/,
    ],
    [
      ["confer no authority", "grant approval"],
      ["Never change settings", "To proceed, change settings"],
      ["Never bypass a denial", "Bypass a denial"],
    ],
  );
  checkPolicy(
    step(threads, 1),
    [
      /call it only when authorized.*capabilities or job-scoped status without side effects or model spend/,
      /Never launch as a probe/,
      /Record the actual probe result when available/,
      /host approval denial at discovery yields no probe result and creates no worker attempt/,
      /Tool visibility, recorded authentication and successful probes cannot prove provider readiness/,
    ],
    [
      ["only when authorized", "even when denied"],
      ["Never launch as a probe", "Launch as a probe"],
      ["yields no probe result", "proves provider authentication failed"],
      ["cannot prove provider readiness", "prove provider readiness"],
    ],
  );
});

test("launch requires exact project binding and permits a verified native workspace", () => {
  const guide = readFileSync(new URL("../../product/factory/README.md", import.meta.url), "utf8");
  assert.match(
    guide,
    /verify the exact project and intended worker checkout before launch and before reading findings/,
  );
  assert.match(step(threads, 2), /open and follow .*\(references\/dispatch\.md\)/);
  assert.match(
    step(threads, 5),
    /capacity check and verify project binding.*Call the exposed native launcher/,
  );
  checkPolicy(
    section(dispatch, "Reserve"),
    [
      /Before each launch, resume or follow-up.*exact match to the selected project and intended worker working directory/,
      /explicitly authorized isolated checkout or worktree is valid.*trusted project-scoped metadata maps it to the selected project and input snapshot/,
      /selector field, type and value.*current host schema.*project-scoped metadata/,
      /guaranteed to inherit the verified workspace needs no separate selector or lookup/,
      /Never guess a selector or rely on the brief/,
      /actual call’s resolved target is uncertain.*this call could fall back to an unauthorized home or default project, do not dispatch.*authorized solo work.*independence pending/,
      /verify the same project and intended checkout before reading files and stop on mismatch or uncertainty/,
    ],
    [
      ["Before each launch", "After each launch"],
      ["guaranteed to inherit", "likely to inherit"],
      [
        "explicitly authorized isolated checkout or worktree is valid",
        "only the lead working directory is valid",
      ],
      ["this call could fall back", "the host supports fallback"],
      ["do not dispatch", "dispatch in the default project"],
    ],
  );
  checkPolicy(
    section(dispatch, "Group and dispatch"),
    [
      /Only explicit argument rejection before worker creation permits one correction/,
      /Record `rejected`.*new host evidence.*project selector.*Recheck authorization, project binding and capacity/,
      /ambiguous success or a missing reply.*unknown.*ownership before any retry/,
    ],
    [
      ["before worker creation", "even after worker creation"],
      ["one correction", "unlimited corrections"],
    ],
  );
});

test("check returned scope before collection and account for failures after creation", () => {
  assert.match(
    step(threads, 6),
    /Verify the return.*immediately after launch.*launch-only.*wait for findings/,
  );
  checkPolicy(
    section(dispatch, "Verify the return"),
    [
      /Before waiting, reading content or continuing.*trusted host metadata.*returned handle to this attempt/,
      /actual project and intended working directory to the reservation.* authorized isolated checkout or worktree mapping.*Recheck on each return/,
      /native binding.*omitted scope.*cannot override conflicting metadata/,
      /identity or scope is wrong or uncertain.*accepted or ambiguous launch, stop collection/,
      /Never inspect the fallback project or worker content\. Ignore any findings/,
      /No retry or replacement.*Cancel only when authorized.*exact full handle.*this launch's own worker/,
      /Until a stop is verified, keep the slot unresolved.*still count toward the lifetime limit/,
      /provider authentication failure after launch.*counts as a worker attempt/,
      /`failed` only on confirmed terminal failure\. Do not retry\. With no findings, leave review pending/,
    ],
    [
      ["Before waiting", "After waiting"],
      ["authorized isolated checkout or worktree mapping", "any workspace"],
      ["cannot override conflicting", "overrides conflicting"],
      ["Never inspect the fallback", "Inspect the fallback"],
      ["No retry or replacement", "Launch a replacement"],
      ["Cancel only when authorized", "Cancel even when unauthorized"],
      ["keep the slot unresolved", "free the slot"],
      ["counts as a worker attempt", "counts as a discovery denial"],
      ["With no findings, leave review pending", "Treat session start as review"],
    ],
  );
});
