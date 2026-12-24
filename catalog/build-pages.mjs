#!/usr/bin/env node
// Rebuild the public catalog pages from one tool list.
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { exportSkill } from "../scripts/export-skill.mjs";
import { assertDefinitionFile } from "./check-definition.mjs";
import {
  ACTIVE_SKILLS,
  CATALOG_TOOLS,
  DEMO_LIMIT_LINES,
  DEMO_LIMITS,
  EVALBENCH_COMPARE,
  EXAMPLE_HOSTS,
  HISTORICAL_ALIASES,
  INVENTORY_SKILLS,
  OWNER_REPOS,
  PROTOCOL_ENDPOINTS,
  SITE_FILES,
  SITE_SCRIPTS,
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
    limit: "The CLI checks one JSON field. It does not launch an agent.",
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
    limit: "The classifier is a keyword heuristic, not a model. The public demo is read-only.",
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
      "Compare the two changed answers. The tied score can't tell you which reviewer to choose. Use Hold to test the patches.",
    limit: "Answers are frozen. CaseQuay does not execute the patch. No model was used.",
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
    limit: "Reviewers are scripted. HOLD_LIVE=1 exits without calling a model.",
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
      "This sample is not the migration. The spec requires a marker. Scope checks pass, and review rejects that marker. Foundry keeps the diff and stops. Removing the marker would violate the spec.",
  },
  agentscope: {
    question: "Did the run do what it planned?",
    example:
      "The agent planned to call `write_if_version`. It called `force_write` instead. That call failed. Mock replay never calls the tool.",
  },
  tracecanvas: {
    question: "Can the new worker read the old events?",
    example:
      "The old producer omits a schema version. The new guard rejects those queued events. A v2 event with no amount is still accepted. The review asks for changes. No tests run on the page.",
  },
  casequay: {
    question: "Did two review setups miss the same cases?",
    example:
      "Both scripted configurations pass 5 of 6 decisions. The candidate passes `stale-resume`, which the baseline missed. It fails `retry-guard`, which the baseline passed.",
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

const story = `<div class="story"><p>A service is moving off a legacy database column. Until that move finishes, readers have to accept both the old column and the new one. A backfill copies the old rows forward.</p><p>If a late write lands after the checkpoint was saved, dropping the old column too early leaves that write empty. This change does not ship.</p><p>The checks live in one shared definition, not in separate local setups. A person and an agent can define the stages, eval the samples, and decide what to improve together. The samples are scripted. No live model was scored.</p></div>`;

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
    summary: "Read the migration context. This stage does not change the service.",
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
      "Scope can pass and review can still stop the run. The Foundry sample is a spec conflict, not a second run of the migration.",
    continueWhen: "The spec and the reviewer agree on the required text.",
    stopWhen: "Review rejects a marker the spec still requires.",
    tools: ["foundry"],
  },
  {
    id: "implement",
    n: "05",
    name: "Implement",
    question: "Does this site write the migration?",
    summary:
      "No. This site does not write, merge, or deploy the change. The later checks only score invented samples.",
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
    summary: "Score the same tasks on a scripted baseline and a scripted candidate.",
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
      "This change moves a legacy column. Work pauses here until a person answers. On this sample the checkpoint is still stale, so the answer is no.",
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
    summary:
      "No staging deploy runs here. The gate already blocked the change, and this sample does not publish a service.",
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
    summary:
      "Write the lesson into the shared skills. A person reviews that change. Nothing here merges or deploys.",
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
        `<li><a href="${item.href}">${esc(item.label)}</a>${item.note ? ` — ${esc(item.note)}` : ""}</li>`,
    )
    .join("")}</ul>`;
}

function directoryPage() {
  const jobs = TASKS.map((task) => {
    const aliases = HISTORICAL_ALIASES.filter((item) => item.task === task.id)
      .map((item) => item.name)
      .join(", ");
    return `<article id="job-${task.id}" data-directory-item><h3>${esc(task.label)}</h3><p>${esc(task.request)}</p><p class="note">Historical aliases: ${esc(aliases)}</p></article>`;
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
    const direct = item.direct
      .map((file) => `<li><a href="${file.href}">${esc(file.label)}</a></li>`)
      .join("");
    return `<article id="repo-${item.name}" data-directory-item><h3>${esc(item.title)}</h3><p><a href="${item.href}">${esc(item.name)} repository</a> · <a href="${item.readme}">README.md</a></p><p>Public docs and skills</p><ul class="lessons">${docs}</ul><p>Direct files</p><ul class="lessons">${direct}</ul></article>`;
  }).join("");
  const pages = SITEMAP_PATHS.map((path) => {
    const label = path === "/" ? "Release path home" : path;
    return `<li data-directory-item><a href="${path}">${esc(label)}</a></li>`;
  }).join("");
  const aliases = HISTORICAL_ALIASES.map(
    (item) =>
      `<li data-directory-item><a href="${item.path}">${esc(item.name)}/SKILL.md</a> — ${esc(item.job)}. <a href="${item.github}">Pinned source</a></li>`,
  ).join("");
  const limits = DEMO_LIMIT_LINES.map((item) => `<li data-directory-item>${esc(item)}</li>`).join(
    "",
  );
  return `<header class="hero-block"><p class="kicker">Directory</p><h1>Jobs, examples, repositories, and demo limits.</h1><p>Search this directory. Follow <a href="/guide">/guide</a> after install. Open <a href="/skills">/skills</a> for the six jobs in one skill.</p><p><label for="directory-search">Search the directory</label> <input id="directory-search" type="search" name="q" autocomplete="off"></p></header><section class="story" id="jobs"><h2>Jobs</h2><p>One current skill: <a href="${activeSkillHref()}">codebyben/SKILL.md</a>. Start, setup and next map to entry and permissions: ${esc(entry)}.</p>${jobs}</section><section class="story" id="examples"><h2>Examples</h2><p>Each walkthrough is a labelled example. Each board is evidence. Each agent page is a routing note plus the example limit. In TraceCanvas the board is the walkthrough. The canvas is synthetic. No tests run on that canvas.</p>${samples}<h3>Catalog pages</h3><ul class="lessons">${pages}</ul></section><section class="story" id="aliases"><h2>Historical aliases</h2><p>These 18 raw paths stay reachable as legacy migration pointers. They are outside active discovery.</p><ul class="lessons">${aliases}</ul></section><section class="story" id="repositories"><h2>Source repositories</h2><p>Historical GitHub skill sources use commit ${esc(V1_SKILL_PIN)}. Other repository files stay on main.</p>${repos}</section><section class="story" id="hosts"><h2>Example hosts</h2>${linkList(EXAMPLE_HOSTS)}<h3>Protocol endpoints</h3><p>GET returns 405. Use POST for these endpoints.</p>${linkList(PROTOCOL_ENDPOINTS)}</section><section class="story" id="limits"><h2>Demo limits</h2><ul class="lessons">${limits}</ul></section><section class="story" id="maintainer"><h2>Maintainer notes</h2><p>Historical helpers stay reachable here. They are not part of active discovery.</p>${linkList(SITE_FILES)}${linkList(SITE_SCRIPTS)}</section>`;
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
          ? "This stage does not run on this site."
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
    example: "Invented example. Existing optional-field fixture.",
    answer:
      'Cited risk: src/user.ts makes optional field email required at +  email: string;. Previously accepted input { name: "Ada" } would now fail for caller src/create-user.ts.',
    extra: "Control: A valid input that includes email remains accepted.",
    status: "REPORTED",
  },
  {
    id: "plan",
    label: "Plan",
    request: "Plan this spec.",
    example: "Invented example. Existing Foundry conflict fixture.",
    answer:
      "Conflict: SPEC.md:19 requires FIXME(foundry) and review.md:1 rejects FIXME(foundry). The plan keeps the marker.",
    extra:
      "Should the reviewer allow the required FIXME(foundry) marker, or should the spec drop it?",
    status: "BLOCK",
  },
  {
    id: "verify",
    label: "Verify",
    request: "What would keep this from shipping?",
    example: "Invented example. Existing missing-tool fixture.",
    answer:
      "Missing evidence: correctness is missing because tsc is unavailable. The result stays INCOMPLETE.",
    extra: "A required unavailable check cannot yield readiness.",
    status: "INCOMPLETE",
  },
  {
    id: "compare",
    label: "Compare",
    request: "What got worse between these two files?",
    example: "Invented example. Existing EvalBench saved results.",
    answer: "Two named regressions: json-pointer and semver-compare passed, then failed.",
    extra: "A person reviews the named regression. A comparison does not establish readiness.",
    status: "BLOCK",
  },
  {
    id: "inspect",
    label: "Inspect",
    request: "Did this trace stay in scope?",
    example: "Invented example. Existing AgentScope divergence fixture.",
    answer:
      "Divergent attempted write: the run planned write_if_version and called force_write. The call returned an error.",
    extra: "This is an attempted violation. The trace does not show that data changed.",
    status: "BLOCK",
  },
  {
    id: "resume",
    label: "Resume",
    request: "What needs my decision?",
    example: "Invented example. Existing migration handoff notes.",
    answer:
      "Expand is still running. Backfill stopped because the checkpoint missed a late write. Keep the migration blocked until a person reviews fresh evidence.",
    extra: "Leave backfill stopped. Do not resume work automatically.",
    status: "BLOCK",
  },
];

function jobById(id) {
  return jobs.find((job) => job.id === id);
}

function twinRails(pathA, pathB) {
  const rail = (d) =>
    `<path class="twin-rail shadow" d="${d}"/><path class="twin-rail metal" d="${d}"/><path class="twin-rail core" d="${d}"/><path class="twin-rail spec" d="${d}"/>`;
  return `${rail(pathA)}${rail(pathB)}`;
}

function jobPreview(job) {
  const headingId = job.id === "inspect" ? "inspect-heading" : `job-${job.id}-heading`;
  return `<article class="job-preview" id="job-${job.id}" data-job-panel="${job.id}"><div><h3 id="${headingId}" tabindex="-1">${esc(job.label)}</h3><p class="caption">${esc(job.example)}</p><p>${esc(job.request)}</p></div><div><p>${esc(job.answer)}</p><p>${esc(job.extra)}</p><p class="outcome"><strong>Status: ${esc(job.status)}</strong> A person decides production.</p></div></article>`;
}

function trackStage(name, extra = "") {
  return `<div class="track-stage" data-track-stage="${name}" aria-hidden="true">${extra}</div>`;
}

function firstVisit() {
  const plan = jobById("plan");
  const review = jobById("review");
  const verify = jobById("verify");
  const compare = jobById("compare");
  const inspect = jobById("inspect");
  const resume = jobById("resume");
  return `<div class="factory" data-factory data-run="idle" data-verify="idle" data-gate="held" data-stage="launch" data-progress="launch" data-beat="launch">
