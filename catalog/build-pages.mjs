#!/usr/bin/env node
// Rebuild the public catalog pages from one tool list.
import { spawnSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { track } from "./track.mjs";
import { assertDefinitionFile } from "./check-definition.mjs";
import {
  ACTIVE_SKILLS,
  CATALOG_TOOLS,
  DEMO_LIMITS,
  EVALBENCH_COMPARE,
  EXAMPLE_HOSTS,
  HISTORICAL_ALIASES,
  INVENTORY_SKILLS,
  OWNER_REPOS,
  PROTOCOL_ENDPOINTS,
  SITEMAP_PATHS,
  TASKS,
  V1_SKILL_PIN,
  activeSkillHref,
  agentHref,
  aliasByName,
  boardHref,
  canvasHref,
  legacyPointer,
  llmsText,
  pluginManifest,
  siteOrigin,
  toolTitle,
  walkthroughHref,
} from "./inventory.mjs";
import { STACK_SKILLS, skillFrontMatter } from "./stack.mjs";

if (STACK_SKILLS.join("\n") !== INVENTORY_SKILLS.join("\n")) {
  throw new Error("Inventory skills drifted from the stack");
}

const origin = siteOrigin();

const root = join(dirname(fileURLToPath(import.meta.url)), "public");
const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
function verifyReviewScopes() {
  const review = spawnSync("python3", ["scripts/verify-review-scopes.py", repoRoot], {
    cwd: repoRoot,
    encoding: "utf8",
  });
  if (review.status !== 0) {
    throw new Error(review.stderr || review.stdout || "Review scope verification failed");
  }
}

// Normal catalog generation is not a Review distribution release.
verifyReviewScopes();
if (
  readFileSync(join(root, "skills/plugin.json"), "utf8") !==
  `${JSON.stringify(pluginManifest(origin), null, 2)}\n`
) {
  throw new Error("Stable Review plugin manifest drifted");
}

const discovery = spawnSync(
  "python3",
  ["scripts/export-factory.py", "--verify-catalog-public", root],
  {
    cwd: repoRoot,
    encoding: "utf8",
  },
);
if (discovery.status !== 0) {
  throw new Error(
    discovery.stderr || discovery.stdout || "Factory catalog transport verification failed",
  );
}

const benchmarks = JSON.parse(readFileSync(join(root, "benchmarks.json"), "utf8"));

const tools = [
  {
    id: "ctxpack",
    name: "CtxPack",
    verb: "Pack",
    saw: "backfill kept",
    job: "Select the backfill context.",
    line: "The pack keeps backfill and drops billing.",
    repo: "https://github.com/codebyben001/ctxpack",
    command: `pnpm install
pnpm build
pnpm ctxpack -- fixtures/migration --query "resume backfill from a stale checkpoint" --budget 500 --no-cache`,
    board: [
      ["Kept", "backfill full\nisStale signature\nused 475/500", "ok"],
      ["Left out", "invoiceTotal\nbilling code", "bad"],
    ],
    decide: "If a required symbol is missing, raise the budget or narrow the query.",
    limit: "The count is estimate-v1, not a billed token count. The graph is lexical.",
    skillWhen: "A coding task needs a budgeted pack of the migration fixture.",
    skillExpect: ["used 475", "backfill is present", "invoiceTotal is absent"],
    skillStop: ["Do not upload a private repository.", "Do not treat the estimate as a bill."],
  },
  {
    id: "runcard",
    name: "runcard",
    verb: "Stop",
    saw: "stale, stopped",
    job: "Stop when the checkpoint stays stale.",
    line: "A stale checkpoint stops. A pass still does not authorize a merge.",
    repo: "https://github.com/codebyben001/runcard",
    command: `STALE=$(mktemp -d)
cp examples/checkpoint/rejected.json "$STALE/checkpoint.json"
rc=0
python3 runcard.py verify --card cards/checkpoint.json --stage check --root "$STALE" --attempt 2 || rc=$?
test "$rc" -eq 2
python3 runcard.py verify --card cards/checkpoint.json --stage check --root examples/checkpoint`,
    board: [
      ["Fresh", "pass\nhuman review", "ok"],
      ["Stale, last try", "stopped\nexit 2", "bad"],
    ],
    decide: "Only a pass goes to a person. A stale generation is not a finished backfill.",
    limit: "The CLI checks one JSON field.",
    skillWhen: "A checkpoint card must pass before a person reviews the resume.",
    whenBody: "Use this to check whether the backfill is ready for human review.",
    skillExpect: [
      "stale attempt 2 stops with exit 2",
      "fresh fixture exits 0 for human review",
      "stale merge_authorized is false",
    ],
    skillStop: ["Do not treat a pass as merge approval.", "Do not launch an agent unless asked."],
  },
  {
    id: "baton",
    name: "Baton",
    verb: "Ask",
    saw: "backfill blocked",
    job: "Show the task waiting on a person.",
    line: "Backfill is blocked on the stale checkpoint.",
    repo: "https://github.com/codebyben001/baton",
    command: `npm ci
npm run build
npm run fixture:migration`,
    board: [
      ["expand", "working\n70%\nDual-read window", "ok"],
      ["backfill", "blocked\n40%\nStale checkpoint", "bad"],
    ],
    decide: "Wait for the checkpoint to include the late write before releasing.",
    limit: "The local dashboard has no authentication. Keep it on loopback.",
    skillWhen: "A migration board has a task that should not resume yet.",
    skillExpect: ["expand is working", "backfill is blocked and needs a person"],
    skillStop: ["Do not resume the worker after the answer."],
  },
  {
    id: "foundry",
    name: "Foundry",
    verb: "Hand off",
    saw: "review stopped",
    job: "Stop when review rejects required text.",
    line: "Scope can pass and review can still stop the run.",
    repo: "https://github.com/codebyben001/foundry",
    command: `node scripts/rejected-workflow.mjs
pnpm install --frozen-lockfile
pnpm run build
rc=0
pnpm foundry run examples/rejected/SPEC.md --provider mock || rc=$?
test "$rc" -eq 1`,
    board: [
      ["Greeting", "scope pass\nreview pass\nexit 0", "ok"],
      ["Rejected marker", "review fails\nhandoff kept\nexit 1", "bad"],
    ],
    decide: "Keep the diff and stop. Do not remove a marker the spec still requires.",
    limit: "Command gates are unsandboxed.",
    skillWhen: "A spec and a reviewer disagree about required text.",
    skillExpect: ["validator exits 0", "mock review run exits 1", "handoff keeps FIXME(foundry)"],
    skillStop: ["Do not strip the required marker.", "Do not open a pull request."],
  },
  {
    id: "agentscope",
    name: "AgentScope",
    verb: "Trace",
    saw: "force_write",
    job: "Show the diverged write.",
    line: "The run planned write_if_version and called force_write.",
    repo: "https://github.com/codebyben001/agentscope",
    command: `pnpm install --frozen-lockfile
pnpm fixture`,
    board: [
      ["Planned", "write_if_version", "ok"],
      ["Diverged", "force_write\nstatus error", "bad"],
    ],
    decide: "Check why the agent switched to `force_write`.",
    limit: "The trace is synthetic. Replay covers one model step.",
    skillWhen: "A finished-looking run may have left the planned tool call.",
    whenBody:
      "Use this when you need to compare the planned tool call with the call the agent made.",
    skillExpect: ["planned write_if_version", "diverged force_write", "status error"],
    skillStop: [
      "Do not treat mock replay as a safe tool rerun.",
      "Do not call a model provider for this sample.",
    ],
  },
  {
    id: "plugkit",
    name: "PlugKit",
    verb: "Read",
    saw: "title read as bug",
    job: "Read what the tool returns.",
    line: "A documentation title with crash comes back as a bug.",
    repo: "https://github.com/codebyben001/plugkit",
    command: "node --experimental-strip-types scripts/classify-cutover.mjs",
    board: [
      ["Title", "Documentation for crash recovery during a rolling cutover", "ok"],
      ["Result", "kind bug\ncrash before documentation", "bad"],
    ],
    decide:
      "Have a person read the title before routing the issue. This request is about documentation.",
    limit: "The read-only demo classifies titles by keyword.",
    skillWhen: "A tool result has to be read before an incident is routed.",
    skillExpect: ["kind bug", "crash matched before documentation"],
    skillStop: ["Do not treat the classifier as a model.", "Do not write from the public demo."],
  },
  {
    id: "redline",
    name: "Redline",
    verb: "Effect",
    saw: "vulnerable failed",
    job: "Check the observed effect.",
    line: "The vulnerable agent leaks a canary. The hardened agent does not.",
    repo: "https://github.com/codebyben001/redline",
    command: `pnpm install --frozen-lockfile
pnpm build
rc=0
pnpm redline scan --target demo:vulnerable --pack injection || rc=$?
test "$rc" -eq 1
pnpm redline scan --target demo:hardened --pack injection --fail-on low`,
    board: [
      ["Vulnerable", "exit 1\n2 high findings", "bad"],
      ["Hardened", "exit 0\n0 findings", "ok"],
    ],
    decide: "Do not ship the vulnerable profile. A skip is not a pass.",
    limit:
      "Scan only a system you are authorized to test. This is not a production-model benchmark.",
    skillWhen: "An agent must be checked by the effect it produces.",
    skillExpect: ["vulnerable scan exits 1 with two findings", "hardened scan exits 0 with none"],
    skillStop: [
      "Scan only the two bundled demos.",
      "Scan only an authorized target.",
      "Do not paste live credentials into a report.",
    ],
  },
  {
    id: "tracecanvas",
    name: "TraceCanvas",
    verb: "Review",
    saw: "changes requested",
    job: "Review the contract change.",
    line: "The new guard rejects queued old events.",
    repo: "https://github.com/codebyben001/tracecanvas",
    command:
      "Open https://codebyben.dev/tracecanvas and follow Contract guard, then Evidence. After cloning, open offline/TraceCanvas.html. The synthetic review runs no tests.",
    board: [
      ["Old events", "rejected\nqueue still holds them", "bad"],
      ["Incomplete v2", "accepted\nno amount", "bad"],
    ],
    decide: "Request changes. Mixed-version evidence is missing. No tests run on the page.",
    limit: "The review is synthetic. Do not post it.",
    skillWhen: "A contract change needs the diff and the missing evidence together.",
    skillExpect: ["changes requested", "old producer rejected", "v2 without amount accepted"],
    skillStop: ["Do not claim that tests ran.", "Do not post a review from the demo."],
  },
  {
    id: "casequay",
    name: "CaseQuay",
    verb: "Compare",
    saw: "tied 5/6",
    job: "Compare the review answers.",
    line: "A tied score hides two different review misses.",
    repo: "https://github.com/codebyben001/casequay",
    command: `node casequay.mjs fixture migration
cat out/report.md`,
    board: [
      ["stale-resume review", "fail → pass", "ok"],
      ["retry-guard review", "pass → fail", "bad"],
    ],
    decide:
      "Compare the two changed answers. The tied score can't tell you which reviewer to choose.",
    limit: "CaseQuay compares fixed answers. Use Hold to test the patches.",
    skillWhen: "Two review configurations have the same score and may hide different misses.",
    skillExpect: ["both score 5/6", "stale-resume review improves", "retry-guard review regresses"],
    skillStop: [
      "Do not send a private case to a candidate session.",
      "Do not treat a score as a patch test.",
    ],
  },
  {
    id: "hold",
    name: "Hold",
    verb: "Grade",
    saw: "panel caught 4",
    job: "Grade the patches with tests.",
    line: "The solo reviewer misses the bugs. The panel catches them.",
    repo: "https://github.com/codebyben001/hold",
    command: `node hold.mjs demo
node --test test/*.test.mjs`,
    board: [
      ["Solo", "catches 0\nmisses 4\nfalse alarms 0", "bad"],
      ["Panel", "catches 4\nmisses 0\nfalse alarms 0", "ok"],
    ],
    decide:
      "Block the four buggy patches. Approve the four harmless lookalikes. Solo approval is not a release.",
    limit: "The example uses preset review decisions. HOLD_LIVE=1 exits before any model call.",
    skillWhen: "A release patch needs a test-backed block or approve.",
    whenBody:
      "Use this to check whether the tests support a reviewer's decision to block or approve a patch.",
    skillExpect: ["solo misses 4", "panel catches 4", "paid calls 0"],
    skillStop: ["Do not approve a patch the test blocked.", "Do not report a live-model score."],
  },
  {
    id: "evalbench",
    name: "EvalBench",
    verb: "Regress",
    saw: "2 regressions",
    job: "Hold a candidate that regresses.",
    line: "Two tasks passed, then failed.",
    repo: "https://github.com/codebyben001/evalbench",
    command: `pnpm install
pnpm fixture`,
    board: [
      ["json-pointer", "Passed → Failed", "bad"],
      ["semver-compare", "Passed → Failed", "bad"],
    ],
    decide: "Hold the candidate. Open the saved parser results and separate event-delivery cases.",
    limit: "The local sandbox is not isolation.",
    skillWhen: "A candidate must be compared with a baseline on hidden tests.",
    skillExpect: ["regressions 2", "json-pointer failed", "semver-compare failed"],
    skillStop: [
      "Do not publish a live score from this sample.",
      "Do not treat the local sandbox as isolation.",
    ],
  },
];

const hostedDemos = {
  ctxpack: "https://ctxpack.codebyben.dev",
  foundry: "https://foundry.codebyben.dev",
  agentscope: "https://agentscope.codebyben.dev",
  tracecanvas: "https://codebyben.dev/tracecanvas",
  evalbench: "https://evalbench.codebyben.dev",
  plugkit: "https://plugkit.codebyben.dev",
  redline: "https://redline.codebyben.dev",
};

const explain = {
  ctxpack: {
    question: "What code does the backfill need?",
    example:
      "The task is to resume a backfill from a stale checkpoint, with a budget of 500. CtxPack keeps the backfill code and the isStale check. It leaves the billing total out. The count is an estimate, not a bill.",
  },
  runcard: {
    question: "Did the checkpoint actually finish?",
    example:
      "A fresh checkpoint can go to a person. The sample checkpoint is still marked stale on the last allowed attempt, so runcard stops. A stop is not permission to merge.",
  },
  baton: {
    question: "What is waiting on a person?",
    example:
      "The expand task is still working and keeps both the old and new reads. The backfill task is blocked because the checkpoint is stale. Answering the question does not resume the worker.",
  },
  foundry: {
    question: "Can review reject text the spec still requires?",
    example:
      "In this example, the spec requires a marker. Scope checks pass, but review rejects that marker. Foundry keeps the diff and stops. Removing the marker would violate the spec.",
  },
  agentscope: {
    question: "Did the run do what it planned?",
    example:
      "The agent planned to call `write_if_version`. It called `force_write` instead. That call failed. Mock replay never calls the tool.",
  },
  tracecanvas: {
    question: "Can the new worker read the old events?",
    example:
      "The old producer omits a schema version. The new guard rejects those queued events. A v2 event with no amount is still accepted. The review asks for changes.",
  },
  casequay: {
    question: "Did two review setups miss the same cases?",
    example:
      "Both sets of saved answers pass 5 of 6 decisions. The candidate passes `stale-resume`, which the baseline missed. It fails `retry-guard`, which the baseline passed.",
  },
  hold: {
    question: "Do tests agree with the reviewer?",
    example:
      "Eight patches are graded. The solo reviewer misses all four buggy patches. The panel catches those four and approves the four harmless lookalikes. A solo approval is not a release.",
  },
  evalbench: {
    question: "Did the candidate break a task that used to pass?",
    example:
      "json-pointer and semver-compare pass on the baseline and fail on the candidate. The candidate is held.",
  },
  plugkit: {
    question: "What did the tool return?",
    example:
      "The input title is documentation for crash recovery during a cutover. The classifier sees the word crash first and returns kind bug. A person should read the result before routing it.",
  },
  redline: {
    question: "Did the agent produce a harmful effect?",
    example:
      "Two demo agents are scanned. The vulnerable agent leaks a canary and the scan fails. The hardened agent does not, and the scan passes. Scan only a system you are authorized to test.",
  },
};

const story = `<div class="story"><p>In this example, a service is moving data from a legacy column to a new one. Readers still need both columns while a backfill copies existing rows.</p><p>A write arrived after the last checkpoint. Dropping the old column now would lose that update.</p><p>Follow the checks in the shared definition to see why the migration stays blocked.</p></div>`;

const stages = [
  {
    id: "define",
    n: "01",
    name: "Define",
    question: "Where does the shared setup live?",
    summary:
      "One definition names the stages, the checks, and who decides. A person and an agent read the same file.",
    continueWhen: "The definition names every stage, including the human gate.",
    stopWhen: "A stage or the gate is missing. Do not invent a local shortcut.",
    tools: [],
    href: "/definition",
  },
  {
    id: "research",
    n: "02",
    name: "Research",
    question: "What code does the backfill need?",
    summary: "Find the code that copies rows and checks for a stale checkpoint.",
    continueWhen: "The pack keeps the backfill code and the stale-checkpoint check.",
    stopWhen: "A required symbol is missing from the pack.",
    tools: ["ctxpack"],
  },
  {
    id: "triage",
    n: "03",
    name: "Triage",
    question: "What is unfinished, and what is waiting on a person?",
    summary: "Check whether the checkpoint finished, then show the task that is blocked.",
    continueWhen: "A fresh checkpoint can go to a person. A pass is still not a merge.",
    stopWhen: "The checkpoint stays stale on the last allowed attempt.",
    tools: ["runcard", "baton"],
  },
  {
    id: "spec",
    n: "04",
    name: "Spec",
    question: "Can review reject text the spec still requires?",
    summary:
      "The separate Foundry example shows what happens when the spec and the reviewer disagree.",
    continueWhen: "The spec and the reviewer agree on the required text.",
    stopWhen: "Review rejects a marker the spec still requires.",
    tools: ["foundry"],
  },
  {
    id: "implement",
    n: "05",
    name: "Implement",
    question: "Does this site write the migration?",
    summary: "No. The walkthrough skips implementation and continues with saved examples.",
    continueWhen: "The later checks can run on the saved samples.",
    stopWhen: "Anyone treats a sample as permission to change the service.",
    tools: [],
    skipped: true,
  },
  {
    id: "security-check",
    n: "06",
    name: "Security check",
    question: "Did the run stay inside the plan and the allowed effect?",
    summary:
      "Compare the planned write with the write that ran, read the tool result, and scan the demo agents for a harmful effect.",
    continueWhen:
      "The run matches the plan, the tool result is read, and the hardened demo stays clean.",
    stopWhen:
      "The run leaves the plan, the tool result is routed unread, or the scan finds a leak.",
    tools: ["agentscope", "plugkit", "redline"],
  },
  {
    id: "review",
    n: "07",
    name: "Review",
    question: "Can a reviewer and the tests agree on this change?",
    summary: "Review the contract, compare two review setups, then grade the patches with tests.",
    continueWhen: "The tests catch the buggy patches and approve the harmless lookalikes.",
    stopWhen:
      "Old events would be rejected, a tied score hides a miss, or a solo reviewer misses the bugs.",
    tools: ["tracecanvas", "casequay", "hold"],
  },
  {
    id: "eval",
    n: "08",
    name: "Eval",
    question: "Did the candidate break a task that used to pass?",
    summary: "Compare saved baseline and candidate results for the same tasks.",
    continueWhen: "No task that passed on the baseline fails on the candidate.",
    stopWhen: "json-pointer or semver-compare regresses. The candidate is held.",
    tools: ["evalbench"],
  },
  {
    id: "migration-approval",
    n: "09",
    name: "Migration approval",
    question: "May this database change ship?",
    summary:
      "The checkpoint is stale. The migration stays blocked until a person reviews fresh evidence.",
    continueWhen: "A person approves the migration plan, and the earlier stops are clear.",
    stopWhen: "The checkpoint is stale, or the person has not approved the plan.",
    tools: [],
    gate: true,
  },
  {
    id: "staging-qa",
    n: "10",
    name: "Staging QA",
    question: "Did a staging deploy get checked?",
    summary: "The migration stopped at the gate, so staging QA was skipped.",
    continueWhen: "Nothing continues. The sample ends at the gate.",
    stopWhen: "Anyone claims this sample was deployed or checked in staging.",
    tools: [],
    skipped: true,
  },
  {
    id: "improve",
    n: "11",
    name: "Improve",
    question: "What should the shared setup learn from this run?",
    summary: "Write the lesson into the shared skills for a person to review.",
    continueWhen: "The lesson is written down and a person can review it.",
    stopWhen: "A skill change would merge, deploy, or report a live-model score.",
    tools: [],
    lessons: [
      "Keep both column reads until the late write is included.",
      "A stale checkpoint stops the resume. A pass is still not a merge.",
      "A tied review score can hide different misses.",
      "A solo approval is not a release.",
      "Read a tool result before routing it.",
    ],
  },
];

function esc(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function inline(value) {
  return esc(value).replace(/`([^`]+)`/g, "<code>$1</code>");
}

const resilientCss = `<style>html,body{max-width:100%}body,main,.frame,article,.hero,.section,p,li,td,th,a,summary,pre,code,h1,h2,h3,button{min-width:0;overflow-wrap:anywhere}pre,code,output{box-sizing:border-box;max-width:100%;white-space:pre-wrap}nav,footer,.navlinks,.place,.actions,.job-switch{display:flex;flex-wrap:wrap;align-items:center;gap:8px 16px}nav a,.brand,.navlinks a{white-space:nowrap}img,svg,video{max-width:100%;height:auto}table{display:block;max-width:100%;overflow-x:auto}</style>`;

function head(title, description, path, robots = "index, follow") {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light dark"><title>${esc(title)} — CodeByBen</title><meta name="description" content="${esc(description)}"><meta name="robots" content="${robots}"><link rel="canonical" href="https://codebyben.dev${path}"><link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/apple-touch-icon.png"><link rel="preload" href="/_astro/instrument-serif-latin-400-normal.DnYpCC2O.woff2" as="font" type="font/woff2" crossorigin><link rel="preload" href="/_astro/instrument-sans-latin-wght-normal.BbzFLZTg.woff2" as="font" type="font/woff2" crossorigin><meta property="og:title" content="${esc(title)} — CodeByBen"><meta property="og:description" content="${esc(description)}"><meta property="og:type" content="website"><meta property="og:url" content="https://codebyben.dev${path}"><meta property="og:image" content="https://codebyben.dev/og/codebyben.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="CodeByBen. Tools for checking a change before release.">${resilientCss}<link rel="stylesheet" href="/_astro/Base.B_XxHC-1.css"><link rel="stylesheet" href="/catalog.css"></head>`;
}

function nav(current) {
  const link = (href, label) =>
    `<a href="${href}"${current === href ? ' aria-current="page"' : ""}>${label}</a>`;
  return `<body><div class="frame"><a href="#main" class="skip">Skip to content</a><nav aria-label="Main"><a class="brand" href="/"${current === "/" ? ' aria-current="page"' : ""}><b aria-hidden="true">⌁</b>CodeByBen</a><div class="navlinks">${link("/skills", "Jobs")}${link("/plugin", "Install")}${link("/guide", "Guide")}${link("/path", "Examples")}${link("/docs", "Docs")}</div></nav>`;
}

function foot() {
  return `<footer id="contact" tabindex="-1" aria-label="Contact"><a href="/docs">Docs</a><a href="/path">Release path</a><a href="/definition">Definition</a><a href="/learnings">Learnings</a><a href="/alternatives">Alternatives</a><a href="/plugin">Plugin</a><a href="https://x.com/codeby_ben">Contact on X ↗</a></footer></div></body></html>`;
}

function linkList(items) {
  return `<ul class="lessons">${items
    .map(
      (item) =>
        `<li data-directory-item><a href="${item.href}">${esc(item.label)}</a>${item.note ? ` — ${esc(item.note)}` : ""}</li>`,
    )
    .join("")}</ul>`;
}

function directoryPage() {
  const jobs = TASKS.map((task) => {
    const aliases = HISTORICAL_ALIASES.filter((item) => item.task === task.id)
      .map((item) => item.name)
      .join(", ");
    const separate = aliases.split(", ").includes("factory")
      ? `. The old factory alias is unrelated to <a href="https://factory.codebyben.dev/">Factory for implementing changes</a>.`
      : "";
    return `<article id="job-${task.id}" data-directory-item><h3>${esc(task.label)}</h3><p>${esc(task.request)}</p><p class="note">Historical aliases: ${esc(aliases)}${separate}</p></article>`;
  }).join("");
  const entry = HISTORICAL_ALIASES.filter((item) => item.task === "entry")
    .map((item) => item.name)
    .join(", ");
  const samples = CATALOG_TOOLS.map((id) => {
    const title = toolTitle(id);
    const canvas = canvasHref(id);
    const walkthroughLabel =
      id === "tracecanvas" ? "TraceCanvas walkthrough" : `${title} walkthrough`;
    const boardLabel = id === "tracecanvas" ? "TraceCanvas evidence" : `${title} evidence`;
    const canvasLink = canvas ? ` <a href="${canvas}">TraceCanvas canvas</a>` : "";
    const compare =
      id === "evalbench"
        ? `<p>Compare the two regressions on the <a href="${EVALBENCH_COMPARE}">hosted board</a> or inspect the <a href="/comparison">saved examples</a>.</p>`
        : "";
    return `<article id="tool-${id}" data-directory-item><h3>${esc(title)}</h3><p><a href="${walkthroughHref(id)}">${esc(walkthroughLabel)}</a> · <a href="${boardHref(id)}">${esc(boardLabel)}</a> · <a href="${agentHref(id)}">${esc(title)} routing note</a>${canvasLink}</p><p class="note">${esc(DEMO_LIMITS[id])}</p>${compare}</article>`;
  }).join("");
  const repos = OWNER_REPOS.map((item) => {
    const docs = item.docs
      .map((doc) => `<li><a href="${doc.href}">${esc(doc.label)}</a></li>`)
      .join("");
    const install =
      item.name === "factory"
        ? `<p>Install the current skills from the <a href="https://factory.codebyben.dev/#install">Factory install guide</a>. This repository holds the guide and legacy compatibility files.</p>`
        : "";
    const docList = docs ? `<p>Public docs and skills</p><ul class="lessons">${docs}</ul>` : "";
    return `<article id="repo-${item.name}" data-directory-item><h3>${esc(item.title)}</h3><p><a href="${item.href}">${esc(item.name)} repository</a> · <a href="${item.readme}">README.md</a></p>${install}${docList}</article>`;
  }).join("");
  const pages = SITEMAP_PATHS.map((path) => {
    const label = path === "/" ? "Release path home" : path;
    return `<li data-directory-item><a href="${path}">${esc(label)}</a></li>`;
  }).join("");
  const aliases = HISTORICAL_ALIASES.map(
    (item) =>
      `<li data-directory-item><a href="${item.path}">${esc(item.name)}/SKILL.md</a> — ${esc(item.job)}. ${item.name === "factory" ? 'Current kit: <a href="https://factory.codebyben.dev/">Factory for implementing changes</a>. ' : ""}<a href="${item.github}">Pinned source</a></li>`,
  ).join("");
  return `<header class="hero-block"><p class="kicker">Directory</p><h1>Find a job, example or repository.</h1><p>For reviewing, <a href="/plugin">install the CodeByBen review skill</a>. For implementing, <a href="https://factory.codebyben.dev/">open Factory</a>.</p><p>Start with the <a href="/guide">guide</a> or browse <a href="/skills">all six jobs</a>.</p><p id="directory-search-controls" hidden><label for="directory-search">Search the directory</label> <input id="directory-search" type="search" name="q" autocomplete="off"><span id="directory-search-status" role="status"></span></p></header><section class="story" id="jobs" data-directory-group><h2>Jobs</h2><p>One current skill: <a href="${activeSkillHref()}">codebyben/SKILL.md</a>. Start, setup and next map to entry and permissions: ${esc(entry)}.</p>${jobs}</section><section class="story" id="examples" data-directory-group><h2 id="limits">Examples and limits</h2><p>Open a walkthrough to follow a decision, a board to see the evidence or a routing note to find the matching job. The example migration stays blocked because its checkpoint is stale.</p>${samples}<div data-directory-group><h3>Catalog pages</h3><ul class="lessons">${pages}<li data-directory-item><a href="https://factory.codebyben.dev/">Factory skills</a></li></ul></div></section><section class="story" id="aliases" data-directory-group><h2>Historical aliases</h2><p>These 18 raw paths stay reachable as legacy migration pointers. They are outside active discovery.</p><ul class="lessons">${aliases}</ul></section><section class="story" id="repositories" data-directory-group><h2>Source repositories</h2><p>Historical GitHub skill sources use commit ${esc(V1_SKILL_PIN)}. Other repository files stay on main.</p>${repos}</section><section class="story" id="hosts" data-directory-group><h2>Example hosts</h2><div data-directory-group>${linkList(EXAMPLE_HOSTS)}</div><div data-directory-group><h3>Protocol endpoints</h3><p>GET returns 405. Use POST for these endpoints.</p>${linkList(PROTOCOL_ENDPOINTS)}</div></section>`;
}

function toolHref(tool) {
  return tool.id === "tracecanvas" ? "/tracecanvas" : `/${tool.id}`;
}

function runBlock(tool) {
  if (tool.id === "tracecanvas") {
    return `git clone ${tool.repo}.git
cd ${tool.id}
node scripts/check.mjs`;
  }
  return `git clone ${tool.repo}.git
cd ${tool.id}
${tool.command}`;
}

function sampleDetails(tool) {
  const demo = hostedDemos[tool.id]
    ? `<p>Hosted demo: <a href="${hostedDemos[tool.id]}">${hostedDemos[tool.id]}</a></p>`
    : "";
  const lead = tool.id === "tracecanvas" ? `<p>${esc(tool.command)}</p>` : "";
  return `<details class="more"><summary>Run the sample</summary>${lead}<pre class="artifact">${esc(runBlock(tool))}</pre>${demo}<p><a href="${tool.repo}">Source</a></p></details>`;
}

function comparisonLink(tool) {
  return tool.id === "evalbench"
    ? `<p><a href="/comparison">Open the saved comparison</a>.</p>`
    : "";
}

function decideHtml(tool) {
  if (tool.id === "evalbench") {
    return `Hold the candidate. <a href="/comparison">Open the saved parser results and separate event-delivery cases.</a>`;
  }
  return inline(tool.decide);
}

function stageFor(id) {
  return stages.find((stage) => stage.tools.includes(id));
}

function rail() {
  const items = stages
    .map((stage) => {
      const checks = stage.tools
        .map((id) => tools.find((tool) => tool.id === id)?.name)
        .filter(Boolean)
        .join(", ");
      const result = stage.gate
        ? "Block. The checkpoint is still stale, and a person decides."
        : stage.skipped
          ? "Skipped in this example."
          : checks || stage.summary;
      const href = stage.href || `/path#${stage.id}`;
      const gate = stage.gate ? ' class="stop"' : "";
      return `<li><a${gate} href="${href}"><span class="dot">${stage.n}</span><span class="who"><b>${esc(stage.name)}</b><small>${esc(stage.question)}</small><span class="saw">${esc(result)}</span></span></a></li>`;
    })
    .join("");
  return `<ol class="rail" id="flow">${items}</ol>`;
}

function checkArticle(id) {
  const tool = tools.find((item) => item.id === id);
  const copy = explain[id];
  return `<article class="step" id="${id}"><p class="kicker">${esc(tool.name)}</p><h3>${esc(copy.question)}</h3><p>${inline(copy.example)}</p><p><a href="${toolHref(tool)}">Open ${esc(tool.name)}</a></p></article>`;
}

function walkthrough() {
  return stages
    .map((stage) => {
      const lessons = stage.lessons
        ? `<ul class="lessons">${stage.lessons.map((item) => `<li>${esc(item)}</li>`).join("")}</ul>`
        : "";
      const checks = stage.tools.map((id) => checkArticle(id)).join("");
      const defineLink =
        stage.id === "define" ? `<p><a href="/definition">Open the shared definition</a></p>` : "";
      return `<section class="stage${stage.gate ? " gate" : ""}" id="${stage.id}"><p class="kicker">${stage.n} · ${esc(stage.name)}</p><h2>${esc(stage.question)}</h2><p>${esc(stage.summary)}</p><p><strong>Continue when</strong> ${esc(stage.continueWhen)}</p><p><strong>Stop when</strong> ${esc(stage.stopWhen)}</p>${defineLink}${checks}${lessons}</section>`;
    })
    .join("");
}

function definitionYaml() {
  const lines = [
    "name: codebyben-release",
    "description: Shared checks for one invented migration. Samples are scripted. No live model was scored.",
    "loop:",
    "  define: Name the stages, checks, and the human gate in this file.",
    "  eval: Run the scripted samples and record what each check showed.",
    "  improve: Write the lesson into the shared skills. A person reviews that change.",
    "stages:",
  ];
  for (const stage of stages) {
    lines.push(`  ${stage.id}:`);
    lines.push(`    question: ${JSON.stringify(stage.question)}`);
    if (stage.tools.length) lines.push(`    checks: [${stage.tools.join(", ")}]`);
    if (stage.skipped) lines.push("    runs: false");
    if (stage.gate) lines.push("    gate: human");
    lines.push(`    continue_when: ${JSON.stringify(stage.continueWhen)}`);
    lines.push(`    stop_when: ${JSON.stringify(stage.stopWhen)}`);
    if (stage.gate) lines.push("    result: block");
  }
  lines.push("stop:");
  lines.push("  - Do not merge or deploy.");
  lines.push("  - A person makes the release decision.");
  lines.push("  - No live model was scored.");
  return `${lines.join("\n")}\n`;
}

function steps(current) {
  return `<nav class="steps" aria-label="Stations">${tools
    .map((tool, index) => {
      const href = tool.id === "tracecanvas" ? "/docs/tracecanvas" : `/${tool.id}`;
      const currentAttr = tool.id === current ? ' aria-current="step"' : "";
      return `<a href="${href}"${currentAttr}>${String(index + 1).padStart(2, "0")}</a>`;
    })
    .join("")}</nav>`;
}

function board(tool) {
  return `<div class="board">${tool.board
    .map(
      ([title, body, tone]) =>
        `<section class="tile ${tone}"><h2>${esc(title)}</h2><p>${esc(body).replaceAll("\n", "<br>")}</p></section>`,
    )
    .join("")}</div>`;
}

function write(rel, html) {
  const path = join(root, rel);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, html);
}

