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
  AVAILABLE_HOSTS,
  CATALOG_TOOLS,
  DEMO_LIMITS,
  EVALBENCH_COMPARE,
  INVENTORY_SKILLS,
  OWNER_REPOS,
  PROTOCOL_ENDPOINTS,
  SITE_FILES,
  SITE_SCRIPTS,
  SITEMAP_PATHS,
  agentHref,
  boardHref,
  canvasHref,
  skillHref,
  toolTitle,
  walkthroughHref,
} from "./inventory.mjs";
import { STACK_SKILLS, skillFrontMatter } from "./stack.mjs";

if (STACK_SKILLS.join("\n") !== INVENTORY_SKILLS.join("\n")) {
  throw new Error("Inventory skills drifted from the stack");
}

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
  return `<body><div class="frame"><a href="#main" class="skip">Skip to content</a><nav aria-label="Main"><a class="brand" href="/"><b aria-hidden="true">⌁</b>CodeByBen</a><div class="navlinks">${link("/skills", "Jobs")}${link("/plugin", "Install")}${link("/guide", "Guide")}${link("/path", "Examples")}${link("/docs", "Docs")}</div></nav>`;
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
  const samples = CATALOG_TOOLS.map((id) => {
    const title = toolTitle(id);
    const canvas = canvasHref(id);
    const walkthroughLabel =
      id === "tracecanvas" ? "TraceCanvas walkthrough" : `${title} walkthrough`;
    const boardLabel = id === "tracecanvas" ? "TraceCanvas board" : `${title} board`;
    const canvasLink = canvas ? ` <a href="${canvas}">TraceCanvas canvas</a>` : "";
    const compare =
      id === "evalbench"
        ? `<p>Compare the two regressions on the <a href="${EVALBENCH_COMPARE}">hosted board</a> or inspect the <a href="/comparison">saved examples</a>.</p>`
        : "";
    return `<article id="tool-${id}"><h3>${esc(title)}</h3><p><a href="${walkthroughHref(id)}">${esc(walkthroughLabel)}</a> · <a href="${boardHref(id)}">${esc(boardLabel)}</a> · <a href="${agentHref(id)}">${esc(title)} skill</a> · <a href="${skillHref(id)}">${esc(id)}/SKILL.md</a>${canvasLink}</p><p class="note">${esc(DEMO_LIMITS[id])}</p>${compare}</article>`;
  }).join("");
  const repos = OWNER_REPOS.map((item) => {
    const docs = item.docs
      .map((doc) => `<li><a href="${doc.href}">${esc(doc.label)}</a></li>`)
      .join("");
    const direct = item.direct
      .map((file) => `<li><a href="${file.href}">${esc(file.label)}</a></li>`)
      .join("");
    return `<article id="repo-${item.name}"><h3>${esc(item.title)}</h3><p><a href="${item.href}">${esc(item.name)} repository</a> · <a href="${item.readme}">README.md</a></p><p>Public docs and skills</p><ul class="lessons">${docs}</ul><p>Direct files</p><ul class="lessons">${direct}</ul></article>`;
  }).join("");
  const pages = SITEMAP_PATHS.map((path) => {
    const label = path === "/" ? "Release path home" : path;
    return `<li><a href="${path}">${esc(label)}</a></li>`;
  }).join("");
  const skills = INVENTORY_SKILLS.map(
    (name) => `<li><a href="${skillHref(name)}">${esc(name)}/SKILL.md</a></li>`,
  ).join("");
  return `<header class="hero-block"><p class="kicker">Directory</p><h1>Instructions, source, samples, and hosts.</h1><p>Find each tool's sample, instructions and source here. Follow <a href="/guide">/guide</a> to check a local change. Open <a href="/skills">/skills</a> for agent instructions.</p></header><section class="story" id="samples"><h2>Samples</h2><p>For each tool, open the walkthrough, read the results on the board or get the agent instructions. In TraceCanvas the board is the walkthrough. The canvas opens the diagram.</p>${samples}</section><section class="story" id="instructions"><h2>Instructions</h2><p>The agent index lists these 18 skill files.</p><ul class="lessons">${skills}</ul></section><section class="story" id="pages"><h2>Catalog pages</h2><ul class="lessons">${pages}</ul></section><section class="story" id="files"><h2>Definition, benchmarks, and scripts</h2>${linkList(SITE_FILES)}${linkList(SITE_SCRIPTS)}</section><section class="story" id="sources"><h2>Source repositories</h2><p>These links open files on each repository's main branch.</p>${repos}</section><section class="story" id="hosts"><h2>Available hosts</h2>${linkList(AVAILABLE_HOSTS)}<h3>Protocol endpoints</h3><p>Use POST for these endpoints.</p>${linkList(PROTOCOL_ENDPOINTS)}</section><section class="story" id="limits"><h2>Limits</h2><ul class="lessons"><li>CtxPack is precomputed only.</li><li>Foundry is mock, without test execution.</li><li>AgentScope is synthetic, with mock model-step replay only.</li><li>PlugKit is read-only, with a keyword classifier.</li><li>Redline uses bundled demo agents only.</li><li>EvalBench shows mock runs.</li><li>TraceCanvas runs no tests.</li><li>runcard, Baton, CaseQuay, Hold, Docket, and Hitch are local.</li><li>The invented migration decision stays BLOCK. No live model was scored. A person decides production.</li></ul></section>`;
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