<div class="factory-marble" id="factory-marble" data-stage="launch" aria-hidden="true" style="position:absolute;width:34px;height:34px"></div>
<svg class="factory-track" id="factory-track" width="100%" height="1" aria-hidden="true">
<g id="factory-rails">${twinRails("M36 24 L36 2400", "M52 24 L52 2400")}</g>
<path id="marble-path" d="M44 24 L44 2400"></path>
</svg>
<header class="chapter chapter-launch" id="chapter-launch">
${trackStage("launch", `<div class="launch-cradle"><span class="cradle-lintel"></span><span class="cradle-post cradle-post-left"></span><span class="cradle-post cradle-post-right"></span><span class="cradle-bed"></span></div>`)}
<div class="chapter-inner">
<p class="kicker">01 · Request / Launch</p>
<p class="sample-label">Scripted sample. No live model was scored.</p>
<h1 tabindex="-1">Review the change in front of you.</h1>
<p class="lede">Give your agent a change, a spec or saved results. It shows the evidence and what still needs a person.</p>
<div class="launch-actions">
<a class="install" href="/plugin">Install</a>
<div class="request"><p id="request-text">${esc(reviewRequest)}</p><button type="button" id="copy-request">Copy request</button><p class="caption">This site does not ask for a PR URL, credentials or code.</p></div>
</div>
<button type="button" class="run-sample" id="run-sample">Run the scripted sample</button>
<p class="factory-status" id="factory-status" role="status">Idle. The marble waits at the launch gate.</p>
<figure class="sample-hero"><figcaption>Invented example. Existing TraceCanvas fixture. No tests run on that canvas.</figcaption><pre class="artifact">${esc(traceLine)}</pre><p>The proposed guard rejects queued old events that omit schemaVersion, yet still accepts a v2 event with no amount. Request changes.</p><p class="outcome">A person decides production.</p></figure>
<div class="job-switch" role="group" aria-label="Job previews">${jobs
    .map(
      (job) =>
        `<button type="button" data-job="${job.id}" aria-pressed="false">${esc(job.label)}</button>`,
    )
    .join("")}</div>