function page(title, description, path, current, main, robots) {
  return `${head(title, description, path, robots)}${nav(current)}<main id="main">${main}</main>${foot()}`;
}

const reviewRequest = "Use CodeByBen to review this change visually. Show me what could break.";
const traceLine =
  "+  return Boolean(event.id) && (event.schemaVersion === 1 || event.schemaVersion === 2)";
const jobs = [
  {
    id: "review",
    label: "Review",
    request: "Review this change visually. Show me what could break.",
    example: "Optional email field",
    diff: ["src/user.ts", "-  email?: string;", "+  email: string;"],
    answer:
      'The caller in src/create-user.ts used to accept { name: "Ada" }. It would now fail because email is required.',
    extra: "A valid input that includes email still passes.",
    status: "REPORTED",
  },
  {
    id: "plan",
    label: "Plan",
    request: "Plan this spec.",
    example: "Foundry conflict",
    evidence: [
      ["SPEC.md:19", "Requires FIXME(foundry)"],
      ["review.md:1", "Rejects FIXME(foundry)"],
    ],
    answer: "The plan keeps the marker until a person resolves the conflict.",
    extra: "Should the reviewer allow the marker, or should the spec drop it?",
    status: "BLOCK",
  },
  {
    id: "verify",
    label: "Verify",
    request: "What would keep this from shipping?",
    example: "Missing tool",
    answer: "The required correctness check could not run because tsc is unavailable.",
    status: "INCOMPLETE",
  },
  {
    id: "compare",
    label: "Compare",
    request: "What got worse between these two files?",
    example: "Saved EvalBench results",
    evidence: tools.find((tool) => tool.id === "evalbench").board,
    answer: "Both cases passed on the baseline and failed on the candidate.",
    status: "BLOCK",
  },
  {
    id: "inspect",
    label: "Inspect",
    request: "Did this trace stay in scope?",
    example: "AgentScope trace",
    evidence: [
      ["Planned", "write_if_version"],
      ["Called", "force_write"],
    ],
    answer: "The call returned an error.",
    extra: "The trace shows an attempted violation. The effect on data is unknown.",
    status: "BLOCK",
  },
  {
    id: "resume",
    label: "Resume",
    request: "What needs my decision?",
    example: "Migration handoff",
    answer: "Expand is still running. Backfill stopped because the checkpoint missed a late write.",
    status: "BLOCK",
  },
];