const installCommand = "npx skills@latest add codebyben001/codebyben.dev";
const factoryCliCommand = `git clone --depth 1 https://github.com/codebyben001/factory.git "$HOME/.cache/codebyben-factory" && node "$HOME/.cache/codebyben-factory/bin/factory.mjs" init
git -C "$HOME/.cache/codebyben-factory" remote get-url origin
git -C "$HOME/.cache/codebyben-factory" rev-parse HEAD`;
const factoryReuseCommand = `git -C "$HOME/.cache/codebyben-factory" remote get-url origin
git -C "$HOME/.cache/codebyben-factory" rev-parse HEAD
node "$HOME/.cache/codebyben-factory/bin/factory.mjs" init`;
const factoryCliNote =
  "The first line runs `init` as soon as the clone succeeds. Use a fresh destination. Run only the part before `&&` first. Check the origin and revision, inspect the clone and review the project's scripts. Then run the Node command from the approved project. Before reuse, confirm the origin and revision still match. Never update the checkout without approval.";
const factoryReuseLead =
  "For an existing checkout, check the two Git results before you run the last line.";
const setupCommand =
  "curl -fsSL https://codebyben.dev/setup-checkouts.sh -o /tmp/codebyben-setup.sh && . /tmp/codebyben-setup.sh";
const setupInspectNote =
  "This line downloads and runs a script. Run the part before `&&` on its own. Inspect `/tmp/codebyben-setup.sh` before you source it.";
const releasePathCommands = `cd "$CODEBYBEN_REPOS/codebyben.dev"
bash catalog/prepare-release-path.sh
node catalog/release-path.mjs
node catalog/benchmark.mjs`;
const releasePathOnly = `cd "$CODEBYBEN_REPOS/codebyben.dev"
bash catalog/prepare-release-path.sh
node catalog/release-path.mjs`;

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
      "Waiting decision: May this database change move to production? A later question, Should checkout stop when a price is missing?, blocks backfill.",
    extra: "Leave backfill stopped. Do not resume work automatically.",
    status: "BLOCK",
  },
];

function jobPreview(job, selected) {
  return `<article class="job-preview" id="job-${job.id}" data-job-panel="${job.id}"${selected ? "" : ""}><div><h3>${esc(job.label)}</h3><p class="caption">${esc(job.example)}</p><p>${esc(job.request)}</p></div><div><p>${esc(job.answer)}</p><p>${esc(job.extra)}</p><p class="outcome"><strong>Status: ${esc(job.status)}</strong> A person decides production.</p></div></article>`;
}

function firstVisit() {
  return `<header class="hero-block work"><h1>Review the change in front of you.</h1><p class="lede">Give your agent a change, a spec or saved results. It shows the evidence and what still needs a person.</p><div class="actions"><a class="install" href="/plugin">Install</a><div class="request"><p id="request-text">${esc(reviewRequest)}</p><button type="button" id="copy-request">Copy request</button><p class="caption">This site does not ask for a PR URL, credentials or code.</p></div></div><figure class="sample-hero"><figcaption>Invented example. Existing TraceCanvas fixture. No tests run on that canvas.</figcaption><pre class="artifact">${esc(traceLine)}</pre><p>The proposed guard rejects queued old events that omit schemaVersion, yet still accepts a v2 event with no amount. Request changes.</p><p class="outcome">A person decides production.</p></figure></header><section class="jobs" aria-labelledby="job-preview-heading"><h2 id="job-preview-heading">Six job previews</h2><p>These invented examples use existing scripted evidence. They are separate from your own request.</p><div class="job-switch" role="group" aria-label="Job previews">${jobs
    .map(
      (job, index) =>
        `<button type="button" data-job="${job.id}" aria-pressed="${index === 0 ? "true" : "false"}">${esc(job.label)}</button>`,
    )
    .join("")}</div>${jobs.map((job, index) => jobPreview(job, index === 0)).join("")}</section>`;
}