<p>These invented examples use existing scripted evidence. They are separate from your own request.</p>
</div>
</header>
<section class="chapter chapter-plan" id="chapter-plan" aria-labelledby="plan-heading">
${trackStage(
  "plan",
  `<div class="plan-fan" aria-hidden="true"><span class="plan-fan-root">One pass</span><span data-plan-branch="review">Review evidence</span><span data-plan-branch="verify">Checks</span><span data-plan-branch="compare">Compare</span><span data-plan-branch="inspect">Inspect</span></div>`,
)}
<div class="chapter-inner">
<ol class="plan-stops" aria-hidden="true">
<li data-plan-stop="queued" data-active="true">Queued</li>
<li data-plan-stop="scoping">Scoping</li>
<li data-plan-stop="planned">Planned</li>
</ol>
<p class="kicker">02 · Scope / Plan</p>
<h2 id="plan-heading">One entry, then a scoped plan.</h2>
<p>The request feeds a single planning pass. That one pass scopes review evidence, checks, compare, and inspect. It does not start parallel agents. Status pills mark the scripted sample, not a live run.</p>
<div class="pill-row" aria-label="Plan status">
<span class="status-pill" data-plan-pill="queued" data-active="true">Queued</span>
<span class="status-pill" data-plan-pill="scoping">Scoping</span>
<span class="status-pill" data-plan-pill="planned">Planned</span>
</div>
${jobPreview(plan)}
</div>
</section>
<section class="chapter chapter-review" id="chapter-review" aria-labelledby="review-heading">
${trackStage("review")}
<div class="chapter-inner">
<p class="kicker">03 · Evidence / Review</p>
<h2 id="review-heading">Gather the evidence, then review it.</h2>
<p>The marble stays on the same track. Review cites the invented optional-field fixture.</p>
${jobPreview(review)}
</div>
</section>
<section class="chapter chapter-verify" id="chapter-verify" aria-labelledby="verify-heading">
${trackStage("verify", `<svg class="retry-loop" viewBox="0 0 340 240" role="img" aria-labelledby="retry-title retry-desc"><title id="retry-title">Verify retry track</title><desc id="retry-desc">The continuous track enters a figure-8. The first pass fails. The second pass succeeds.</desc></svg>`)}
<div class="chapter-inner">
<p class="kicker">04 · Checks / Verify</p>
<h2 id="verify-heading">Fail, retry, then pass.</h2>
<p>Pass 1 hits a fail mark and loops back. Pass 2 hits a pass mark and opens the exit. This illustrated retry is separate from the saved missing-tool fixture.</p>
<div class="retry-stage">
<div>
<p class="pass-label" id="verify-pass-label">Waiting for the scripted check.</p>
<p class="mark" id="verify-mark" aria-hidden="true"></p>
<button type="button" class="run-verify" id="run-verify">Run the check loop</button>
<p class="factory-status" id="verify-status" role="status">Verify idle.</p>
${jobPreview(verify)}
</div>
</div>
</div>
</section>
<section class="chapter chapter-compare" id="chapter-compare" aria-labelledby="compare-heading">
${trackStage("compare", `<svg class="compare-fork" viewBox="0 0 1000 210" preserveAspectRatio="xMidYMid meet" aria-hidden="true"></svg>`)}
<div class="chapter-inner">
<p class="kicker">05 · Compare / Inspect</p>
<h2 id="compare-heading">Compare the results. Inspect the trace.</h2>
<p>Two invented samples sit side by side on the same track. Neither sample is a live score.</p>
<div class="compare-grid">
<div class="compare-pane">${jobPreview(compare)}</div>
<div class="inspect-pane" id="inspect-anchor">${jobPreview(inspect)}</div>
</div>
</div>
</section>
<section class="chapter chapter-gate" id="chapter-gate" data-open="false" aria-labelledby="gate-heading">
${trackStage("gate", `<div class="gate-stage"><div class="gate-barrier" aria-hidden="true"><span class="gate-post gate-post-left"></span><div class="gate-bar" id="gate-bar"></div><span class="gate-post gate-post-right"></span></div></div>`)}
<div class="chapter-inner">
<p class="kicker">06 · Resume / Hold</p>
<h2 id="gate-heading">A person holds or releases.</h2>
<p class="gate-copy">The barrier is the human production gate. Lifting it on this page only continues the scripted sample. It is not a merge or a deploy.</p>
<button type="button" class="lift-gate" id="lift-gate">Lift the hold</button>
<p class="factory-status" id="gate-status" role="status">Hold. A person decides production.</p>
${jobPreview(resume)}
</div>
</section>
<section class="chapter chapter-finale" id="chapter-finale" aria-labelledby="finale-heading">
${trackStage("finale")}
<div class="chapter-inner">
<p class="kicker">07 · Overview</p>
<h2 id="finale-heading">The whole track, then the next step.</h2>
<p>The marble has one continuous path through the six jobs. Install stays the primary action. Replay reruns the scripted sample.</p>
<p class="factory-status" id="finale-progress" role="status">Marble at launch. Human disposition still missing.</p>
<div class="finale-board">
<svg class="track-schematic" id="track-schematic" viewBox="0 0 280 420" preserveAspectRatio="xMidYMid meet" role="img" aria-labelledby="schematic-title schematic-desc">
<title id="schematic-title">Whole track overview</title>
<desc id="schematic-desc">A compact drawing of the same connected track, including the retry loop, compare fork, and human gate.</desc>
<g id="schematic-rails"></g>
</svg>
<ol class="overview-track">
<li data-overview="launch" data-reached="true"><span class="overview-dot" aria-hidden="true"></span><span>Launch · review request</span></li>
<li data-overview="plan"><span class="overview-dot" aria-hidden="true"></span><span>Plan · scoped sample</span></li>
<li data-overview="review"><span class="overview-dot" aria-hidden="true"></span><span>Review · cited evidence</span></li>
<li data-overview="verify"><span class="overview-dot" aria-hidden="true"></span><span>Verify · fail, then pass</span></li>
<li data-overview="compare"><span class="overview-dot" aria-hidden="true"></span><span>Compare and Inspect</span></li>
<li data-overview="gate"><span class="overview-dot" aria-hidden="true"></span><span>Hold · human disposition</span></li>
</ol>
</div>
<div class="finale-actions">
<a class="install" href="/plugin">Install</a>
<button type="button" class="replay-sample" id="replay-sample">Run it again</button>
</div>
<p class="finale-links"><a href="/plugin">Plugin</a><a href="/skills">Jobs</a><a href="/guide">Guide</a><a href="/path">Examples</a><a href="/docs">Docs</a><a href="/definition">Definition</a></p>
<p class="outcome">A person decides production.</p>
</div>
</section>
</div>`;
}

const firstVisitScript = `document.documentElement.classList.add("js");
const factory = document.querySelector("[data-factory]");
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const status = document.getElementById("factory-status");
const verifyStatus = document.getElementById("verify-status");
const verifyLabel = document.getElementById("verify-pass-label");
const verifyMark = document.getElementById("verify-mark");
const marble = document.getElementById("factory-marble");
const gate = document.getElementById("chapter-gate");
const gateStatus = document.getElementById("gate-status");
const finaleProgress = document.getElementById("finale-progress");
const copy = document.getElementById("copy-request");
const request = document.getElementById("request-text");
const trackSvg = document.getElementById("factory-track");
const railsGroup = document.getElementById("factory-rails");
const marblePath = document.getElementById("marble-path");
const schematic = document.getElementById("track-schematic");
const schematicRails = document.getElementById("schematic-rails");
const jobs = {
  review: { panel: "job-review", heading: "job-review-heading" },
  plan: { panel: "job-plan", heading: "job-plan-heading" },
  verify: { panel: "job-verify", heading: "job-verify-heading" },
  compare: { panel: "job-compare", heading: "job-compare-heading" },
  inspect: { panel: "job-inspect", heading: "inspect-heading" },
  resume: { panel: "job-resume", heading: "job-resume-heading" },
};
const progressOrder = ["launch", "plan", "review", "verify", "compare", "inspect", "gate"];
const beatOrder = [
  "launch",
  "plan",
  "review",
  "verify-fail",
  "verify-retry",
  "verify-pass",
  "compare",
  "inspect",
  "gate",
  "exit",
  "finale",
];
const waitCopy = {
  plan: "Scroll to Plan to continue the sample.",
  review: "Scroll to Review to continue the sample.",
  "verify-fail": "Scroll to Verify to continue the check.",
  "verify-retry": "Scroll to Verify to continue the check.",
  "verify-pass": "Scroll to Verify to continue the check.",
  compare: "Scroll to Compare to continue the sample.",
  inspect: "Scroll to Inspect to continue the sample.",
  gate: "Scroll to the hold to continue the sample.",
  exit: "Scroll to the hold to continue the sample.",
  finale: "Scroll to the overview to finish the sample.",
};
let runId = 0;
let motionId = 0;
let pathLength = 0;
let currentLength = 0;
const timers = new Set();
const beats = {};
const arrived = new Set(["launch"]);
let motionDone = null;
let waitStop = null;
const sample = {
  intent: "idle",
  beat: "launch",
  from: "launch",
  to: "launch",
  t: 1,
  moving: false,
};
function setStatus(node, text) {
  if (node) node.textContent = text;
}
function setPlanPills(active) {
  for (const pill of document.querySelectorAll("[data-plan-pill]")) {
    pill.setAttribute("data-active", pill.dataset.planPill === active ? "true" : "false");
  }
  for (const stop of document.querySelectorAll("[data-plan-stop]")) {
    stop.setAttribute("data-active", stop.dataset.planStop === active ? "true" : "false");
  }
}
function later(fn, ms) {
  const id = runId;
  const timer = window.setTimeout(() => {
    timers.delete(timer);
    if (id !== runId) return;
    fn();
  }, reduceMotion.matches ? 0 : ms);
  timers.add(timer);
}
function finishMotion(ok) {
  if (!motionDone) return;
  const done = motionDone;
  motionDone = null;
  done(ok);
}
function stopWait() {
  if (!waitStop) return;
  const stop = waitStop;
  waitStop = null;
  stop();
}
function cancelRuns() {
  runId += 1;
  motionId += 1;
  sample.moving = false;
  sample.t = 1;
  for (const timer of timers) window.clearTimeout(timer);
  timers.clear();
  stopWait();
  finishMotion(false);
}
function factoryBox() {
  return factory.getBoundingClientRect();
}
function stageBox(name) {
  const node = document.querySelector('[data-track-stage="' + name + '"]');
  const root = factoryBox();
  const rect = node.getBoundingClientRect();
  return {
    x: rect.left - root.left,
    y: rect.top - root.top,
    w: rect.width,
    h: rect.height,
    cx: rect.left - root.left + rect.width / 2,
    cy: rect.top - root.top + rect.height / 2,
  };
}
function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}
function railMarkup(d) {
  return (
    '<path class="twin-rail shadow" d="' +
    d +
    '"/><path class="twin-rail metal" d="' +
    d +
    '"/><path class="twin-rail core" d="' +
    d +
    '"/><path class="twin-rail spec" d="' +
    d +
    '"/>'
  );
}
function samplePath(path, step) {
  const length = path.getTotalLength();
  const steps = Math.max(24, Math.ceil(length / step));
  const points = [];
  for (let i = 0; i <= steps; i += 1) {
    const at = (length * i) / steps;
    const here = path.getPointAtLength(at);
    points.push({ at, x: here.x, y: here.y, dx: 0, dy: 1 });
  }
  for (let i = 0; i < points.length; i += 1) {
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(points.length - 1, i + 1)];
    points[i].dx = next.x - prev.x;
    points[i].dy = next.y - prev.y;
  }
  return { length, points };
}
function offsetSamples(samples, delta) {
  return samples.points
    .map((point, index) => {
      const mag = Math.hypot(point.dx, point.dy) || 1;
      const x = point.x + (-point.dy / mag) * delta;
      const y = point.y + (point.dx / mag) * delta;
      return (index === 0 ? "M" : "L") + x.toFixed(2) + " " + y.toFixed(2);
    })
    .join(" ");
}
function nearestLength(samples, x, y, after = 0) {
  let best = after;
  let bestDist = Infinity;
  for (const point of samples.points) {
    if (point.at + 0.5 < after) continue;
    const dist = Math.hypot(point.x - x, point.y - y);
    if (dist < bestDist) {
      bestDist = dist;
      best = point.at;
    }
  }
  return best;
}
function loopPath(cx, cy, r, startAngle, sweep) {
  const steps = Math.max(18, Math.ceil(Math.abs(sweep) * 10));
  let d = "";
  for (let i = 0; i <= steps; i += 1) {
    const angle = startAngle + (sweep * i) / steps;
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    d += " L " + x.toFixed(2) + " " + y.toFixed(2);
  }
  return d;
}
function trackPaths(g) {
  const spineX = g.spineX;
  const inset = g.inset;
  const launch = g.launch;
  const plan = g.plan;
  const review = g.review;
  const verify = g.verify;
  const compare = g.compare;
  const finale = g.finale;
  const verifyR = g.verifyR;
  const verifyCy = g.verifyCy;
  const failCx = g.failCx;
  const passCx = g.passCx;
  const planFanX = g.planFanX;
  const forkTop = g.forkTop;
  const forkBot = g.forkBot;
  const forkLeft = g.forkLeft;
  const forkRight = g.forkRight;
  const gateY = g.gateY;
  const gateHoldX = g.gateHoldX;
  const gateExitX = g.gateExitX;
  const gateDrop = g.gateDrop;
  let spine = "M " + spineX.toFixed(2) + " " + (launch.y + inset).toFixed(2);
  spine += " C " + (spineX + 16).toFixed(2) + " " + (launch.cy - 18).toFixed(2);
  spine += " " + (spineX - 10).toFixed(2) + " " + (launch.cy + 22).toFixed(2);
  spine += " " + spineX.toFixed(2) + " " + launch.cy.toFixed(2);
  spine += " L " + spineX.toFixed(2) + " " + (plan.y + inset).toFixed(2);
  spine +=
    " C " +
    spineX.toFixed(2) +
    " " +
    (plan.cy - 18).toFixed(2) +
    " " +
    planFanX.toFixed(2) +
    " " +
    (plan.cy - 18).toFixed(2) +
    " " +
    planFanX.toFixed(2) +
    " " +
    plan.cy.toFixed(2);
  spine +=
    " C " +
    planFanX.toFixed(2) +
    " " +
    (plan.cy + 18).toFixed(2) +
    " " +
    spineX.toFixed(2) +
    " " +
    (plan.cy + 18).toFixed(2) +
    " " +
    spineX.toFixed(2) +
    " " +
    (plan.y + plan.h - inset).toFixed(2);
  spine += " L " + spineX.toFixed(2) + " " + review.cy.toFixed(2);
  spine += " L " + spineX.toFixed(2) + " " + (verify.y + inset).toFixed(2);
  spine +=
    " C " +
    spineX.toFixed(2) +
    " " +
    verifyCy.toFixed(2) +
    " " +
    (failCx - verifyR - 16).toFixed(2) +
    " " +
    verifyCy.toFixed(2) +
    " " +
    (failCx - verifyR).toFixed(2) +
    " " +
    verifyCy.toFixed(2);
  const failLoop = loopPath(failCx, verifyCy, verifyR, Math.PI, Math.PI * 2);
  const failExit = loopPath(failCx, verifyCy, verifyR, Math.PI, -Math.PI);
  const passLoop = loopPath(passCx, verifyCy, verifyR, Math.PI, Math.PI * 2);
  const passExit = loopPath(passCx, verifyCy, verifyR, Math.PI, -Math.PI);
  let afterVerify = failExit;
  afterVerify += " L " + (passCx - verifyR).toFixed(2) + " " + verifyCy.toFixed(2);
  afterVerify += passLoop;
  afterVerify += passExit;
  afterVerify +=
    " C " +
    (passCx + verifyR + 18).toFixed(2) +
    " " +
    (verifyCy + verifyR + 8).toFixed(2) +
    " " +
    spineX.toFixed(2) +
    " " +
    (verify.y + verify.h - inset).toFixed(2) +
    " " +
    spineX.toFixed(2) +
    " " +
    (verify.y + verify.h - inset).toFixed(2);
  afterVerify += " L " + spineX.toFixed(2) + " " + compare.cy.toFixed(2);
  afterVerify += " L " + forkLeft.toFixed(2) + " " + compare.cy.toFixed(2);
  const upperFork =
    " C " +
    (forkLeft + 28).toFixed(2) +
    " " +
    compare.cy.toFixed(2) +
    " " +
    (forkLeft + 28).toFixed(2) +
    " " +
    forkTop.toFixed(2) +
    " " +
    (forkLeft + 56).toFixed(2) +
    " " +
    forkTop.toFixed(2) +
    " L " +
    (forkRight - 56).toFixed(2) +
    " " +
    forkTop.toFixed(2) +
    " C " +
    (forkRight - 28).toFixed(2) +
    " " +
    forkTop.toFixed(2) +
    " " +
    (forkRight - 28).toFixed(2) +
    " " +
    compare.cy.toFixed(2) +
    " " +
    forkRight.toFixed(2) +
    " " +
    compare.cy.toFixed(2);
  const lowerFork =
    " C " +
    (forkRight - 28).toFixed(2) +
    " " +
    compare.cy.toFixed(2) +
    " " +
    (forkRight - 28).toFixed(2) +
    " " +
    forkBot.toFixed(2) +
    " " +
    (forkRight - 56).toFixed(2) +
    " " +
    forkBot.toFixed(2) +
    " L " +
    (forkLeft + 56).toFixed(2) +
    " " +
    forkBot.toFixed(2) +
    " C " +
    (forkLeft + 28).toFixed(2) +
    " " +
    forkBot.toFixed(2) +
    " " +
    (forkLeft + 28).toFixed(2) +
    " " +
    compare.cy.toFixed(2) +
    " " +
    forkLeft.toFixed(2) +
    " " +
    compare.cy.toFixed(2);
  let afterFork = " L " + spineX.toFixed(2) + " " + compare.cy.toFixed(2);
  afterFork += " L " + spineX.toFixed(2) + " " + (compare.y + compare.h - inset).toFixed(2);
  afterFork += " L " + spineX.toFixed(2) + " " + gateY.toFixed(2);
  afterFork += " L " + gateHoldX.toFixed(2) + " " + gateY.toFixed(2);
  afterFork += " L " + gateExitX.toFixed(2) + " " + gateY.toFixed(2);
  afterFork +=
    " C " +
    gateExitX.toFixed(2) +
    " " +
    gateDrop.toFixed(2) +
    " " +
    spineX.toFixed(2) +
    " " +
    gateDrop.toFixed(2) +
    " " +
    spineX.toFixed(2) +
    " " +
    gateDrop.toFixed(2);
  afterFork += " L " + spineX.toFixed(2) + " " + finale.cy.toFixed(2);
  const motion =
    spine +
    failLoop +
    failLoop +
    afterVerify +
    upperFork +
    " L " +
    forkRight.toFixed(2) +
    " " +
    compare.cy.toFixed(2) +
    lowerFork +
    afterFork;
  const display =
    spine +
    failLoop +
    afterVerify +
    upperFork +
    afterFork +
    " M " +
    forkLeft.toFixed(2) +
    " " +
    compare.cy.toFixed(2) +
    " C " +
    (forkLeft + 28).toFixed(2) +
    " " +
    compare.cy.toFixed(2) +
    " " +
    (forkLeft + 28).toFixed(2) +
    " " +
    forkBot.toFixed(2) +
    " " +
    (forkLeft + 56).toFixed(2) +
    " " +
    forkBot.toFixed(2) +
    " L " +
    (forkRight - 56).toFixed(2) +
    " " +
    forkBot.toFixed(2) +
    " C " +
    (forkRight - 28).toFixed(2) +
    " " +
    forkBot.toFixed(2) +
    " " +
    (forkRight - 28).toFixed(2) +
    " " +
    compare.cy.toFixed(2) +
    " " +
    forkRight.toFixed(2) +
    " " +
    compare.cy.toFixed(2);
  return { motion, display };
}
function compactGeo(narrow) {
  const w = narrow ? 280 : 320;
  const h = narrow ? 360 : 480;
  const spineX = narrow ? 34 : 42;
  const inset = narrow ? 16 : 20;
  const verifyR = narrow ? 15 : 18;
  const launch = { y: 8, h: narrow ? 40 : 48, cy: narrow ? 28 : 36 };
  const plan = { y: narrow ? 48 : 58, h: narrow ? 42 : 52, cy: narrow ? 68 : 84 };
  const review = { cy: narrow ? 98 : 126 };
  const verify = { y: narrow ? 112 : 144, h: narrow ? 62 : 74 };
  const verifyCy = narrow ? 142 : 180;
  const failCx = spineX + (narrow ? 36 : 42);
  const passCx = failCx + verifyR * 2 + (narrow ? 12 : 16);
  const planFanX = spineX + (narrow ? 52 : 66);
  const compare = {
    y: narrow ? 180 : 222,
    h: narrow ? 70 : 86,
    cy: narrow ? 214 : 264,
  };
  const forkTop = narrow ? 190 : 236;
  const forkBot = narrow ? 238 : 292;
  const forkLeft = spineX + 22;
  const forkRight = w - 18;
  const gateY = narrow ? 268 : 332;
  const gateHoldX = narrow ? 78 : 96;
  const gateExitX = w - 20;
  const gateDrop = narrow ? 300 : 372;
  const finale = { cy: h - 22 };
  return {
    w,
    h,
    spineX,
    inset,
    launch,
    plan,
    review,
    verify,
    compare,
    finale,
    verifyR,
    verifyCy,
    failCx,
    passCx,
    planFanX,
    forkTop,
    forkBot,
    forkLeft,
    forkRight,
    gateY,
    gateHoldX,
    gateExitX,
    gateDrop,
  };
}
function railOffsets(display, delta) {
  const bits = display.split(/(?=M )/).filter(Boolean);
  let left = "";
  let right = "";
  const live = marblePath.getAttribute("d");
  for (const bit of bits) {
    marblePath.setAttribute("d", bit.trim());
    const bitSamples = samplePath(marblePath, 8);
    left += (left ? " " : "") + offsetSamples(bitSamples, -delta);
    right += (right ? " " : "") + offsetSamples(bitSamples, delta);
  }
  if (live) marblePath.setAttribute("d", live);
  return { left, right };
}
function paintSchematic() {
  if (!schematic || !schematicRails || !marblePath || !factory) return;
  const narrow = factory.clientWidth < 768;
  const geo = compactGeo(narrow);
  const route = trackPaths(geo);
  const rails = railOffsets(route.display, narrow ? 4 : 5);
  schematic.setAttribute("viewBox", "0 0 " + geo.w + " " + geo.h);
  schematic.setAttribute("preserveAspectRatio", "xMidYMid meet");
  schematic.dataset.compact = "true";
  schematicRails.removeAttribute("transform");
  const barX = geo.gateHoldX + 8;
  const barW = Math.max(36, geo.gateExitX - geo.gateHoldX - 16);
  schematicRails.innerHTML =
    railMarkup(rails.left) +
    railMarkup(rails.right) +
    '<rect class="schematic-gate" x="' +
    barX.toFixed(1) +
    '" y="' +
    (geo.gateY - 7).toFixed(1) +
    '" width="' +
    barW.toFixed(1) +
    '" height="14" rx="2"/>';
}
function layoutTrack() {
  if (!factory || !trackSvg || !marblePath || !railsGroup) return;
  const root = factoryBox();
  const width = Math.max(1, factory.clientWidth);
  const height = Math.max(1, factory.scrollHeight, factory.clientHeight);
  trackSvg.setAttribute("viewBox", "0 0 " + width + " " + height);
  trackSvg.setAttribute("width", String(width));
  trackSvg.setAttribute("height", String(height));
  trackSvg.style.width = width + "px";
  trackSvg.style.height = height + "px";
  const launch = stageBox("launch");
  const plan = stageBox("plan");
  const review = stageBox("review");
  const verify = stageBox("verify");
  const compare = stageBox("compare");
  const hold = stageBox("gate");
  const finale = stageBox("finale");
  const cradle = document.querySelector(".launch-cradle");
  const marbleSize = marble ? marble.offsetWidth : 34;
  const inset = marbleSize / 2 + 10;
  const spineX = clamp(width < 768 ? 34 : 56, inset, width - inset);
  if (cradle) {
    cradle.style.left = spineX - launch.x - cradle.offsetWidth / 2 + "px";
  }
  const laneRight = width - inset;
  const verifyR = clamp(
    Math.min((verify.h - inset * 2 - 28) / 2.4, (laneRight - spineX - 56) / 5.4),
    18,
    34,
  );
  const verifyCy = clamp(
    verify.y + verify.h * 0.42,
    verify.y + inset + verifyR,
    verify.y + verify.h - inset - verifyR - 22,
  );
  const loopSpan = verifyR * 4 + 28;
  const loopLeft = clamp(spineX + 32, inset + verifyR, laneRight - loopSpan);
  const failCx = loopLeft + verifyR;
  const passCx = failCx + verifyR * 2 + 28;
  const planFanX = clamp(spineX + Math.min(92, Math.max(48, plan.w * 0.16)), spineX + 36, laneRight - 24);
  const forkTop = compare.y + compare.h * 0.24;
  const forkBot = compare.y + compare.h * 0.76;
  const forkLeft = clamp(spineX + 28, inset, laneRight - 80);
  const forkRight = clamp(Math.min(compare.x + compare.w - 28, laneRight), forkLeft + 72, laneRight);
  const gateY = hold.cy;
  const gateHoldX = clamp(hold.x + hold.w * 0.16, spineX + 36, laneRight - 96);
  const gateExitX = clamp(hold.x + hold.w * 0.84, gateHoldX + 48, laneRight);
  const gateDrop = hold.y + hold.h - inset;
  const route = trackPaths({
    spineX,
    inset,
    launch,
    plan,
    review,
    verify,
    compare,
    finale,
    verifyR,
    verifyCy,
    failCx,
    passCx,
    planFanX,
    forkTop,
    forkBot,
    forkLeft,
    forkRight,
    gateY,
    gateHoldX,
    gateExitX,
    gateDrop,
  });
  const motion = route.motion;
  const display = route.display;
  marblePath.setAttribute("d", motion);
  pathLength = marblePath.getTotalLength();
  const rails = railOffsets(display, 8);
  const left = rails.left;
  const right = rails.right;
  marblePath.setAttribute("d", motion);
  const motionSamples = samplePath(marblePath, 8);
  railsGroup.innerHTML =
    railMarkup(left) +
    railMarkup(right) +
    '<text class="mark-label" x="' +
    failCx.toFixed(1) +
    '" y="' +
    (verifyCy + 5).toFixed(1) +
    '" text-anchor="middle">×</text>' +
    '<text class="mark-label" x="' +
    passCx.toFixed(1) +
    '" y="' +
    (verifyCy + 5).toFixed(1) +
    '" text-anchor="middle">✓</text>';
  beats.launch = nearestLength(motionSamples, spineX, launch.cy);
  beats.plan = nearestLength(motionSamples, planFanX, plan.cy, beats.launch);
  beats.review = nearestLength(motionSamples, spineX, review.cy, beats.plan);
  beats["verify-fail"] = nearestLength(motionSamples, failCx, verifyCy + verifyR, beats.review);
  beats["verify-retry"] = nearestLength(
    motionSamples,
    failCx - verifyR,
    verifyCy,
    beats["verify-fail"],
  );
  beats["verify-pass"] = nearestLength(
    motionSamples,
    passCx + verifyR,
    verifyCy,
    beats["verify-retry"],
  );
  beats.compare = nearestLength(
    motionSamples,
    (forkLeft + forkRight) / 2,
    forkTop,
    beats["verify-pass"],
  );
  beats.inspect = nearestLength(
    motionSamples,
    (forkLeft + forkRight) / 2,
    forkBot,
    beats.compare,
  );
  beats.gate = nearestLength(motionSamples, gateHoldX, gateY, beats.inspect);
  beats.exit = nearestLength(motionSamples, gateExitX, gateY, beats.gate);
  beats.finale = nearestLength(motionSamples, spineX, finale.cy, beats.exit);
  paintSchematic();
  factory.dataset.track = "ready";
  void root;
}
function gateLimit() {
  if (!factory || factory.dataset.gate === "lifted") return pathLength;
  return beats.gate ?? pathLength;
}
function pointOnTrack(length) {
  const at = clamp(length, 0, pathLength);
  const local = marblePath.getPointAtLength(at);
  const svgPoint = trackSvg.createSVGPoint();
  svgPoint.x = local.x;
  svgPoint.y = local.y;
  const screen = svgPoint.matrixTransform(marblePath.getScreenCTM());
  const root = factoryBox();
  return {
    x: screen.x - root.left,
    y: screen.y - root.top,
  };
}
function paintMarble(length, stage) {
  if (!marble || !marblePath || !trackSvg) return;
  length = clamp(length, 0, Math.min(pathLength || length, gateLimit()));
  const point = pointOnTrack(length);
  const x = point.x - marble.offsetWidth / 2;
  const y = point.y - marble.offsetHeight / 2;
  marble.style.transform = "translate(" + x + "px, " + y + "px)";
  currentLength = length;
  if (stage) {
    marble.dataset.stage = stage;
    factory.dataset.stage = stage;
    factory.dataset.beat = stage;
  }
  marble.dataset.pathLength = String(Math.round(length));
}
function mechanismNode(stage) {
  if (stage === "inspect" || stage === "compare") {
    return document.querySelector('[data-track-stage="compare"]');
  }
  if (stage.indexOf("verify") === 0) return document.querySelector('[data-track-stage="verify"]');
  if (stage === "gate" || stage === "exit") return document.querySelector('[data-track-stage="gate"]');
  return document.querySelector('[data-track-stage="' + stage + '"]');
}
function marbleRadius() {
  const size = marble ? Math.max(marble.offsetWidth, marble.offsetHeight) : 34;
  return size / 2;
}
function pointOnScreen(length) {
  if (!marblePath || !trackSvg || !pathLength) return null;
  const at = clamp(length, 0, pathLength);
  const local = marblePath.getPointAtLength(at);
  const ctm = marblePath.getScreenCTM();
  if (!ctm) return null;
  const svgPoint = trackSvg.createSVGPoint();
  svgPoint.x = local.x;
  svgPoint.y = local.y;
  return svgPoint.matrixTransform(ctm);
}
function beatBounds(stage) {
  const length = beats[stage];
  if (length !== 0 && !length) return null;
  const point = pointOnScreen(length);
  if (!point) return null;
  const radius = marbleRadius();
  return {
    left: point.x - radius,
    right: point.x + radius,
    top: point.y - radius,
    bottom: point.y + radius,
    cx: point.x,
    cy: point.y,
  };
}
function mechanismInView(stage) {
  const bounds = beatBounds(stage);
  if (!bounds) return false;
  const radius = marbleRadius();
  const visibleH = Math.min(bounds.bottom, window.innerHeight) - Math.max(bounds.top, 0);
  const visibleW = Math.min(bounds.right, window.innerWidth) - Math.max(bounds.left, 0);
  const centerVisible =
    bounds.cx >= 0 &&
    bounds.cx <= window.innerWidth &&
    bounds.cy >= 0 &&
    bounds.cy <= window.innerHeight;
  return centerVisible && visibleH >= radius && visibleW >= radius;
}
function waitHint(stage) {
  const base = waitCopy[stage];
  if (!base) return "";
  const bounds = beatBounds(stage);
  if (bounds && bounds.bottom < 0) return base.replace("Scroll to", "Scroll back to");
  return base;
}
function whenMechanismInView(stage) {
  return new Promise((resolve) => {
    const token = runId;
    let settled = false;
    function settle(ok) {
      if (settled) return;
      settled = true;
      stopWait();
      resolve(ok && token === runId);
    }
    function applyHint() {
      const hint = waitHint(stage);
      if (!hint) return;
      if (stage.indexOf("verify") === 0) setStatus(verifyStatus, hint);
      else if (stage === "gate" || stage === "exit") setStatus(gateStatus, hint);
      else if (stage === "finale") setStatus(finaleProgress, hint);
      else setStatus(status, hint);
    }
    function check() {
      if (token !== runId) {
        settle(false);
        return;
      }
      if (mechanismInView(stage)) settle(true);
      else applyHint();
    }
    if (mechanismInView(stage)) {
      resolve(token === runId);
      return;
    }
    applyHint();
    const onScroll = () => check();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    const timer = window.setInterval(check, 100);
    waitStop = () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      window.clearInterval(timer);
      if (!settled) {
        settled = true;
        resolve(false);
      }
    };
  });
}
function paintOverview() {
  const interrupted =
    factory?.dataset.gate === "lifted" ||
    factory?.dataset.verify === "canceled" ||
    factory?.dataset.verify === "skipped";
  for (const item of document.querySelectorAll("[data-overview]")) {
    const key = item.dataset.overview;
    const reached =
      key === "compare" ? arrived.has("compare") && arrived.has("inspect") : arrived.has(key);
    item.setAttribute("data-reached", reached ? "true" : "false");
    item.setAttribute("data-state", reached ? "reached" : interrupted ? "unfinished" : "pending");
    if (key === "compare") {
      item.setAttribute("data-compare", arrived.has("compare") ? "true" : "false");
      item.setAttribute("data-inspect", arrived.has("inspect") ? "true" : "false");
    }
  }
}
function noteArrival(stage) {
  if (
    stage === "launch" ||
    stage === "plan" ||
    stage === "review" ||
    stage === "compare" ||
    stage === "inspect" ||
    stage === "gate"
  ) {
    arrived.add(stage);
  }
  if (stage === "verify-pass") arrived.add("verify");
  if ((stage === "exit" || stage === "finale") && factory?.dataset.gate === "lifted") {
    arrived.add("gate");
  }
}
function unfinishedStages() {
  return progressOrder.filter((name) => !arrived.has(name));
}
function finaleCaption() {
  const stage = marble?.dataset.stage ?? "launch";
  const missing = unfinishedStages();
  if (stage !== "finale") {
    if (factory?.dataset.gate === "lifted") {
      return missing.length
        ? "Hold lifted. Unfinished: " + missing.join(", ") + ". A person still decides production."
        : "Sample hold lifted. A person still decides production.";
    }
    if (arrived.has("gate")) {
      return "Marble stopped at the human hold. A person still decides production.";
    }
    if (arrived.has("compare") && arrived.has("inspect")) {
      return "Marble reached Compare and Inspect. Human disposition still missing.";
    }
    if (arrived.has("compare")) {
      return "Marble reached Compare. Inspect still pending. Human disposition still missing.";
    }
    if (arrived.has("verify")) {
      return "Illustrative verify loop finished. Missing-tool fixture stays INCOMPLETE. Human disposition still missing.";
    }
    if (arrived.has("review")) {
      return "Marble reached Review. Human disposition still missing.";
    }
    if (arrived.has("plan")) {
      return "Marble reached Plan. Human disposition still missing.";
    }
    return "Marble at launch. Human disposition still missing.";
  }
  if (missing.length) {
    return (
      "Marble reached the overview. Unfinished: " +
      missing.join(", ") +
      ". A person still decides production."
    );
  }
  return "Marble reached the overview. A person still decides production.";
}
function setProgress(name) {
  if (!factory) return;
  if (name) factory.dataset.progress = name;
  paintOverview();
  const caption = finaleCaption();
  setStatus(finaleProgress, caption);
  const lifted = factory.dataset.gate === "lifted";
  if (lifted || sample.beat === "gate") setStatus(status, caption);
  if (lifted) {
    const message = "Barrier lifted for this sample. A person still decides production.";
    if (gateStatus?.textContent !== message) setStatus(gateStatus, message);
  } else if (sample.beat === "gate") {
    const message = "Hold. A person decides production.";
    if (gateStatus?.textContent !== message) setStatus(gateStatus, message);
  }
}
function waitMs(ms) {
  return new Promise((resolve) => {
    const id = runId;
    const timer = window.setTimeout(() => {
      timers.delete(timer);
      resolve(id === runId);
    }, reduceMotion.matches ? 0 : ms);
    timers.add(timer);
  });
}
function poseLength() {
  const from = beats[sample.from] ?? beats.launch ?? 0;
  let to = beats[sample.to] ?? from;
  to = Math.min(to, gateLimit());
  const start = Math.min(from, gateLimit());
  return start + (to - start) * sample.t;
}
function applyVerifyArrival(stage) {
  if (stage === "verify-fail") {
    factory.dataset.verify = "fail";
    setStatus(verifyLabel, "Pass 1 hits fail.");
    setStatus(verifyMark, "×");
    setStatus(verifyStatus, "Illustrative pass 1 failed. The track loops back.");
  }
  if (stage === "verify-retry") {
    factory.dataset.verify = "retry";
    setStatus(verifyLabel, "Retrying the scripted check.");
    setStatus(verifyMark, "↻");
    setStatus(verifyStatus, "Retrying the scripted check.");
  }
  if (stage === "verify-pass") {
    factory.dataset.verify = "pass";
    setStatus(verifyLabel, "Pass 2 hits pass. Exit open.");
    setStatus(verifyMark, "✓");
    setStatus(
      verifyStatus,
      "Pass 2 passed. The missing-tool fixture stays INCOMPLETE until a person decides.",
    );
  }
}
function travelTo(stage) {
  return new Promise((resolve) => {
    if (!beats[stage] && beats[stage] !== 0) {
      resolve(false);
      return;
    }
    motionId += 1;
    finishMotion(false);
    const id = motionId;
    motionDone = resolve;
    sample.from = sample.beat;
    sample.to = stage;
    sample.t = 0;
    sample.moving = true;
    const rawTarget = beats[stage];
    const landed = rawTarget <= gateLimit() + 1 ? stage : "gate";
    if (reduceMotion.matches) {
      sample.t = 1;
      sample.moving = false;
      sample.beat = landed;
      paintMarble(poseLength(), landed);
      finishMotion(true);
      return;
    }
    const span = Math.abs(Math.min(rawTarget, gateLimit()) - (beats[sample.from] ?? currentLength));
    const duration = Math.max(320, Math.min(1100, span * 0.5));
    let started = performance.now();
    let paused = 0;
    let pauseStarted = 0;
    function frame(now) {
      if (id !== motionId) return;
      if (!mechanismInView(stage)) {
        if (!pauseStarted) pauseStarted = now;
        const hint = waitHint(stage);
        if (hint) {
          if (stage.indexOf("verify") === 0) setStatus(verifyStatus, hint);
          else if (stage === "gate" || stage === "exit") setStatus(gateStatus, hint);
          else if (stage === "finale") setStatus(finaleProgress, hint);
          else setStatus(status, hint);
        }
        requestAnimationFrame(frame);
        return;
      }
      if (pauseStarted) {
        paused += now - pauseStarted;
        pauseStarted = 0;
      }
      const t = Math.min(1, (now - started - paused) / duration);
      const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      sample.t = eased;
      paintMarble(poseLength(), t === 1 ? landed : sample.beat);
      if (t < 1) requestAnimationFrame(frame);
      else {
        sample.t = 1;
        sample.moving = false;
        sample.beat = landed;
        sample.from = landed;
        sample.to = landed;
        finishMotion(true);
      }
    }
    requestAnimationFrame(frame);
  });
}
async function advanceTo(stage, progressName) {
  const id = runId;
  const visible = await whenMechanismInView(stage);
  if (!visible || id !== runId) return false;
  const moved = await travelTo(stage);
  if (!moved || id !== runId) return false;
  if (sample.beat !== stage && stage !== "gate") return false;
  noteArrival(sample.beat);
  applyVerifyArrival(sample.beat);
  if (sample.beat === "plan") {
    setPlanPills("planned");
    factory.dataset.run = "planned";
    setStatus(status, "Plan recorded. Continue down the track.");
  }
  if (sample.beat === "review") {
    factory.dataset.run = "reviewed";
    setStatus(status, "Review recorded. Run the check loop when Verify is in view.");
  }
  if (sample.beat === "compare") {
    setStatus(status, "Compare recorded. Continue to Inspect on the fork.");
  }
  if (sample.beat === "inspect") {
    setStatus(status, "Inspect recorded. Continue to the hold.");
  }
  setProgress(progressName);
  return true;
}
function jumpToPanel(panelId, headingId) {
  const panel = document.getElementById(panelId);
  const heading = document.getElementById(headingId);
  if (!panel) return;
  panel.scrollIntoView({ block: "nearest", behavior: "auto" });
  heading?.focus({ preventScroll: true });
}
function resetSample() {
  if (!factory) return;
  cancelRuns();
  sample.intent = "idle";
  sample.beat = "launch";
  sample.from = "launch";
  sample.to = "launch";
  sample.t = 1;
  sample.moving = false;
  factory.dataset.run = "idle";
  factory.dataset.verify = "idle";
  factory.dataset.gate = "held";
  factory.dataset.stage = "launch";
  factory.dataset.beat = "launch";
  gate?.setAttribute("data-open", "false");
  arrived.clear();
  arrived.add("launch");
  setPlanPills("queued");
  setStatus(status, "Idle. The marble waits at the launch gate.");
  setStatus(verifyStatus, "Verify idle.");
  setStatus(verifyLabel, "Waiting for the scripted check.");
  setStatus(verifyMark, "");
  setStatus(gateStatus, "Hold. A person decides production.");
  if (copy) copy.textContent = "Copy request";
  for (const button of document.querySelectorAll("[data-job]")) {
    button.setAttribute("aria-pressed", "false");
  }
  if (marble) marble.dataset.stage = "launch";
  if (beats.launch || beats.launch === 0) paintMarble(beats.launch, "launch");
  setProgress("launch");
}
function factoryStatusForBeat(beat) {
  if (beat === "review") return "Review recorded. Run the check loop when Verify is in view.";
  if (beat === "plan") return "Plan recorded. Continue down the track.";
  if (beat === "launch") return "Idle. The marble waits at the launch gate.";
  return "Idle. The marble waits at the launch gate.";
}
function resetDownstream() {
  cancelRuns();
  factory.dataset.gate = "held";
  gate?.setAttribute("data-open", "false");
  factory.dataset.verify = "idle";
  arrived.delete("verify");
  arrived.delete("compare");
  arrived.delete("inspect");
  arrived.delete("gate");
  setStatus(verifyStatus, "Verify idle.");
  setStatus(verifyLabel, "Waiting for the scripted check.");
  setStatus(verifyMark, "");
  setStatus(gateStatus, "Hold. A person decides production.");
  const holdBeat = arrived.has("review") ? "review" : arrived.has("plan") ? "plan" : "launch";
  sample.beat = holdBeat;
  sample.from = holdBeat;
  sample.to = holdBeat;
  sample.t = 1;
  sample.moving = false;
  factory.dataset.stage = holdBeat;
  factory.dataset.beat = holdBeat;
  if (marble) marble.dataset.stage = holdBeat;
  if (beats[holdBeat] || beats[holdBeat] === 0) {
    paintMarble(Math.min(beats[holdBeat], gateLimit()), holdBeat);
  } else {
    paintMarble(Math.min(currentLength, gateLimit()), holdBeat);
  }
  setStatus(status, factoryStatusForBeat(holdBeat));
  setProgress(holdBeat === "review" ? "review" : holdBeat === "plan" ? "plan" : "launch");
}
function nextBeat() {
  if (sample.intent === "run") {
    if (!arrived.has("plan")) return "plan";
    if (!arrived.has("review")) return "review";
    return null;
  }
  if (sample.intent === "check") {
    if (factory.dataset.verify !== "fail" && factory.dataset.verify !== "retry" && factory.dataset.verify !== "pass") {
      return "verify-fail";
    }
    if (factory.dataset.verify === "fail") return "verify-retry";
    if (factory.dataset.verify === "retry") return "verify-pass";
    if (!arrived.has("compare")) return "compare";
    if (!arrived.has("inspect")) return "inspect";
    if (!arrived.has("gate")) return "gate";
    return null;
  }
  if (sample.intent === "lift") {
    if (sample.beat !== "exit" && sample.beat !== "finale") return "exit";
    if (sample.beat !== "finale") return "finale";
    return null;
  }
  return null;
}
async function pump() {
  const id = runId;
  while (id === runId) {
    const stage = nextBeat();
    if (!stage) {
      if (sample.intent === "run") sample.intent = "idle";
      if (sample.intent === "check") sample.intent = "idle";
      if (sample.intent === "lift") sample.intent = "idle";
      return;
    }
    const progressName =
      stage === "plan"
        ? "plan"
        : stage === "review"
          ? "review"
          : stage === "verify-pass"
            ? "verify"
            : stage === "compare"
              ? "compare"
              : stage === "inspect"
                ? "inspect"
                : stage === "gate"
                  ? "gate"
                  : stage === "finale"
                    ? "finale"
                    : null;
    const moved = await advanceTo(stage, progressName);
    if (!moved || id !== runId) return;
    if (stage === "plan") {
      setPlanPills("planned");
      if (!(await waitMs(280)) || id !== runId) return;
    }
    if (stage === "verify-fail" || stage === "verify-retry") {
      if (!(await waitMs(420)) || id !== runId) return;
    }
    if (stage === "verify-pass" || stage === "compare" || stage === "inspect") {
      if (!(await waitMs(280)) || id !== runId) return;
    }
    if (stage === "exit") {
      if (!(await waitMs(280)) || id !== runId) return;
    }
  }
}
async function runSample() {
  if (!factory) return;
  resetSample();
  const id = runId;
  sample.intent = "run";
  factory.dataset.run = "running";
  setPlanPills("scoping");
  setStatus(status, "Scripted sample running. Scroll to Plan to continue the sample.");
  await pump();
  if (id !== runId) return;
}
async function runVerify() {
  if (!factory) return;
  resetDownstream();
  const id = runId;
  sample.intent = "check";
  factory.dataset.verify = "queued";
  setStatus(verifyStatus, "Check queued. Scroll to Verify to continue the check.");
  setStatus(verifyLabel, "Waiting for the Verify track.");
  await pump();
  if (id !== runId) return;
}
async function liftGate() {
  if (!factory || !gate) return;
  const verifyPassed = factory.dataset.verify === "pass" && arrived.has("verify");
  const verifyUnfinished =
    !verifyPassed &&
    factory.dataset.verify !== "idle" &&
    factory.dataset.verify !== "skipped" &&
    (factory.dataset.verify === "queued" ||
      factory.dataset.verify === "fail" ||
      factory.dataset.verify === "retry" ||
      sample.intent === "check" ||
      !arrived.has("verify"));
  cancelRuns();
  const id = runId;
  if (verifyUnfinished) {
    factory.dataset.verify = "canceled";
    setStatus(verifyLabel, "Check canceled.");
    setStatus(verifyMark, "");
    setStatus(verifyStatus, "Verify canceled. The missing-tool fixture stays INCOMPLETE.");
  }
  sample.intent = "lift";
  factory.dataset.gate = "lifted";
  gate.setAttribute("data-open", "true");
  setProgress("lifted");
  await pump();
  if (id !== runId) return;
}
function replaySample() {
  resetSample();
  document.getElementById("chapter-launch")?.scrollIntoView({ block: "start", behavior: "auto" });
  document.querySelector("#chapter-launch h1")?.focus({ preventScroll: true });
  runSample();
}
copy?.addEventListener("click", async () => {
  const value = request?.textContent ?? "";
  try {
    await navigator.clipboard.writeText(value);
  } catch {
    const area = document.createElement("textarea");
    area.value = value;
    document.body.append(area);
    area.select();
    document.execCommand("copy");
    area.remove();
  }
  copy.textContent = "Copied";
});
document.getElementById("run-sample")?.addEventListener("click", runSample);
document.getElementById("run-verify")?.addEventListener("click", runVerify);
document.getElementById("lift-gate")?.addEventListener("click", liftGate);
document.getElementById("replay-sample")?.addEventListener("click", replaySample);
for (const button of document.querySelectorAll("[data-job]")) {
  button.addEventListener("click", () => {
    for (const other of document.querySelectorAll("[data-job]")) {
      other.setAttribute("aria-pressed", other === button ? "true" : "false");
    }
    const job = jobs[button.dataset.job];
    if (!job) return;
    jumpToPanel(job.panel, job.heading);
  });
}
let layoutQueued = false;
function syncTrack() {
  if (layoutQueued) return;
  layoutQueued = true;
  requestAnimationFrame(() => {
    layoutQueued = false;
    const moving = sample.moving;
    layoutTrack();
    const length = Math.min(poseLength() || beats.launch || 0, gateLimit());
    paintMarble(length, moving ? sample.beat : marble?.dataset.stage ?? sample.beat);
  });
}
window.addEventListener("resize", syncTrack);
window.addEventListener("load", syncTrack);
if (document.fonts?.ready) document.fonts.ready.then(syncTrack);
if (factory && "ResizeObserver" in window) {
  new ResizeObserver(syncTrack).observe(factory);
}
requestAnimationFrame(() => {
  syncTrack();
  setProgress("launch");
});
`;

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
write("first-visit.js", firstVisitScript);

write(
  "path.html",
  page(
    "Release path",
    "Follow the shared stages, the scripted checks, and the blocked migration gate.",
    "/path",
    "/path",
    `<header class="hero-block"><p class="kicker">Release path</p><h1>Follow the shared stages.</h1></header>${story}${walkthrough()}<p class="decision"><strong>Decision: block</strong><span>No live model was scored. <a href="/definition">Shared definition</a>. <a href="/skills/release-path/SKILL.md">Agent skill</a></span></p>`,
  ),
);

write("definition.yaml", definitionYaml());
assertDefinitionFile(join(root, "definition.yaml"));

write(
  "definition.html",
  page(
    "Shared definition",
    "The stages, checks, and human gate for the invented migration.",
    "/definition",
    "",
    `<header class="hero-block"><p class="kicker">Shared definition</p><h1>One file for the release checks.</h1></header><div class="story"><p>A local setup keeps its own prompts, skills, and stop rules. This page is the shared configuration for the samples on this site. A person and an agent can read the same stages.</p><p>It is a checklist for invented data. It does not run a hosted factory, and it does not score a live model.</p></div>${rail()}<h2>The file an agent can load</h2><pre class="artifact">${esc(definitionYaml())}</pre><p><a href="/definition.yaml">Open definition.yaml</a> · <a href="/path">Follow the stages</a>.</p>`,
  ),
);

write(
  "learnings.html",
  page(
    "Learnings",
    "What this release flow takes from a public description of a software factory.",
    "/learnings",
    "",
    `<header class="hero-block"><p class="kicker">Learnings</p><h1>One shared setup, then define, eval, and improve.</h1></header><div class="story"><p>The flow on this site follows a public description of a software factory: move local agent setups into one shared configuration, so people can define, eval, and improve the work together. That post compares the setup with CI/CD or Terraform for agents. <a href="https://x.com/BHolmesDev/status/2134333098964004961">Read the post</a>.</p><p>The video with that post shows a shared blueprint. Engineering work moves through research, then triage, spec, implement, security check, and review. A merge gate and staging QA come after that. The shared file names the stages. A change that would add, edit, delete, or rename a database migration waits for a person to approve the plan.</p><p>The same video describes skills and tool servers leaving separate computers for one shared environment, with work picked up from that definition. A person can still start the work. The run stays inside the permissions that definition allows.</p></div><h2>What this site uses</h2><ul class="lessons"><li>One definition, published at <a href="/definition">/definition</a>, instead of eleven separate local stops.</li><li>Stages with a continue rule and a stop rule.</li><li>Research before any check that could be mistaken for a release.</li><li>Security check and review as their own stages.</li><li>Eval as a score against a baseline, not a single pass mark.</li><li>A human gate, because this invented change moves a database column.</li><li>An improve stage that writes the lesson into the shared skills.</li></ul><h2>What this site does not do</h2><ul class="lessons"><li>It is not a hosted software factory, and it does not run that product.</li><li>It does not move the work into a cloud sandbox.</li><li>It does not implement, merge, or deploy the migration.</li><li>It does not run staging QA. The sample stops at the gate.</li><li>It does not open a self-improvement pull request on its own.</li><li>It does not score a live model. The samples are scripted.</li></ul><p class="note">A public factory format describes stages, natural-language transitions, and human gates. <a href="https://github.com/warpdotdev/open-factory-spec/blob/main/docs/blueprints.md">Open Factory Spec blueprints</a>. This site uses that shape for a small offline checklist. It does not claim to implement that spec.</p><p><a href="/path">Follow the stages</a>.</p>`,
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
    `<header class="hero-block work"><p class="kicker">Install</p><h1>Install in the host you already use.</h1><p class="lede">Skills deliver instructions and bundled static resources. They do not install a CLI, provision a Worker or run a checkout. Installation does not run tests, download a runtime or perform work by itself.</p></header><section class="host" id="claude"><h2>Claude Code</h2><pre class="artifact">claude plugin marketplace add codebyben001/codebyben.dev