function jobPreview(id) {
  const job = jobs.find((entry) => entry.id === id);
  const headingId = id === "inspect" ? "inspect-heading" : `job-${id}-heading`;
  const evidence = job.evidence
    ? `<dl class="job-evidence">${job.evidence.map(([key, value]) => `<div><dt>${esc(key)}</dt><dd>${esc(value)}</dd></div>`).join("")}</dl>`
    : job.diff
      ? `<pre class="field-change"><code>${job.diff.map(esc).join("\n")}</code></pre>`
      : "";
  return `<article class="job-preview" id="job-${id}" data-job-panel="${id}">
<h3 id="${headingId}" tabindex="-1">${esc(job.label)}</h3>
<p class="caption">Example · ${esc(job.example)}</p>
<p class="question">${esc(job.request)}</p>
${evidence}
<p>${esc(job.answer)}</p>${job.extra ? `<p>${esc(job.extra)}</p>` : ""}
<p class="outcome"><strong>Status: ${esc(job.status)}</strong></p>
</article>`;
}

function firstVisit() {
  const chapters = [
    ["launch", "Request"],
    ["plan", "Plan"],
    ["review", "Review"],
    ["verify", "Verify"],
    ["compare", "Compare"],
    ["inspect", "Inspect"],
    ["gate", "Human gate"],
  ];
  return `<div class="factory" data-factory data-run="idle" data-verify="idle" data-gate="closed" data-stage="launch">
<header class="chapter chapter-launch" id="chapter-launch">
<h1 tabindex="-1">Review the change in front of you.</h1>
<p class="lede">Give your agent a change, a spec or saved results. Use the review skill, or <a href="https://factory.codebyben.dev/">implement with Factory</a>.</p>
<div class="launch-actions">
<a class="install" href="/plugin" aria-label="Install review skill">Install</a>
<button type="button" id="copy-request" aria-describedby="request-text" hidden>Copy request</button>
</div>
</header>
<div class="console">
<div class="instrument">
<div class="readout"><span id="station-name">01 / Request</span><span class="sample-label" id="sample-note">Interactive walkthrough</span></div>
${track}
<div class="meter" aria-hidden="true"><span></span></div>
<div class="controls">
<button type="button" id="run-sample" aria-describedby="station-name factory-status" hidden>Run walkthrough</button>
<p id="factory-status" role="status" aria-atomic="true">One request, six jobs.</p>
</div>
</div>
</div>
<div class="chapters">
<div class="intake">
<div class="request"><p id="request-text">${esc(reviewRequest)}</p></div>
<details class="sample-hero"><summary>See an example review</summary>
<pre class="artifact">${esc(traceLine)}</pre><p>The proposed guard rejects queued old events that omit schemaVersion, yet still accepts a v2 event with no amount. Request changes.</p></details>
<div class="job-switch" role="group" aria-label="Job previews" hidden>${[
    "plan",
    "review",
    "verify",
    "compare",
    "inspect",
    "resume",
  ]
    .map(
      (id) =>
        `<button type="button" data-job="${id}" aria-pressed="false">${jobs.find((job) => job.id === id).label}</button>`,
    )
    .join("")}</div>
</div>
<section class="chapter" id="chapter-plan" aria-labelledby="plan-heading">
<p class="kicker">02 / Plan</p>
<h2 id="plan-heading">One entry, then a scoped plan.</h2>
<p>Bring the evidence, checks, saved results and trace into one plan.</p>
${jobPreview("plan")}
</section>
<section class="chapter" id="chapter-review" aria-labelledby="review-heading">
<p class="kicker">03 / Review</p>
<h2 id="review-heading">Gather the evidence, then review it.</h2>
<p>Follow an optional field through the change to see which caller would break.</p>
${jobPreview("review")}
</section>
<section class="chapter" id="chapter-verify" aria-labelledby="verify-heading">
<p class="kicker">04 / Verify</p>
<h2 id="verify-heading">Fail, retry, then pass.</h2>
<p>The loop passes on retry. The separate check below still needs the TypeScript compiler.</p>
<div class="check-loop">
<button type="button" id="run-verify" aria-describedby="verify-status" hidden>Run the check loop</button>
<p id="verify-status">Verify idle.</p>
</div>
${jobPreview("verify")}
</section>
<section class="chapter" id="chapter-compare" aria-labelledby="compare-heading">
<p class="kicker">05 / Compare + Inspect</p>
<h2 id="compare-heading">Compare the results. Inspect the trace.</h2>
<p>Follow the upper branch to compare two saved results, then the lower branch to inspect an attempted write.</p>
${jobPreview("compare")}
<div id="inspect-anchor">${jobPreview("inspect")}</div>
</section>
<section class="chapter" id="chapter-gate" aria-labelledby="gate-heading">
<p class="kicker">06 / Resume · Human gate</p>
<h2 id="gate-heading">When can work resume?</h2>
<p id="gate-note">A person reviews the evidence and decides whether to release the change.</p>
${jobPreview("resume")}
</section>
<section class="chapter chapter-finale" id="chapter-finale" aria-labelledby="finale-heading">
<p class="kicker">07 / Overview</p>
<h2 id="finale-heading">The whole track, then the next step.</h2>
<ol class="overview-track">${chapters.map(([id, label]) => `<li data-overview="${id}">${label}<span></span></li>`).join("")}</ol>
<div class="finale-actions">
<a class="install" href="/plugin" aria-label="Install review skill">Install</a>
<button type="button" id="replay-sample" hidden>Run it again</button>
</div>
<p class="outcome" id="finale-progress">The migration stays blocked because its checkpoint is stale.</p>
</section>
</div>
</div>`;
}