const firstVisitScript = `document.documentElement.classList.add("js");
const buttons = [...document.querySelectorAll("[data-job]")];
const panels = [...document.querySelectorAll("[data-job-panel]")];
function showJob(id) {
  for (const button of buttons) {
    button.setAttribute("aria-pressed", button.dataset.job === id ? "true" : "false");
  }
  for (const panel of panels) {
    panel.hidden = panel.dataset.jobPanel !== id;
  }
}
if (buttons[0]) showJob(buttons[0].dataset.job);
for (const button of buttons) {
  button.addEventListener("click", () => showJob(button.dataset.job));
}
const copy = document.getElementById("copy-request");
const request = document.getElementById("request-text");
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
claude plugin install codebyben-skills@codebyben</pre><p>Start a fresh session, then check the skill menu for CodeByBen. If the host cannot load the skill, paste the diff into the request.</p></section><section class="host" id="codex"><h2>Codex</h2><pre class="artifact">codex plugin marketplace add codebyben001/codebyben.dev
codex plugin add codebyben-skills@codebyben</pre><p>Start a fresh session, then check that one CodeByBen skill is listed. If the host cannot load the skill, paste the diff into the request.</p></section><section class="host" id="other"><h2>Other hosts</h2><p><a href="/codebyben.zip">Download codebyben.zip</a></p><p>Unzip the archive and import the <code>codebyben/</code> folder as a local skill. Place it under <code>.agents/skills/codebyben/</code> only where that host documents the convention. Start a fresh session and check the menu. If import cannot load assets, keep a pasted-diff fallback and a text-only answer.</p></section><section class="story"><h2>Version and permissions</h2><p>This candidate archive is version <code>2.0.0</code>. Public marketplace commands that name <code>codebyben001/codebyben.dev</code> still install the live remote. Until a separately approved release those commands deliver v1, not this candidate. Do not treat unverified v2 behavior as live. After install, check the version in the host plugin list.</p><p>Use only authorized local inputs. The skill uses the host permission model. Denied read access returns a gap. The chosen host may use a remote model. The skill never uploads work to a publisher service. A person decides production.</p><p><a href="/guide">Read the guide</a>.</p></section>`,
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
    `<header class="hero-block work"><p class="kicker">Jobs</p><h1>Six jobs in one skill.</h1><p class="lede">Install once, then paste one request. The skill reads authorized local inputs and returns an inline answer. It does not install a CLI, provision a Worker or run a checkout.</p><p><a class="install" href="/plugin">Install</a></p></header>${[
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
      )}<p>Published samples are invented and scripted. No live model was scored. A person decides production.</p><h2>Skill files</h2><ul class="lessons">${INVENTORY_SKILLS.map(
      (name) => `<li><a href="/skills/${name}/SKILL.md">${esc(name)}/SKILL.md</a></li>`,
    ).join("")}</ul>`,
  ),
);