claude plugin install codebyben-skills@codebyben</pre><p>Start a fresh session, then check the skill menu for CodeByBen. If the skill is missing, check that it is enabled, restart, or import the portable folder. Paste a diff only when workspace reads are denied.</p></section><section class="host" id="codex"><h2>Codex</h2><pre class="artifact">codex plugin marketplace add codebyben001/codebyben.dev
codex plugin add codebyben-skills@codebyben</pre><p>Start a fresh session, then check that one CodeByBen skill is listed. If the skill is missing, check that it is enabled, restart, or import the portable folder. Paste a diff only when workspace reads are denied.</p></section><section class="host" id="other"><h2>Other hosts</h2><p><a href="/codebyben.zip">Download codebyben.zip</a></p><p>Unzip the archive and import the <code>codebyben/</code> folder as a local skill. Place it under <code>.agents/skills/codebyben/</code> only where that host documents the convention. Start a fresh session and check the menu. If the skill is missing, check that it is enabled, restart, or import the portable folder. Paste a diff only when workspace reads are denied.</p></section><section class="story"><h2>Version and permissions</h2><p>New installs use CodeByBen 2.0.0. Start a fresh session and check that one CodeByBen skill is enabled. If you see an older copy, save your edits before disabling it.</p><p>Use only authorized local inputs. The skill uses the host permission model. Denied read access returns a gap. The chosen host may use a remote model. The skill never uploads work to a publisher service. A person decides production.</p><p><a href="/guide">Read the guide</a>.</p></section>`,
  ),
);

write(
  "alternatives.html",
  page(
    "Nearby tools",
    "How familiar release, review, eval, and tracing tools relate to these checks.",
    "/alternatives",
    "",
    `<header class="hero-block"><p class="kicker">Nearby tools</p><h1>How these samples sit beside familiar tools.</h1></header><div class="story"><p>Established tools already answer parts of this job. GitHub status checks show whether a pull request passed CI. Braintrust and Promptfoo score a model on a set of cases. Langfuse records what an agent did. CodeRabbit writes review comments on a pull request. Promptfoo can also red-team an LLM app. A software factory keeps the agent setup in one shared configuration, with stages and a human gate.</p><p>The pages here are smaller. Each one is an offline sample of one check, on invented data. They do not replace those products, and they do not score a live model.</p></div><table class="compare"><thead><tr><th>Question</th><th>Familiar tool</th><th>Sample on this site</th></tr></thead><tbody><tr><td>Where does the agent setup live?</td><td><a href="https://x.com/BHolmesDev/status/2134333098964004961">Shared factory configuration</a></td><td><a href="/definition">The definition</a> names the stages and the migration gate. This site is not a hosted factory.</td></tr><tr><td>Did the required checks pass before merge?</td><td><a href="https://docs.github.com/en/pull-requests/reference/status-checks">GitHub status checks</a></td><td>The path ends blocked. A person still decides. These samples are not CI.</td></tr><tr><td>Did a candidate break a task that used to pass?</td><td><a href="https://www.braintrust.dev/foundations/what-is-an-eval">Braintrust evals</a>, <a href="https://www.promptfoo.dev/docs/intro/">Promptfoo</a></td><td><a href="/evalbench">EvalBench</a> holds a scripted candidate after two hidden-test regressions.</td></tr><tr><td>What did the agent do?</td><td><a href="https://langfuse.com/docs/observability/overview">Langfuse tracing</a></td><td><a href="/agentscope">AgentScope</a> shows one synthetic trace that left the planned write.</td></tr><tr><td>What should a reviewer change?</td><td><a href="https://docs.coderabbit.ai/guides/code-review-overview">CodeRabbit review</a></td><td><a href="/tracecanvas">TraceCanvas</a> walks one invented contract change and asks for changes.</td></tr><tr><td>Did the app follow an untrusted instruction?</td><td><a href="https://www.promptfoo.dev/docs/intro/">Promptfoo red teaming</a></td><td><a href="/redline">Redline</a> scans two demo agents. Scan only a system you are authorized to test.</td></tr></tbody></table><p class="note">A familiar tool can cover more ground than the sample beside it. Each sample shows the question that check answers.</p>`,
  ),
);

write(
  "skills/index.html",
  page(
    "Jobs",
    "Six jobs in one CodeByBen skill, with examples, prerequisites and output type.",
    "/skills",
    "/skills",
    `<header class="hero-block work"><p class="kicker">Jobs</p><h1>Six jobs in one skill.</h1><p class="lede">Install once, then paste one request. The skill reads authorized local inputs and returns an inline answer. It does not install a CLI, provision a Worker or run a checkout.</p><p><a class="install" href="/plugin">Install</a> · <a href="${activeSkillHref()}">codebyben/SKILL.md</a></p></header>${[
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
      .join(
        "",
      )}<p>Published samples are invented and scripted. No live model was scored. A person decides production. Historical aliases stay on <a href="/docs#aliases">/docs</a>.</p>`,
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
const items = [...document.querySelectorAll("[data-directory-item]")];
input?.addEventListener("input", () => {
  const query = input.value.trim().toLowerCase();
  for (const item of items) {
    item.hidden = query !== "" && !item.textContent.toLowerCase().includes(query);
  }
});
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
The agent instructions for one tool: when to use it, the command, the expected result, and when to stop.

plugin
The skills stack. Start at the shared definition and the release-path skill, then open a tool skill only for that check.

directory
/docs lists samples, instructions, repositories and demo limits. Use /guide for local checks and /skills for agent instructions.

limit
A boundary that stays true on every page: invented data, scripted samples, no live model score. This site is not a hosted software factory.
`,
);