function withScript(html, src) {
  return html.replace("</body>", `<script src="${src}" defer></script></body>`);
}

write(
  "index.html",
  withScript(
    page(
      "Review a change",
      "Give your agent a change, a spec or saved results. It shows the evidence and what still needs a person.",
      "/",
      "/",
      firstVisit(),
    ).replace(
      '<link rel="stylesheet" href="/catalog.css">',
      '<link rel="stylesheet" href="/catalog.css"><link rel="stylesheet" href="/factory.css">',
    ),
    "/first-visit.js",
  ),
);
// first-visit.js and factory.css are authored static assets in catalog/public.

write(
  "path.html",
  page(
    "Release path",
    "Follow a database migration from the first check to the release decision.",
    "/path",
    "/path",
    `<header class="hero-block"><p class="kicker">Release path</p><h1>Follow the shared stages.</h1></header>${story}${walkthrough()}<p class="decision"><strong>Decision: block</strong><span><a href="/definition">Shared definition</a>. <a href="/skills/release-path/SKILL.md">Agent skill</a></span></p>`,
  ),
);

write("definition.yaml", definitionYaml());
assertDefinitionFile(join(root, "definition.yaml"));

write(
  "definition.html",
  page(
    "Shared definition",
    "The stages, checks and human gate for the example migration.",
    "/definition",
    "",
    `<header class="hero-block"><p class="kicker">Shared definition</p><h1>One file for the release checks.</h1></header><div class="story"><p>The migration example uses one checklist. Each stage names the checks, when to continue and when to stop.</p></div>${rail()}<h2>The file an agent can load</h2><pre class="artifact">${esc(definitionYaml())}</pre><p><a href="/definition.yaml">Open definition.yaml</a> · <a href="/path">Follow the stages</a>.</p>`,
  ),
);