write(
  "docs/index.html",
  page(
    "Directory",
    "One map of instructions, source, samples, hosts, and limits.",
    "/docs",
    "/docs",
    directoryPage(),
  ),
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

write(
  "skills/plugin.json",
  `${JSON.stringify(
    {
      name: "codebyben-skills",
      description:
        "Skills for the CodeByBen release path. Samples are scripted. No live model was scored.",
      start: "https://codebyben.dev/skills/start/SKILL.md",
      skills: STACK_SKILLS.map((name) => ({
        name,
        url: `https://codebyben.dev/skills/${name}/SKILL.md`,
      })),
    },
    null,
    2,
  )}\n`,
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
        `${steps(tool.id)}${place}<h1>${esc(tool.name)}</h1><p class="lede">${esc(explain[tool.id].question)}</p><div class="story"><p>${inline(explain[tool.id].example)}</p></div>${board(tool)}<h3>What to conclude</h3><p>${decideHtml(tool)}</p>${tool.id === "evalbench" ? "" : comparisonLink(tool)}<h3>What this does not do</h3><p class="note">${esc(tool.limit)}</p>${links}${sample}`,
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
      `${steps(tool.id)}${place}<h1>${esc(tool.name)}</h1><p class="lede">${esc(explain[tool.id].question)}</p><div class="story"><p>${inline(explain[tool.id].example)}</p></div>${board(tool)}<h3>What to conclude</h3><p>${decideHtml(tool)}</p>${tool.id === "evalbench" ? canvasLink : extra}<h3>What this does not do</h3><p class="note">${esc(tool.limit)}</p>${links}${tool.id === "tracecanvas" ? sample : ""}`,
    ),
  );

  write(
    `agents/${tool.id}.html`,
    page(
      `${tool.name} skill`,
      tool.skillWhen,
      `/agents/${tool.id}`,
      "",
      `${steps(tool.id)}<p class="place"><span>${esc(stage.name)} · ${String(index + 1).padStart(2, "0")} / 11</span><a href="${toolHref(tool)}">Walkthrough</a><a href="/docs/${tool.id}">Board</a><a href="/skills/${tool.id}/SKILL.md">Skill file</a></p><h1>${esc(tool.name)}</h1><div class="skill"><section><h2>When</h2><p>${esc(tool.whenBody ?? tool.skillWhen)}</p></section><section><h2>Run</h2>${tool.id === "tracecanvas" ? `<p>${esc(tool.command)}</p>` : ""}<pre class="artifact">${esc(runBlock(tool))}</pre></section><section><h2>Expect</h2><ul>${tool.skillExpect.map((item) => `<li>${esc(item)}</li>`).join("")}</ul></section><section><h2>Stop</h2><ul>${[...tool.skillStop, "Do not merge or deploy.", "No live model was scored."].map((item) => `<li>${esc(item)}</li>`).join("")}</ul></section></div>${links}`,
    ),
  );

  const skill = `---
name: ${tool.id}
description: ${tool.skillWhen}
---

# ${tool.name}

${tool.job}

Stage: ${stageFor(tool.id).name}

## When

${tool.whenBody ?? tool.skillWhen}

## Run

${tool.id === "tracecanvas" ? `${tool.command}\n\n` : ""}\`\`\`
${runBlock(tool)}
\`\`\`

## Expect

${tool.skillExpect.map((item) => `- ${item}`).join("\n")}

## Stop

${tool.skillStop.map((item) => `- ${item}`).join("\n")}
- Do not merge or deploy.
- No live model was scored.

Source: ${tool.repo}
Board: https://codebyben.dev/docs/${tool.id}
Plugin: https://codebyben.dev/plugin
`;
  write(`skills/${tool.id}/SKILL.md`, skill);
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
  limit:
    "The stack includes this skill. Running the tool is optional. The default contributor checkout skips its repository. DOCKET_LIVE=1 exits without calling a model.",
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
    `${docketPlace}<h1>${esc(docket.name)}</h1><p class="lede">${esc(docket.question)}</p><div class="story"><p>${esc(docket.example)}</p></div>${docketBoard}<h3>What to conclude</h3><p>${esc(docket.decide)}</p><h3>What this does not do</h3><p class="note">${esc(docket.limit)}</p><p class="next"><span><a href="/path">← Path</a></span><span><a href="/plugin">Plugin →</a></span></p>${docketSample}`,
  ),
);

write(
  "docs/docket.html",
  page(
    `${docket.name} board`,
    docket.decide,
    "/docs/docket",
    "",
    `${docketPlace}<h1>${esc(docket.name)}</h1><p class="lede">${esc(docket.question)}</p><div class="story"><p>${esc(docket.example)}</p></div>${docketBoard}<h3>What to conclude</h3><p>${esc(docket.decide)}</p><h3>What this does not do</h3><p class="note">${esc(docket.limit)}</p>`,
  ),
);

write(
  "agents/docket.html",
  page(
    `${docket.name} skill`,
    docket.skillWhen,
    "/agents/docket",
    "",
    `<p class="place"><span>Add-on · optional</span><a href="/docket">Walkthrough</a><a href="/docs/docket">Board</a><a href="/skills/docket/SKILL.md">Skill file</a></p><h1>${esc(docket.name)}</h1><div class="skill"><section><h2>When</h2><p>${esc(docket.skillWhen)}</p></section><section><h2>Run</h2><pre class="artifact">${esc(docket.command)}</pre></section><section><h2>Expect</h2><ul>${docket.skillExpect.map((item) => `<li>${esc(item)}</li>`).join("")}</ul></section><section><h2>Stop</h2><ul>${[...docket.skillStop, "Do not merge or deploy.", "No live model was scored."].map((item) => `<li>${esc(item)}</li>`).join("")}</ul></section></div>`,
  ),
);