write("skills/plugin.json", `${JSON.stringify(pluginManifest(origin), null, 2)}\n`);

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
        `${steps(tool.id)}${place}<p class="kicker">Labelled example</p><h1>${esc(tool.name)}</h1><p class="lede">${esc(explain[tool.id].question)}</p><div class="story"><p>${inline(explain[tool.id].example)}</p></div>${board(tool)}<h3>What to conclude</h3><p>${decideHtml(tool)}</p>${tool.id === "evalbench" ? "" : comparisonLink(tool)}<h3>What this does not do</h3><p class="note">${esc(tool.limit)}</p>${links}${sample}`,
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
      `${steps(tool.id)}${place}<p class="kicker">${tool.id === "tracecanvas" ? "Labelled example" : "Evidence"}</p><h1>${esc(tool.name)}</h1><p class="lede">${esc(explain[tool.id].question)}</p><div class="story"><p>${inline(explain[tool.id].example)}</p></div>${board(tool)}<h3>What to conclude</h3><p>${decideHtml(tool)}</p>${tool.id === "evalbench" ? canvasLink : extra}<h3>What this does not do</h3><p class="note">${esc(tool.limit)}</p>${links}${tool.id === "tracecanvas" ? sample : ""}`,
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
      `${steps(tool.id)}<p class="place"><span>${esc(stage.name)} · ${String(index + 1).padStart(2, "0")} / 11</span><a href="${walkthroughHref(tool.id)}">Walkthrough</a><a href="/docs/${tool.id}">Board</a><a href="${activeSkillHref()}">Current skill</a></p><p class="kicker">Routing note</p><h1>${esc(tool.name)}</h1><div class="skill"><section><h2>Job</h2><p>${esc(alias.job)}</p></section><section><h2>Current skill</h2><p>Use <a href="${activeSkillHref()}">codebyben/SKILL.md</a>. This page is a historical routing note. It does not run a checkout.</p></section><section><h2>Example limit</h2><p class="note">${esc(DEMO_LIMITS[tool.id])} ${esc(tool.limit)}</p></section><section><h2>Stop</h2><ul><li>Do not merge or deploy.</li><li>No live model was scored.</li><li>A person decides production.</li></ul></section></div>${links}`,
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
    "Four invented threads keep one artifact each. The cart thread is still working, so it stays off the inbox. The ranked inbox is the production hold, then the missing-price choice, then the tax-label choice. Twelve chat turns on the migration still leave one production decision. The sample person holds production because the checkpoint is still stale. That choice is written back onto the migration artifact.",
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
    `${docketPlace}<p class="kicker">Labelled example</p><h1>${esc(docket.name)}</h1><p class="lede">${esc(docket.question)}</p><div class="story"><p>${esc(docket.example)}</p></div>${docketBoard}<h3>What to conclude</h3><p>${esc(docket.decide)}</p><h3>What this does not do</h3><p class="note">${esc(docket.limit)}</p><p class="next"><span><a href="/path">← Path</a></span><span><a href="/plugin">Plugin →</a></span></p>${docketSample}`,
  ),
);