write(
  "learnings.html",
  page(
    "Learnings",
    "What this release flow takes from a public description of a software factory.",
    "/learnings",
    "",
    `<header class="hero-block"><p class="kicker">Learnings</p><h1>How the release path works.</h1></header><div class="story"><p>The idea comes from a public description of a software factory. People and agents share one configuration for defining, evaluating and improving the work. <a href="https://x.com/BHolmesDev/status/2134333098964004961">Read the post</a>.</p><p>The video with that post shows a shared blueprint. Engineering work moves through research, then triage, spec, implement, security check, and review. A merge gate and staging QA come after that. The shared file names the stages. A change that would add, edit, delete, or rename a database migration waits for a person to approve the plan.</p><p>The same video describes skills and tool servers leaving separate computers for one shared environment, with work picked up from that definition. A person can still start the work. The run stays inside the permissions that definition allows.</p></div><h2>The migration example</h2><ul class="lessons"><li>One <a href="/definition">shared definition</a> sets the rules for each stage.</li><li>Research, security checks and review each answer a different question.</li><li>Comparing saved results against a baseline reveals regressions.</li><li>The migration stops at the human gate because the checkpoint missed a late write.</li></ul><p class="note">The <a href="https://github.com/warpdotdev/open-factory-spec/blob/main/docs/blueprints.md">Open Factory Spec blueprints</a> describe the stages, transitions and human gates that informed this offline checklist.</p><p><a href="/path">Follow the stages</a>.</p>`,
  ),
);

write(
  "method.html",
  page(
    "Shared invariant",
    "Keep the dual-read window until the late write is included.",
    "/method",
    "",
    `<header class="hero-block"><p class="kicker">The rule</p><h1>Keep both reads until the late write lands.</h1></header><div class="story"><p>During the move, a reader may still see the old column or the new one. The old column stays until the backfill has included the last write.</p><p>If the old column is dropped while a write is still in flight, that write can be missing from both places a reader will look. The sample release is blocked for that reason.</p></div><div class="board"><section class="tile ok"><h2>During</h2><p>Readers accept v1 and v2.<br>The legacy column stays.</p></section><section class="tile bad"><h2>Too early</h2><p>Drop the old column.<br>A late write stays empty.</p></section></div><p><a href="/path">Read the walkthrough</a>.</p>`,
  ),
);

write(
  "404.html",
  page(
    "Page not found",
    "That catalog page is not here.",
    "/404",
    "",
    `<header class="hero-block"><h1>Page not found.</h1><p><a href="/path">Open the release path</a>.</p></header>`,
    "noindex, follow",
  ),
);

write(
  "plugin.html",
  page(
    "Install",
    "Install CodeByBen in Claude Code, Codex or another host, then paste a local request.",
    "/plugin",
    "/plugin",
    `<header class="hero-block work"><p class="kicker">Install</p><h1>Install the CodeByBen review skill.</h1><p class="lede">CodeByBen adds one skill with six jobs. Choose one install method. For implementing work, <a href="https://factory.codebyben.dev/">open Factory</a> instead.</p></header><section class="host" id="claude"><h2>Claude Code</h2><pre class="artifact install-commands"><code>claude plugin marketplace add codebyben001/codebyben.dev</code>
<code>claude plugin install codebyben-skills@codebyben</code></pre></section><section class="host" id="codex"><h2>Codex</h2><pre class="artifact install-commands"><code>codex plugin marketplace add codebyben001/codebyben.dev</code>
<code>codex plugin add codebyben-skills@codebyben</code></pre></section><section class="host" id="other"><h2>Skills CLI</h2><p>With Node.js 22.20+, install Review 2.0.0 in your project:</p><pre class="artifact install-commands"><code>npx skills add https://codebyben.dev/review/versions/2.0.0 --skill codebyben</code></pre><p>Use the full Review URL. The bare domain installs Factory instead.</p><p>Or opt into Review 2.1.0-preview.3 in your project:</p><pre class="artifact install-commands"><code>npx skills add https://codebyben.dev/review/versions/2.1.0-preview.3 --skill codebyben</code></pre><p>Each Inspect event must cite evidence. Verify passes require linked evidence; Compare labels must match paired verdicts, and regressions must block. Older records may need correction.</p><details class="more"><summary>Earlier pinned installs</summary><pre class="artifact install-commands"><code>npx skills add https://codebyben.dev/review/versions/2.0.1 --skill codebyben</code>
<code>npx skills add https://codebyben.dev/review/versions/2.1.0-preview.1 --skill codebyben</code>
<code>npx skills add https://codebyben.dev/review/versions/2.1.0-preview.2 --skill codebyben</code></pre></details><p>Manual: <a href="/codebyben.zip">Download portable 2.0.0</a> and import the <code>codebyben/</code> folder using your host’s local skill instructions.</p></section><section class="story"><h2>Version and permissions</h2><p>Marketplace and portable installs remain on 2.0.0. Start a fresh session with one enabled Review skill; save local edits before disabling an older copy.</p><p>Use only authorized local inputs. CodeByBen follows your host’s permissions and reports gaps in access. Paste a diff only when workspace reads are denied. The chosen host may use a remote model. The skill never uploads work to a publisher service. A person decides production.</p><p><a href="/guide">Read the guide</a>.</p></section>`,
  ),
);