write(
  "skills/docket/SKILL.md",
  `---
name: docket
description: Rank the decisions that need a person, using one artifact per thread.
---

# Docket

Rank the decisions that need a person.

This skill is included in the default skills install. Running Docket stays optional.

## When

A thread has produced chat, and a person still needs to choose. Production approval is one decision.

## Run

\`\`\`
${docket.command}
\`\`\`

## Expect

- cart stays off the inbox
- ranked inbox is migration, missing-price, receipt-copy
- migration keeps one production decision after twelve chat turns
- the recorded choice is hold
- after the choice the inbox is missing-price, receipt-copy

## Stop

- Do not treat chat turns as extra production decisions.
- Do not merge or deploy.
- Do not report a live-model score.
- No live model was scored.

Source: ${docket.repo}
Board: https://codebyben.dev/docs/docket
Walkthrough: https://codebyben.dev/docket
`,
);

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
  limit:
    "The stack includes this skill. Running the tool is optional. The default contributor checkout skips its repository. Hitch does not scan machines or run a hosted fleet.",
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
    `${hitchPlace}<h1>${esc(hitch.name)}</h1><p class="lede">${esc(hitch.question)}</p><div class="story"><p>${esc(hitch.example)}</p></div>${hitchBoard}<h3>What to conclude</h3><p>${esc(hitch.decide)}</p><h3>What this does not do</h3><p class="note">${esc(hitch.limit)}</p><p class="next"><span><a href="/path">← Path</a></span><span><a href="/plugin">Plugin →</a></span></p>${hitchSample}`,
  ),
);

write(
  "docs/hitch.html",
  page(
    `${hitch.name} board`,
    hitch.decide,
    "/docs/hitch",
    "",
    `${hitchPlace}<h1>${esc(hitch.name)}</h1><p class="lede">${esc(hitch.question)}</p><div class="story"><p>${esc(hitch.example)}</p></div>${hitchBoard}<h3>What to conclude</h3><p>${esc(hitch.decide)}</p><h3>What this does not do</h3><p class="note">${esc(hitch.limit)}</p>`,
  ),
);

write(
  "agents/hitch.html",
  page(
    `${hitch.name} skill`,
    hitch.skillWhen,
    "/agents/hitch",
    "",
    `<p class="place"><span>Add-on · optional</span><a href="/hitch">Walkthrough</a><a href="/docs/hitch">Board</a><a href="/skills/hitch/SKILL.md">Skill file</a></p><h1>${esc(hitch.name)}</h1><div class="skill"><section><h2>When</h2><p>${esc(hitch.skillWhen)}</p></section><section><h2>Run</h2><pre class="artifact">${esc(hitch.command)}</pre></section><section><h2>Expect</h2><ul>${hitch.skillExpect.map((item) => `<li>${esc(item)}</li>`).join("")}</ul></section><section><h2>Stop</h2><ul>${[...hitch.skillStop, "Do not merge or deploy.", "No live model was scored."].map((item) => `<li>${esc(item)}</li>`).join("")}</ul></section></div>`,
  ),
);

write(
  "skills/hitch/SKILL.md",
  `---
name: hitch
description: ${hitch.skillWhen}
---

# Hitch

File the hitch an agent hit.

This skill is included in the default skills install. Running Hitch stays optional.

## When

${hitch.skillWhen}

## Run

\`\`\`
${hitch.command}
\`\`\`

## Expect

${hitch.skillExpect.map((item) => `- ${item}`).join("\n")}

## Stop

${hitch.skillStop.map((item) => `- ${item}`).join("\n")}
- Do not merge or deploy.
- Do not put secrets in a report.
- Do not scan a system you were not asked to test.
- Do not start a hosted fleet service.
- No live model was scored.

Source: https://github.com/codebyben001/hitch
Board: https://codebyben.dev/docs/hitch
Walkthrough: https://codebyben.dev/hitch
`,
);