write(
  "docs/docket.html",
  page(
    `${docket.name} board`,
    docket.decide,
    "/docs/docket",
    "",
    `${docketPlace}<p class="kicker">Evidence</p><h1>${esc(docket.name)}</h1><p class="lede">${esc(docket.question)}</p><div class="story"><p>${esc(docket.example)}</p></div>${docketBoard}<h3>What to conclude</h3><p>${esc(docket.decide)}</p><h3>What this does not do</h3><p class="note">${esc(docket.limit)}</p>`,
  ),
);

write(
  "agents/docket.html",
  page(
    `${docket.name} routing note`,
    "Resume routing note for the Docket example.",
    "/agents/docket",
    "",
    `<p class="place"><span>Add-on · optional</span><a href="/docket">Walkthrough</a><a href="/docs/docket">Board</a><a href="${activeSkillHref()}">Current skill</a></p><p class="kicker">Routing note</p><h1>${esc(docket.name)}</h1><div class="skill"><section><h2>Job</h2><p>Resume</p></section><section><h2>Current skill</h2><p>Use <a href="${activeSkillHref()}">codebyben/SKILL.md</a>. This page is a historical routing note. It does not run a checkout.</p></section><section><h2>Example limit</h2><p class="note">${esc(DEMO_LIMITS.docket)} ${esc(docket.limit)}</p></section><section><h2>Stop</h2><ul><li>Do not merge or deploy.</li><li>No live model was scored.</li><li>A person decides production.</li></ul></section></div>`,
  ),
);