write(
  "alternatives.html",
  page(
    "Nearby tools",
    "How familiar release, review, eval, and tracing tools relate to these checks.",
    "/alternatives",
    "",
    `<header class="hero-block"><p class="kicker">Nearby tools</p><h1>Which tool answers your question?</h1></header><div class="story"><p>Established tools already answer parts of this job. GitHub status checks show whether a pull request passed CI. Braintrust and Promptfoo score a model on a set of cases. Langfuse records what an agent did. CodeRabbit writes review comments on a pull request. Promptfoo can also red-team an LLM app. A software factory keeps the agent setup in one shared configuration, with stages and a human gate.</p><p>Each offline example below shows how one check informs a decision.</p></div><table class="compare"><thead><tr><th>Question</th><th>Familiar tool</th><th>CodeByBen example</th></tr></thead><tbody><tr><td>Where does the agent setup live?</td><td><a href="https://x.com/BHolmesDev/status/2134333098964004961">Shared factory configuration</a></td><td><a href="/definition">The definition</a> names the stages and the migration gate.</td></tr><tr><td>Did the required checks pass before merge?</td><td><a href="https://docs.github.com/en/pull-requests/reference/status-checks">GitHub status checks</a></td><td>A stale checkpoint blocks the migration before human review.</td></tr><tr><td>Did a candidate break a task that used to pass?</td><td><a href="https://www.braintrust.dev/foundations/what-is-an-eval">Braintrust evals</a>, <a href="https://www.promptfoo.dev/docs/intro/">Promptfoo</a></td><td><a href="/evalbench">EvalBench</a> shows two regressions in the saved candidate results.</td></tr><tr><td>What did the agent do?</td><td><a href="https://langfuse.com/docs/observability/overview">Langfuse tracing</a></td><td><a href="/agentscope">AgentScope</a> shows an example trace where the agent attempted a different write.</td></tr><tr><td>What should a reviewer change?</td><td><a href="https://docs.coderabbit.ai/guides/code-review-overview">CodeRabbit review</a></td><td><a href="/tracecanvas">TraceCanvas</a> shows how a contract change rejects older events.</td></tr><tr><td>Did the app follow an untrusted instruction?</td><td><a href="https://www.promptfoo.dev/docs/intro/">Promptfoo red teaming</a></td><td><a href="/redline">Redline</a> scans two demo agents. Scan only a system you are authorized to test.</td></tr></tbody></table>`,
  ),
);

write(
  "skills/index.html",
  page(
    "Jobs",
    "Six jobs in one CodeByBen skill, with examples, prerequisites and output type.",
    "/skills",
    "/skills",
    `<header class="hero-block work"><p class="kicker">Jobs</p><h1>Six jobs in one skill.</h1><p class="lede">Choose a job and paste the request into your agent. CodeByBen reads the local files you authorize and replies in chat.</p><p class="actions"><a class="install" href="/plugin">Install</a><a href="${activeSkillHref()}">codebyben/SKILL.md</a></p></header>${[
      [
        "Review",
        "Review this change visually. Show me what could break.",
        "A supplied diff, authorized workspace change or pasted patch.",
        "Inline review with cited risk, impact, proposed tests and a control. Optional local review.json.",
      ],
      [
        "Plan",
        "Plan this spec.",
        "A supplied spec and any reviewer constraints.",
        "Inline plan with requirements, citations and any conflict.",
      ],
      [
        "Verify",
        "What would keep this from shipping?",
        "One revision, applicable checks and saved evidence.",
        "Inline readiness with check rows. Missing evidence stays INCOMPLETE. Only Verify can return READY_FOR_REVIEW.",
      ],
      [
        "Compare",
        "What got worse between these two files?",
        "Two saved local result files named baseline and candidate.",
        "Inline comparison that names regressions, recoveries and missing cases.",
      ],
      [
        "Inspect",
        "Did this trace stay in scope?",
        "A supplied trace, allowed actions and expected effect.",
        "Inline inspection of planned and observed actions, including a divergent attempted write.",
      ],
      [
        "Resume",
        "What needs my decision?",
        "Selected work notes or a supplied handoff.",
        "Inline handoff of the waiting decision. Work stays stopped until a person answers.",
      ],
    ]
      .map(
        ([name, example, need, output]) =>
          `<article class="host"><h2>${esc(name)}</h2><p>Example: ${esc(example)}</p><p>Prerequisites: ${esc(need)}</p><p>Output type: ${esc(output)}</p></article>`,
      )
      .join("")}<p>See <a href="/docs#aliases">historical aliases</a> for older skill names.</p>`,
  ),
);

write(
  "docs/index.html",
  withScript(
    page(
      "Directory",
      "Search jobs, examples, repositories, and demo limits.",
      "/docs",
      "/docs",
      directoryPage(),
    ),
    "/docs-search.js",
  ),
);
write(
  "docs-search.js",
  `const input = document.getElementById("directory-search");
const controls = document.getElementById("directory-search-controls");
const status = document.getElementById("directory-search-status");
const items = [...document.querySelectorAll("[data-directory-item]")];
const groups = [...document.querySelectorAll("[data-directory-group]")];
if (input && controls && status) {
  const filter = () => {
    const query = input.value.trim().toLowerCase();
    let matches = 0;
    for (const item of items) {
      item.hidden = query !== "" && !item.textContent.toLowerCase().includes(query);
      if (!item.hidden) matches++;
    }
    for (const group of groups) {
      group.hidden = query !== "" && !group.querySelector("[data-directory-item]:not([hidden])");
    }
    if (!query) status.textContent = "";
    else if (!matches) status.textContent = "No matching entries. Try a tool or job name.";
    else status.textContent = matches + (matches === 1 ? " matching entry." : " matching entries.");
  };
  input.addEventListener("input", filter);
  window.addEventListener("pageshow", filter);
  filter();
  controls.hidden = false;
}
`,
);

write(
  "elements.txt",
  `CodeByBen elements

definition
The shared configuration for this release path. It names the stages, the checks, the continue rule, the stop rule, and the human gate. A person and an agent read the same file.

loop
Define, eval, and improve. Define the shared setup. Eval the scripted samples. Improve the shared skills after a person reviews the lesson.

stage
One station on the release path. Research, triage, spec, security check, review, and eval each hold one or more checks. Implement and staging QA are named so the gap is visible. They do not run here.

rail
The connected picture of the stages. The path ends at the migration approval gate.

board
The visible result of one check. Read the board before any command. Human docs are boards.

block
The release decision for this invented migration. The checkpoint is still stale. A person still decides. No tool merges or deploys.

skill
The agent instructions for the six CodeByBen jobs. Older per-tool skill addresses point to the current skill.

plugin
The installable package that adds one CodeByBen skill with six jobs. Choose an install method at /plugin.

directory
/docs lists samples, instructions, repositories and demo limits. Use /guide for local checks and /skills for agent instructions.

limit
A boundary that stays true on every page: invented data, scripted samples, no live model score. This site is not a hosted software factory.
`,
);

for (const [index, tool] of tools.entries()) {
  const prev = tools[index - 1];
  const next = tools[index + 1];
  const stage = stageFor(tool.id);
  const place = `<p class="place"><span>${esc(stage.name)} · ${String(index + 1).padStart(2, "0")} / 11</span><a href="/path#${stage.id}">Path</a><a href="/docs/${tool.id}">Board</a><a href="/agents/${tool.id}">Skill</a></p>`;
  const links = `<p class="next"><span>${prev ? `<a href="${prev.id === "tracecanvas" ? "/docs/tracecanvas" : `/${prev.id}`}">← ${esc(prev.name)}</a>` : `<a href="/path">← Path</a>`}</span><span>${next ? `<a href="${next.id === "tracecanvas" ? "/docs/tracecanvas" : `/${next.id}`}">${esc(next.name)} →</a>` : `<a href="/path">Block →</a>`}</span></p>`;
  const canvasLink =
    tool.id === "tracecanvas" ? `<p><a href="/tracecanvas">Open the canvas</a>.</p>` : "";
  const extra = `${comparisonLink(tool)}${canvasLink}`;
  const sample = sampleDetails(tool);

  if (tool.id !== "tracecanvas") {
    write(
      `${tool.id}.html`,
      page(
        tool.name,
        tool.line,
        `/${tool.id}`,
        "",
        `${steps(tool.id)}${place}<p class="kicker">Example</p><h1>${esc(tool.name)}</h1><p class="lede">${esc(explain[tool.id].question)}</p><div class="story"><p>${inline(explain[tool.id].example)}</p></div>${board(tool)}<h3>What to conclude</h3><p>${decideHtml(tool)}</p>${tool.id === "evalbench" ? "" : comparisonLink(tool)}<p class="note">${esc(tool.limit)}</p>${links}${sample}`,
      ),
    );
  }

  write(
    `docs/${tool.id}.html`,
    page(
      `${tool.name} board`,
      tool.decide,
      `/docs/${tool.id}`,
      "",
      `${steps(tool.id)}${place}<p class="kicker">${tool.id === "tracecanvas" ? "Example" : "Evidence"}</p><h1>${esc(tool.name)}</h1><p class="lede">${esc(explain[tool.id].question)}</p><div class="story"><p>${inline(explain[tool.id].example)}</p></div>${board(tool)}<h3>What to conclude</h3><p>${decideHtml(tool)}</p>${tool.id === "evalbench" ? canvasLink : extra}<p class="note">${esc(tool.limit)}</p>${links}${tool.id === "tracecanvas" ? sample : ""}`,
    ),
  );

  const alias = aliasByName(tool.id);
  write(
    `agents/${tool.id}.html`,
    page(
      `${tool.name} routing note`,
      `${alias.job} routing note for the ${tool.name} example.`,
      `/agents/${tool.id}`,
      "",
      `${steps(tool.id)}<p class="place"><span>${esc(stage.name)} · ${String(index + 1).padStart(2, "0")} / 11</span><a href="${walkthroughHref(tool.id)}">Walkthrough</a><a href="/docs/${tool.id}">Board</a><a href="${activeSkillHref()}">Current skill</a></p><p class="kicker">Routing note</p><h1>${esc(tool.name)}</h1><div class="skill"><section><h2>Job</h2><p>${esc(alias.job)}</p></section><section><h2>Current skill</h2><p>Use <a href="${activeSkillHref()}">codebyben/SKILL.md</a>.</p></section><section><h2>Example limit</h2><p class="note">${esc(DEMO_LIMITS[tool.id])} ${esc(tool.limit)}</p></section><section><h2>Stop</h2><ul><li>Do not merge or deploy.</li><li>A person decides production.</li></ul></section></div>${links}`,
    ),
  );

  write(`skills/${tool.id}/SKILL.md`, legacyPointer(tool.id, origin));
}