write(
  "skills/release-path/SKILL.md",
  `---
name: release-path
description: Follow the shared release definition and report the blocked migration gate.
---

# Release path

## When

A change needs the shared definition, the stages in order, and one blocked decision.

## Run

Read https://codebyben.dev/definition.yaml first.

These commands need the codebyben.dev site checkout and the eleven tool checkouts. They are for contributors rerunning the invented sample. Fetch them with this command. It sets CODEBYBEN_REPOS. Installing Factory Core does not clone them.

${setupInspectNote}

\`\`\`
${setupCommand}
\`\`\`

Then run the release path from the site checkout.

\`\`\`
${releasePathOnly}
\`\`\`

## Expect

- Decision BLOCK
- Checker passed
- No live model was scored
- The migration gate stays closed until a person decides

## Stop

- Do not merge or deploy.
- If a check drifts, report the missing evidence and stop.
- Do not treat a skipped stage as a pass. This site does not implement or deploy the migration, and it does not run staging QA.
- A person makes the release decision.

Stages: ${stages.map((stage) => stage.name).join(", ")}.
Order: ${tools.map((tool) => tool.name).join(", ")}.
Definition: https://codebyben.dev/definition.yaml
Start: https://codebyben.dev/skills/start/SKILL.md
Plugin: https://codebyben.dev/plugin
`,
);

write(
  "skills/start/SKILL.md",
  `---
name: start
description: Use when someone describes a change, a release, a migration, a review, a plugin, or what to do next in ordinary language. Restate the request, run the shared checks that apply, stop at the human gate, and name the next build.
---

# Start

The user does not need to name a tool.

## When

Use this for an unstructured request about shipping, checking, reviewing, installing the stack, or continuing the work.

## Run

1. Restate the request in one sentence.
2. Read the shared definition at https://codebyben.dev/definition.yaml.
3. Use the existing skills if the stack is already installed. For a first install, use \`${installCommand}\`. Skills copy instructions. They do not install the Factory Core CLI. A trusted local change uses the factory skill. A person who must run the CLI clones the GitHub repository and runs Node:

${factoryCliNote}

\`\`\`
${factoryCliCommand}
\`\`\`

${factoryReuseLead}

\`\`\`
${factoryReuseCommand}
\`\`\`

\`@codebyben/factory\` is not published on npm. Day 1 always runs review, retained eval, TypeScript/correctness, and PR proof. \`init\` and \`prove\` collect that local evidence only. Detect staging. If staging is missing, help set it up. The user authorizes secrets. Do not invent credentials. Detection is not consent to deploy. Staging runs only through an explicit \`stage\` after successful proof. If staging is still unavailable, keep the proof path mandatory. Do not use production as staging.

4. The invented migration sample still uses the shared definition and the release-path skill. If the site checkout and the eleven tool checkouts are present, contributors can run the invented release path. Fetch those checkouts with this command. It sets CODEBYBEN_REPOS. ${setupInspectNote}

\`\`\`
${setupCommand}
\`\`\`

\`\`\`
${releasePathCommands}
\`\`\`

5. If those checkouts are missing, read https://codebyben.dev/llms.txt and the published samples, and say the invented local commands were not run.
6. Route a trusted local change to the factory skill. Route the invented sample to the release-path skill. Walk only the stages the request touches. Do not skip the migration gate. On the invented migration, the decision stays BLOCK.
7. Stop. Do not merge or deploy production unless the user explicitly allows it for that request and the change is shown with proof.
8. Use \`next\` to name one action and the evidence it should produce.

## Expect

- One restated request
- On the invented migration, decision BLOCK
- A real local check uses the same checks, stops at the human gate, and is not a live model score
- No live model was scored
- One next step

## Stop

- Do not ask the user to name each tool.
- Do not merge or deploy unless the user explicitly allows it for that request and the change is shown with proof.
- Do not scan a system the user is not authorized to test.
- A person makes the release decision.
- If the request is only "what should we build next", use the next skill.

Plugin: https://codebyben.dev/plugin
`,
);

write(
  "skills/next/SKILL.md",
  `---
name: next
description: Use after a release check, or when someone asks what to build next. Name one next build from the shared path and the last benchmark. Do not merge or deploy.
---

# Next

Recommend one action.

## When

A check has finished, or the user asks what to build next.

## Run

1. Read the last decision. On the invented migration, the decision is BLOCK because the checkpoint is still stale.
2. For the blocked migration, ask for a checkpoint that includes the late write. A person still decides whether to proceed.
3. If asked what to build next, recommend checking one real local change with the tool checkouts present. Identify the missing evidence and stop for a person's decision.
4. Explain why this step comes next and when to stop.

## Expect

- One next step
- The reason it is next
- The stop condition

## Stop

- Do not merge or deploy.
- Do not treat the invented benchmark as a live-model score.
- Do not start a new product.
- A person makes the release decision.

Benchmark: https://codebyben.dev/benchmarks
`,
);