write("skills/docket/SKILL.md", legacyPointer("docket", origin));

const hitch = {
  name: "Hitch",
  line: "Repeats collapse. The triage list can go to a fixer.",
  job: "File the hitch an agent hit.",
  question: "What did the agent hit while working?",
  example:
    "Eight invented reports cover a dropped staging deploy, a package mirror failure, a firewall limit, a Sentry miss, a flaky checkout test, an outdated skill, and Grafana config drift. The checkout flake is filed twice and collapses to one issue. The triage list groups the seven issues by priority. Hitch links the dropped deploy to an invented pull request and does not merge it.",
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
    `${hitchPlace}<p class="kicker">Labelled example</p><h1>${esc(hitch.name)}</h1><p class="lede">${esc(hitch.question)}</p><div class="story"><p>${esc(hitch.example)}</p></div>${hitchBoard}<h3>What to conclude</h3><p>${esc(hitch.decide)}</p><h3>What this does not do</h3><p class="note">${esc(hitch.limit)}</p><p class="next"><span><a href="/path">← Path</a></span><span><a href="/plugin">Plugin →</a></span></p>${hitchSample}`,
  ),
);

write(
  "docs/hitch.html",
  page(
    `${hitch.name} board`,
    hitch.decide,
    "/docs/hitch",
    "",
    `${hitchPlace}<p class="kicker">Evidence</p><h1>${esc(hitch.name)}</h1><p class="lede">${esc(hitch.question)}</p><div class="story"><p>${esc(hitch.example)}</p></div>${hitchBoard}<h3>What to conclude</h3><p>${esc(hitch.decide)}</p><h3>What this does not do</h3><p class="note">${esc(hitch.limit)}</p>`,
  ),
);