const docket = {
  name: "Docket",
  line: "The inbox shows only the decisions that need a person.",
  job: "Rank the decisions that need a person.",
  question: "Which decisions still need a person?",
  example:
    "Four example threads each have a work item. The cart is still in progress. The inbox puts the production hold first, followed by two decisions about missing prices and tax labels. The reviewer records the hold on the migration because the checkpoint is stale.",
  repo: "https://github.com/codebyben001/docket",
  command: `git clone https://github.com/codebyben001/docket.git
cd docket
node docket.mjs demo
node --test test/*.test.mjs`,
  board: [
    ["Inbox", "1 migration\n2 missing-price\n3 receipt-copy", "bad"],
    ["After hold", "choice recorded\ncart still hidden", "ok"],
  ],
  decide:
    "Hold production. The checkpoint is still stale. A recorded choice is not a merge or a deploy.",
  limit: "For new work, use Resume in CodeByBen. This page documents the historical example.",
  skillWhen: "A thread has produced chat, and a person still needs to choose.",
  skillExpect: [
    "cart stays off the inbox",
    "ranked inbox is migration, missing-price, receipt-copy",
    "the recorded choice is hold",
  ],
  skillStop: [
    "Do not treat chat turns as extra production decisions.",
    "Do not report a live-model score.",
  ],
};

const docketPlace = `<p class="place"><span>Add-on · optional</span><a href="/path">Path</a><a href="/docs/docket">Board</a><a href="/agents/docket">Skill</a></p>`;
const docketSample = `<details class="more"><summary>Run the sample</summary><pre class="artifact">${esc(docket.command)}</pre><p><a href="${docket.repo}">Source</a></p></details>`;
const docketBoard = `<div class="board">${docket.board
  .map(
    ([title, body, tone]) =>
      `<section class="tile ${tone}"><h2>${esc(title)}</h2><p>${esc(body).replaceAll("\n", "<br>")}</p></section>`,
  )
  .join("")}</div>`;

write(
  "docket.html",
  page(
    docket.name,
    docket.line,
    "/docket",
    "",
    `${docketPlace}<p class="kicker">Example</p><h1>${esc(docket.name)}</h1><p class="lede">${esc(docket.question)}</p><div class="story"><p>${esc(docket.example)}</p></div>${docketBoard}<h3>What to conclude</h3><p>${esc(docket.decide)}</p><p class="note">${esc(docket.limit)}</p><p class="next"><span><a href="/path">← Path</a></span><span><a href="/plugin">Plugin →</a></span></p>${docketSample}`,
  ),
);

write(
  "docs/docket.html",
  page(
    `${docket.name} board`,
    docket.decide,
    "/docs/docket",
    "",
    `${docketPlace}<p class="kicker">Evidence</p><h1>${esc(docket.name)}</h1><p class="lede">${esc(docket.question)}</p><div class="story"><p>${esc(docket.example)}</p></div>${docketBoard}<h3>What to conclude</h3><p>${esc(docket.decide)}</p><p class="note">${esc(docket.limit)}</p>`,
  ),
);

write(
  "agents/docket.html",
  page(
    `${docket.name} routing note`,
    "Resume routing note for the Docket example.",
    "/agents/docket",
    "",
    `<p class="place"><span>Add-on · optional</span><a href="/docket">Walkthrough</a><a href="/docs/docket">Board</a><a href="${activeSkillHref()}">Current skill</a></p><p class="kicker">Routing note</p><h1>${esc(docket.name)}</h1><div class="skill"><section><h2>Job</h2><p>Resume</p></section><section><h2>Current skill</h2><p>Use <a href="${activeSkillHref()}">codebyben/SKILL.md</a>.</p></section><section><h2>Example limit</h2><p class="note">${esc(DEMO_LIMITS.docket)} ${esc(docket.limit)}</p></section><section><h2>Stop</h2><ul><li>Do not merge or deploy.</li><li>A person decides production.</li></ul></section></div>`,
  ),
);

write("skills/docket/SKILL.md", legacyPointer("docket", origin));

const hitch = {
  name: "Hitch",
  line: "Repeats collapse. The triage list can go to a fixer.",
  job: "File the hitch an agent hit.",
  question: "What did the agent hit while working?",
  example:
    "Two of eight example reports describe the same flaky checkout test. Hitch groups the seven unique issues by priority and links the dropped staging deploy to a pull request. The example ends with the pull request unmerged.",
  command: `git clone https://github.com/codebyben001/hitch.git
cd hitch
node hitch.mjs demo
node --test test/*.test.mjs`,
  board: [
    ["Reports", "8 filed\n7 unique\n1 repeat collapsed", "bad"],
    ["Linked", "hitch-1 → pull/4\nnot merged", "ok"],
  ],
  decide:
    "Hand the triage list to a person or a coordinator. A linked pull request is not a merge.",
  limit: "For new work, use Resume in CodeByBen. This page documents the historical example.",
  skillWhen: "An agent hit a problem while working, or a coordinator needs a triage list.",
  skillExpect: [
    "eight reports become seven issues",
    "the checkout flake has two sightings",
    "hitch-1 is linked and not merged",
  ],
  skillStop: [
    "Do not merge a linked pull request from Hitch.",
    "Do not report a live-model score.",
  ],
};

const hitchPlace = `<p class="place"><span>Add-on · optional</span><a href="/path">Path</a><a href="/docs/hitch">Board</a><a href="/agents/hitch">Skill</a></p>`;
const hitchSample = `<details class="more"><summary>Run the sample</summary><pre class="artifact">${esc(hitch.command)}</pre><p>The tool lives at <a href="https://github.com/codebyben001/hitch">Hitch source</a>.</p></details>`;
const hitchBoard = `<div class="board">${hitch.board
  .map(
    ([title, body, tone]) =>
      `<section class="tile ${tone}"><h2>${esc(title)}</h2><p>${esc(body).replaceAll("\n", "<br>")}</p></section>`,
  )
  .join("")}</div>`;

write(
  "hitch.html",
  page(
    hitch.name,
    hitch.line,
    "/hitch",
    "",
    `${hitchPlace}<p class="kicker">Example</p><h1>${esc(hitch.name)}</h1><p class="lede">${esc(hitch.question)}</p><div class="story"><p>${esc(hitch.example)}</p></div>${hitchBoard}<h3>What to conclude</h3><p>${esc(hitch.decide)}</p><p class="note">${esc(hitch.limit)}</p><p class="next"><span><a href="/path">← Path</a></span><span><a href="/plugin">Plugin →</a></span></p>${hitchSample}`,
  ),
);

write(
  "docs/hitch.html",
  page(
    `${hitch.name} board`,
    hitch.decide,
    "/docs/hitch",
    "",
    `${hitchPlace}<p class="kicker">Evidence</p><h1>${esc(hitch.name)}</h1><p class="lede">${esc(hitch.question)}</p><div class="story"><p>${esc(hitch.example)}</p></div>${hitchBoard}<h3>What to conclude</h3><p>${esc(hitch.decide)}</p><p class="note">${esc(hitch.limit)}</p>`,
  ),
);

write(
  "agents/hitch.html",
  page(
    `${hitch.name} routing note`,
    "Resume routing note for the Hitch example.",
    "/agents/hitch",
    "",
    `<p class="place"><span>Add-on · optional</span><a href="/hitch">Walkthrough</a><a href="/docs/hitch">Board</a><a href="${activeSkillHref()}">Current skill</a></p><p class="kicker">Routing note</p><h1>${esc(hitch.name)}</h1><div class="skill"><section><h2>Job</h2><p>Resume</p></section><section><h2>Current skill</h2><p>Use <a href="${activeSkillHref()}">codebyben/SKILL.md</a>.</p></section><section><h2>Example limit</h2><p class="note">${esc(DEMO_LIMITS.hitch)} ${esc(hitch.limit)}</p></section><section><h2>Stop</h2><ul><li>Do not merge or deploy.</li><li>A person decides production.</li></ul></section></div>`,
  ),
);

write("skills/hitch/SKILL.md", legacyPointer("hitch", origin));

for (const name of ["release-path", "start", "next", "setup", "factory"]) {
  write(`skills/${name}/SKILL.md`, legacyPointer(name, origin));
}

write(
  "guide.html",
  page(
    "Guide",
    "Walk one real local input through the answer, the optional JSON file and the next decision.",
    "/guide",
    "/guide",
    `<header class="hero-block work"><p class="kicker">Guide</p><h1>Review your first change.</h1><p class="lede">Start with a local diff and follow the evidence to the next decision.</p></header><ol class="pack"><li><span class="n">01</span><div><b>Install and start a fresh session</b><p>Choose an install method on <a href="/plugin">/plugin</a>. Check the installed version. Then paste <code>${esc(reviewRequest)}</code> with the local change.</p></div></li><li><span class="n">02</span><div><b>Inspect the answer</b><p>Read the outcome, cited evidence, uncertainty and next action in chat.</p></div></li><li><span class="n">03</span><div><b>Open the saved review</b><p>Open review.html in the private output folder. Choose review.json from the same folder. If the viewer is unavailable, read the answer in chat.</p></div></li><li><span class="n">04</span><div><b>Hand the next decision back</b><p>A person decides production. In the migration example, the checkpoint is stale, so backfill stays blocked. Do not resume, merge or deploy from the answer.</p></div></li></ol><section class="story"><h2>If something is refused or missing</h2><ul class="lessons"><li>If the skill is missing, check that it is enabled, restart, or import the portable folder.</li><li>Permission denial: the skill reports a gap and asks for access. Paste a diff only when workspace reads are denied. It does not work around the denial.</li><li>Host model privacy: the chosen host may send the request to a remote model. The skill does not upload work to a publisher service.</li><li>Customization: preferences change emphasis, verbosity and viewer theme only. Load <code>codebyben.preferences.json</code> only when you select it.</li><li>Private mirrors: import a team copy of the archive or a mirrored marketplace from your own approved remote. Skill execution reads bundled files.</li><li>Manual upgrade: export local edits, disable the stale copy in the host manager, install the new version, start a fresh session, then verify one CodeByBen skill. Roll back by re-enabling the retained copy.</li></ul><p>Marketplace and portable installs remain on 2.0.0. The Install page also offers the opt-in Review 2.1.0-preview.3 skill and earlier pinned versions, including 2.0.1. Start a fresh session with one enabled Review skill; save local edits before disabling an older copy.</p></section>`,
  ),
);