write(
  "skills/setup/SKILL.md",
  `---
name: setup
description: Use once after the CodeByBen stack is installed. Confirm the start skill is present and point the agent at it. Do not ask a setup questionnaire.
---

# Setup

Skills copy instructions. They do not install the Factory Core CLI. A person who must run the CLI clones https://github.com/codebyben001/factory and runs Node. This skill does not install the stack again.

## When

The stack was just installed, or the start skill did not load.

## Run

1. Confirm the start skill is loaded for this agent.
2. Check that the installed skills came from \`codebyben001/codebyben.dev\`.
3. Name any missing skill from this list: ${STACK_SKILLS.join(", ")}.
4. Tell the user to describe the change in ordinary language.
5. Open the start skill.

## Expect

- The start skill is present
- The skill origin is codebyben001/codebyben.dev
- Missing names are listed
- No questionnaire

## Stop

- Do not merge or deploy.
- Do not install the stack from this skill.
- Do not install a second copy of the same skills in the same agent.

Plugin: https://codebyben.dev/plugin
`,
);

write(
  "skills/factory/SKILL.md",
  `---
name: factory
description: Run Factory Core on a trusted local change. Collect local proof and stop at the human gate.
---

# Factory

Prove a trusted local change with Factory Core.

## When

A person asked to check a trusted local change, or the start skill routed a real repository here.

## Run

1. Restate the request in one sentence.
2. Inspect the project scripts before any command runs.
3. A person who must run the CLI clones the GitHub repository and runs Node:

${factoryCliNote}

\`\`\`
${factoryCliCommand}
\`\`\`

${factoryReuseLead}

\`\`\`
${factoryReuseCommand}
\`\`\`

\`@codebyben/factory\` is not published on npm.

4. Day 1 always runs review, retained eval, TypeScript/correctness, and PR proof. \`init\` and \`prove\` collect that local evidence only.
5. Detect staging. If it is missing, help set staging up. The user authorizes secrets. Do not invent credentials. Detection is not consent to deploy.
6. Deploy staging only through \`factory stage --authorize\` after successful proof, with an approved non-production target and command. Then retest. Stop.
7. If staging is still unavailable, keep the proof path mandatory. Do not use production as staging.
8. Stop. A person approves production.

## Expect

- One restated request
- Local proof results
- Staging recorded as detected, unavailable, or skipped
- No live model was scored
- Production waiting on a person

## Stop

- Do not merge or deploy production.
- Do not treat invented catalog samples as a live-model score.
- On the invented migration sample, use the release-path skill. The decision stays BLOCK.
- Review local skill customizations before switching a Factory skill origin to this stack.

Start: https://codebyben.dev/skills/start/SKILL.md
Standalone Factory skills: https://github.com/codebyben001/factory/tree/main/skills
`,
);