write(
  "agents/hitch.html",
  page(
    `${hitch.name} routing note`,
    "Resume routing note for the Hitch example.",
    "/agents/hitch",
    "",
    `<p class="place"><span>Add-on · optional</span><a href="/hitch">Walkthrough</a><a href="/docs/hitch">Board</a><a href="${activeSkillHref()}">Current skill</a></p><p class="kicker">Routing note</p><h1>${esc(hitch.name)}</h1><div class="skill"><section><h2>Job</h2><p>Resume</p></section><section><h2>Current skill</h2><p>Use <a href="${activeSkillHref()}">codebyben/SKILL.md</a>. This page is a historical routing note. It does not run a checkout.</p></section><section><h2>Example limit</h2><p class="note">${esc(DEMO_LIMITS.hitch)} ${esc(hitch.limit)}</p></section><section><h2>Stop</h2><ul><li>Do not merge or deploy.</li><li>No live model was scored.</li><li>A person decides production.</li></ul></section></div>`,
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
    `<header class="hero-block work"><p class="kicker">Guide</p><h1>Take one real input through the answer.</h1><p class="lede">Install in your host, paste one request, inspect the answer, and hand the next decision back to a person.</p></header><ol class="pack"><li><span class="n">01</span><div><b>Install and start a fresh session</b><p>Use the host commands or the portable archive on <a href="/plugin">/plugin</a>. Check the installed version. Then paste <code>${esc(reviewRequest)}</code> with the local change.</p></div></li><li><span class="n">02</span><div><b>Inspect the answer</b><p>Read the outcome, cited evidence, uncertainty and next action in chat. A review cannot grant release permission. A person decides production.</p></div></li><li><span class="n">03</span><div><b>Open the saved review</b><p>Open review.html in the private output folder. Choose review.json from the same folder. If the viewer is unavailable, read the answer in chat.</p></div></li><li><span class="n">04</span><div><b>Hand the next decision back</b><p>Take the remaining decision to a person. Do not resume, merge or deploy from the answer.</p></div></li></ol><section class="story"><h2>If something is refused or missing</h2><ul class="lessons"><li>If the skill is missing, check that it is enabled, restart, or import the portable folder.</li><li>Permission denial: the skill reports a gap and asks for access. Paste a diff only when workspace reads are denied. It does not work around the denial.</li><li>Host model privacy: the chosen host may send the request to a remote model. The skill does not upload work to a publisher service.</li><li>Customization: preferences change emphasis, verbosity and viewer theme only. Load <code>codebyben.preferences.json</code> only when you select it.</li><li>Private mirrors: import a team copy of the archive or a mirrored marketplace from your own approved remote. Skill execution reads bundled files.</li><li>Manual upgrade: export local edits, disable the stale copy in the host manager, install the new version, start a fresh session, then verify one CodeByBen skill. Roll back by re-enabling the retained copy.</li></ul><p>New installs use CodeByBen 2.0.0. Start a fresh session and check that one CodeByBen skill is enabled. If you see an older copy, save your edits before disabling it. The invented migration stays BLOCK because its checkpoint is stale.</p></section>`,
  ),
);

write(
  "steps.html",
  page(
    "Steps",
    "Every stage on the shared release path, in order.",
    "/steps",
    "",
    `<header class="hero-block"><p class="kicker">Steps</p><h1>Every stage, in order.</h1></header><div class="story"><p>Start reads these stages. A stage can stop the sample. Implement and staging QA are named because this site does not run them. The migration gate is where a person decides.</p></div><ol class="pack">${stages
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
    "See which scripted failures a single check misses and why the migration stays blocked.",
    "/benchmarks",
    "",
    `<header class="hero-block"><p class="kicker">Invented benchmark</p><h1>What can a passing check miss?</h1></header><div class="story"><p>A fresh checkpoint lets a person review the change. It doesn't authorize a merge. These invented, scripted cases show what goes wrong when you rely on a single result.</p><p>The shortcuts would have let ${benchmarks.naiveWouldShip} of ${benchmarks.failureCases} failures through. The full checks caught ${benchmarks.pathStoppedFailures} of ${benchmarks.failureCases} and let all ${benchmarks.controlsHeld} of ${benchmarks.controlCases} controls through. The migration stays BLOCK because its checkpoint is stale. A person decides production.</p><p>These results measure the checks. No live model was scored.</p></div><table class="compare"><thead><tr><th>Case</th><th>What a shortcut suggests</th><th>Shared path</th></tr></thead><tbody>${benchmarks.cases
      .map(
        (item) =>
          `<tr><td>${esc(item.question)}</td><td>${esc(item.naive)}</td><td>${esc(item.path)}</td></tr>`,
      )
      .join(
        "",
      )}</tbody></table><p class="note"><a href="/benchmarks.json">Open the saved results</a>. Rerun from the site checkout with <code>node catalog/benchmark.mjs</code> when the tool checkouts are present. Set <code>CODEBYBEN_REPOS</code> if they are not beside the site.</p>`,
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

function copyTree(from, to) {
  mkdirSync(to, { recursive: true });
  for (const name of readdirSync(from)) {
    const src = join(from, name);
    const dest = join(to, name);
    if (statSync(src).isDirectory()) copyTree(src, dest);
    else copyFileSync(src, dest);
  }
}

const built = spawnSync("node", ["scripts/build-plugin.mjs"], { cwd: repoRoot, encoding: "utf8" });
if (built.status !== 0) {
  throw new Error(built.stderr || built.stdout || "plugin build failed");
}

copyTree(
  join(repoRoot, "skills", ACTIVE_SKILLS[0].name),
  join(root, "skills", ACTIVE_SKILLS[0].name),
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
      rewriteNav(path);
      continue;
    }
    if (!name.endsWith(".html")) continue;
    const html = readFileSync(path, "utf8");
    if (html.includes(oldNav)) writeFileSync(path, html.replaceAll(oldNav, newNav));
  }
}
rewriteNav(root);

const exportRoot = mkdtempSync(join(tmpdir(), "codebyben-public-zip-"));
try {
  const exported = join(exportRoot, "export");
  exportSkill({ out: exported });
  copyFileSync(join(exported, "codebyben.zip"), join(root, "codebyben.zip"));
} finally {
  rmSync(exportRoot, { recursive: true, force: true });
}

const formatted = spawnSync(
  "pnpm",
  [
    "exec",
    "prettier",
    "--write",
    ".claude-plugin",
    ".agents/plugins",
    "plugins",
    "skills",
    "catalog/public",
  ],
  { cwd: repoRoot, encoding: "utf8" },
);
if (formatted.status !== 0) {
  throw new Error(formatted.stderr || "prettier failed");
}

console.log(`wrote ${tools.length} tools`);