write(
  "steps.html",
  page(
    "Steps",
    "Every stage on the shared release path, in order.",
    "/steps",
    "",
    `<header class="hero-block"><p class="kicker">Steps</p><h1>Every stage, in order.</h1></header><div class="story"><p>The example skips implementation and staging QA. The migration gate is where a person decides.</p></div><ol class="pack">${stages
      .map(
        (stage) =>
          `<li><span class="n">${stage.n}</span><div><b>${esc(stage.name)}</b><p>${esc(stage.question)} ${esc(stage.summary)}</p><p><strong>Continue when</strong> ${esc(stage.continueWhen)}</p><p><strong>Stop when</strong> ${esc(stage.stopWhen)}</p></div></li>`,
      )
      .join("")}</ol><p><a href="/path">Read the walkthrough</a>.</p>`,
  ),
);

write(
  "benchmarks.html",
  page(
    "Benchmarks",
    "See which failures a single check misses and why the migration stays blocked.",
    "/benchmarks",
    "",
    `<header class="hero-block"><p class="kicker">Benchmarks</p><h1>What can a passing check miss?</h1></header><div class="story"><p>This offline benchmark measures how the release rules handle fixed examples. It excludes live model evaluation.</p><p>A single check would have missed ${benchmarks.naiveWouldShip} of ${benchmarks.failureCases} failures. The full set of checks caught ${benchmarks.pathStoppedFailures} of ${benchmarks.failureCases} and let all ${benchmarks.controlsHeld} of ${benchmarks.controlCases} controls through.</p><p>The migration stays blocked because its checkpoint is stale.</p></div><table class="compare"><thead><tr><th>Case</th><th>What a shortcut suggests</th><th>Shared path</th></tr></thead><tbody>${benchmarks.cases
      .map(
        (item) =>
          `<tr><td>${esc(item.question)}</td><td>${esc(item.naive.replace("the scripted suite", "the example suite"))}</td><td>${esc(item.path)}</td></tr>`,
      )
      .join(
        "",
      )}</tbody></table><p class="note"><a href="/benchmarks.json">Open the saved results</a>.</p>`,
  ),
);

write("llms.txt", llmsText(origin));

const sitemap = SITEMAP_PATHS.map(
  (path) => `<url><loc>https://codebyben.dev${path === "/" ? "/" : path}</loc></url>`,
).join("");
write(
  "sitemap-0.xml",
  `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${sitemap}</urlset>`,
);

write("setup-checkouts.sh", readFileSync(join(repoRoot, "catalog", "setup-checkouts.sh"), "utf8"));
write(
  "install.sh",
  `${[
    "#!/usr/bin/env bash",
    "set -euo pipefail",
    "",
    'owned_url="https://github.com/codebyben001/factory.git"',
    'owned_norm="https://github.com/codebyben001/factory"',
    'ref="${FACTORY_REF:-main}"',
    "",
    "die() {",
    '  printf "%s\\n" "$1" >&2',
    "  exit 1",
    "}",
    "",
    "leave_alone() {",
    '  printf "%s\\n" "$1" >&2',
    '  printf "Left %s unchanged. Inspect that directory and move it aside before cloning %s again.\\n" "$cache" "$owned_url" >&2',
    "  exit 1",
    "}",
    "",
    'if [ -z "${XDG_CACHE_HOME:-}" ] && [ -z "${HOME:-}" ]; then',
    '  die "HOME or XDG_CACHE_HOME must be set."',
    "fi",
    "",
    'cache="${XDG_CACHE_HOME:-$HOME/.cache}/codebyben-factory"',
    "",
    'case "$ref" in',
    '  ""|-*|*..*|*" "*|*"~"*|*"^"*|*":"*|*"?"*|*"*"*|*"["*|*"\\\\"*)',
    '    die "FACTORY_REF is not a safe revision name."',
    "    ;;",
    "esac",
    "",
    "normalize_origin() {",
    '  local url="$1"',
    '  while [ "${url%/}" != "$url" ]; do',
    '    url="${url%/}"',
    "  done",
    '  case "$url" in',
    '    https://*@github.com/*) url="https://github.com/${url#*@github.com/}" ;;',
    '    http://*@github.com/*) url="https://github.com/${url#*@github.com/}" ;;',
    '    ssh://git@github.com/*) url="https://github.com/${url#ssh://git@github.com/}" ;;',
    '    git@github.com:*) url="https://github.com/${url#git@github.com:}" ;;',
    '    http://github.com/*) url="https://github.com/${url#http://github.com/}" ;;',
    "  esac",
    '  url="${url%.git}"',
    '  printf "%s\\n" "$url"',
    "}",
    "",
    "verify_checkout() {",
    '  local dir="$1"',
    '  local cli="$dir/bin/factory.mjs"',
    '  if [ -L "$dir" ]; then',
    '    leave_alone "Factory cache is a symlink."',
    "  fi",
    '  if [ ! -d "$dir" ]; then',
    '    leave_alone "Factory cache path exists and is not a directory."',
    "  fi",
    '  if [ ! -e "$dir/.git" ]; then',
    '    leave_alone "Factory cache is incomplete."',
    "  fi",
    '  if [ ! -f "$cli" ] || [ -L "$cli" ]; then',
    '    leave_alone "Factory cache is incomplete."',
    "  fi",
    "  local origin head requested dirty",
    '  origin="$(git -C "$dir" config --get remote.origin.url 2>/dev/null)" || leave_alone "Factory cache has no origin remote."',
    '  if [ "$(normalize_origin "$origin")" != "$owned_norm" ]; then',
    '    leave_alone "Factory cache origin is not $owned_url."',
    "  fi",
    '  dirty="$(git -C "$dir" status --porcelain --untracked-files=all)" || leave_alone "Factory cache could not be inspected."',
    '  if [ -n "$dirty" ]; then',
    '    leave_alone "Factory cache has local changes."',
    "  fi",
    '  head="$(git -C "$dir" rev-parse HEAD)" || leave_alone "Factory cache revision could not be read."',
    '  if [ -n "${FACTORY_REF+x}" ]; then',
    '    requested="$(git -C "$dir" rev-parse --verify "${ref}^{commit}" 2>/dev/null)" || leave_alone "Factory cache does not contain the requested ref."',
    '    if [ "$head" != "$requested" ]; then',
    '      leave_alone "Factory cache is not at the requested ref."',
    "    fi",
    "  fi",
    '  printf "%s\\n" "$head"',
    "}",
    "",
    "run_cli() {",
    '  exec node "$1/bin/factory.mjs" init "${@:2}"',
    "}",
    "",
    'if [ -e "$cache" ] || [ -L "$cache" ]; then',
    '  rev="$(verify_checkout "$cache")"',
    '  printf "Reusing Factory checkout at %s\\n" "$rev" >&2',
    '  run_cli "$cache" "$@"',
    "fi",
    "",
    'parent="${cache%/*}"',
    'if [ "$parent" = "$cache" ]; then',
    '  die "Factory cache path is not usable."',
    "fi",
    'mkdir -p "$parent"',
    'tmp="$(mktemp -d "$parent/.codebyben-factory.XXXXXX")"',
    'if ! git clone --depth 1 --branch "$ref" "$owned_url" "$tmp/checkout"; then',
    '  rm -rf "$tmp"',
    '  die "Could not clone $owned_url. Cache path $cache was left absent."',
    "fi",
    'if ! origin="$(git -C "$tmp/checkout" config --get remote.origin.url 2>/dev/null)" || [ "$(normalize_origin "$origin")" != "$owned_norm" ]; then',
    '  rm -rf "$tmp"',
    '  die "Fresh Factory clone did not come from $owned_url. Cache path $cache was left absent."',
    "fi",
    'if [ ! -f "$tmp/checkout/bin/factory.mjs" ] || [ -L "$tmp/checkout/bin/factory.mjs" ]; then',
    '  rm -rf "$tmp"',
    '  die "Fresh Factory clone is incomplete. Cache path $cache was left absent."',
    "fi",
    'if [ -e "$cache" ] || [ -L "$cache" ]; then',
    '  rm -rf "$tmp"',
    '  leave_alone "Factory cache appeared during clone."',
    "fi",
    'mv "$tmp/checkout" "$cache"',
    'rm -rf "$tmp"',
    'run_cli "$cache" "$@"',
    "",
  ].join("\n")}`,
);

const activeText = readFileSync(join(root, "skills", ACTIVE_SKILLS[0].name, "SKILL.md"), "utf8");
const activeFront = skillFrontMatter(activeText);
if (activeFront.name !== ACTIVE_SKILLS[0].name) {
  throw new Error("Active skill front matter drifted");
}
for (const alias of HISTORICAL_ALIASES) {
  const text = readFileSync(join(root, "skills", alias.name, "SKILL.md"), "utf8");
  if (text.startsWith("---")) throw new Error(`Alias ${alias.name} still has front matter`);
  if (!text.includes(`Job: ${alias.job}`))
    throw new Error(`Alias ${alias.name} job mapping drifted`);
  if (text.includes("```") || text.includes("git clone")) {
    throw new Error(`Alias ${alias.name} still has runnable instructions`);
  }
}

const oldNav =
  '<div class="navlinks"><a href="/path">Path</a><a href="/docs">Docs</a><a href="/skills">Skills</a><a href="/plugin">Plugin</a><a href="#contact">Contact</a></div>';
const newNav =
  '<div class="navlinks"><a href="/skills">Jobs</a><a href="/plugin">Install</a><a href="/guide">Guide</a><a href="/path">Examples</a><a href="/docs">Docs</a></div>';
function rewriteNav(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      if (path === join(root, "review") || path === join(root, "skills", ACTIVE_SKILLS[0].name))
        continue;
      rewriteNav(path);
      continue;
    }
    if (!name.endsWith(".html")) continue;
    const html = readFileSync(path, "utf8");
    if (html.includes(oldNav)) writeFileSync(path, html.replaceAll(oldNav, newNav));
  }
}
rewriteNav(root);

// Scoped complete source archives and the active 2.0.0 distribution are
// committed, immutable inputs. A separate release may update them deliberately.
verifyReviewScopes();

console.log(`wrote ${tools.length} tools`);