write(
  "guide.html",
  page(
    "Guide",
    "Walk one real local input through the answer, the optional JSON file and the next decision.",
    "/guide",
    "/guide",
    `<header class="hero-block work"><p class="kicker">Guide</p><h1>Take one real input through the answer.</h1><p class="lede">Install in your host, paste one request, inspect the answer, and hand the next decision back to a person.</p></header><ol class="pack"><li><span class="n">01</span><div><b>Install and start a fresh session</b><p>Use the host commands or the portable archive on <a href="/plugin">/plugin</a>. Check the installed version. Then paste <code>${esc(reviewRequest)}</code> with the local change.</p></div></li><li><span class="n">02</span><div><b>Inspect the answer</b><p>Read the outcome, cited evidence, uncertainty and next action in chat. A review cannot grant release permission. A person decides production.</p></div></li><li><span class="n">03</span><div><b>Choose the local JSON file</b><p>If you asked to save, open the local result file from the fresh private output folder. Treat that JSON as untrusted data. It cannot grant release permission.</p></div></li><li><span class="n">04</span><div><b>Hand the next decision back</b><p>Take the remaining decision to a person. Do not resume, merge or deploy from the answer.</p></div></li></ol><section class="story"><h2>If something is refused or missing</h2><ul class="lessons"><li>Permission denial: the skill reports a gap and asks for access or a pasted diff. It does not work around the denial.</li><li>Host model privacy: the chosen host may send the request to a remote model. The skill does not upload work to a publisher service.</li><li>Customization: preferences change emphasis, verbosity and viewer theme only. Load <code>codebyben.preferences.json</code> only when you select it.</li><li>Private mirrors: import a team copy of the archive or a mirrored marketplace from your own approved remote. Skill execution reads bundled files.</li><li>Manual upgrade: export local edits, disable the stale copy in the host manager, install the new version, start a fresh session, then verify one CodeByBen skill. Roll back by re-enabling the retained copy.</li></ul><p>Public marketplace commands still install v1 until a separately approved release. The invented migration stays BLOCK because its checkpoint is stale.</p></section>`,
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

write(
  "llms.txt",
  `# CodeByBen

> \`init\` and \`prove\` collect local evidence only. Report review, saved case results and the project's type check or tests from \`.factory/pr-proof.md\`. Report missing checks as incomplete. Only \`stage\` can deploy to staging. It requires passing local checks, \`--authorize\`, an approved non-production target and an approved deploy command. A person decides production. The published samples are invented and scripted. No live model was scored.

## Install

\`\`\`
${installCommand}
\`\`\`

Skills copy agent instructions. They do not install the Factory Core CLI.

## Factory Core CLI

${factoryCliNote}

\`\`\`
${factoryCliCommand}
\`\`\`

${factoryReuseLead}

\`\`\`
${factoryReuseCommand}
\`\`\`

\`@codebyben/factory\` is not published on npm. The factory skill is part of this stack.

## Contributors

Fetch the site checkout and the eleven tools into one directory. This command sets CODEBYBEN_REPOS. ${setupInspectNote}

\`\`\`
${setupCommand}
\`\`\`

Then run the invented release path from the site checkout.

\`\`\`
${releasePathCommands}
\`\`\`

## Definition

- https://codebyben.dev/definition.yaml

## Directory

Use /docs for samples and source, /guide for local checks and /skills for agent instructions.

- https://codebyben.dev/docs
- https://codebyben.dev/llms.txt

## Samples

${SITEMAP_PATHS.filter((path) => path !== "/docs")
  .map((path) => `- https://codebyben.dev${path === "/" ? "/" : path}`)
  .join("\n")}

## Skills

${INVENTORY_SKILLS.map((name) => `- https://codebyben.dev/skills/${name}/SKILL.md`).join("\n")}

## Source

${OWNER_REPOS.map((item) => `- ${item.href}\n- ${item.readme}`).join("\n")}

## Hosts

${AVAILABLE_HOSTS.map((item) => `- ${item.href}`).join("\n")}
- https://ctxpack.codebyben.dev/api/health
- https://agentscope.codebyben.dev/api/meta
- ${EVALBENCH_COMPARE}

## Protocol endpoints

Both endpoints below return HTTP 405 for GET and expect POST.

${PROTOCOL_ENDPOINTS.map((item) => `- ${item.href}`).join("\n")}

## Limits

- CtxPack: precomputed only
- Foundry: mock without test execution
- AgentScope: synthetic with mock model-step replay only
- PlugKit: read-only with a keyword classifier
- Redline: bundled demo agents only
- EvalBench: mock
- TraceCanvas: runs no tests
- runcard, Baton, CaseQuay, Hold, Docket, and Hitch: local

## Optional add-on

Docket ranks decisions that need a person. The skill is in the default install. Running Docket stays optional.

Hitch files the hitch an agent hit. The skill is in the default install. Running Hitch stays optional.

## Rule

The published samples are invented and scripted. No live model was scored. A person makes the release decision. Do not merge or deploy.
`,
);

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

const skillNames = STACK_SKILLS;
const seen = new Set();
for (const name of skillNames) {
  const text = readFileSync(join(root, "skills", name, "SKILL.md"), "utf8");
  const front = skillFrontMatter(text);
  if (front.name !== name) throw new Error(`Skill front matter drifted for ${name}`);
  if (seen.has(front.name)) throw new Error(`Duplicate skill name ${front.name}`);
  seen.add(front.name);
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

const built = spawnSync("node", ["scripts/build-plugin.mjs"], { cwd: repoRoot, encoding: "utf8" });
if (built.status !== 0) {
  throw new Error(built.stderr || built.stdout || "plugin build failed");
}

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
