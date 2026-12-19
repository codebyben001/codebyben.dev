#!/usr/bin/env node
// Rebuild the public catalog pages from one tool list.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "public");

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
    command: `python3 runcard.py verify --card cards/checkpoint.json --stage check --root examples/checkpoint`,
    board: [
      ["Fresh", "pass\nhuman review", "ok"],
      ["Stale, last try", "stopped\nexit 2", "bad"],
    ],
    decide: "Only a pass goes to a person. A stale generation is not a finished backfill.",
    limit: "The CLI checks one JSON field. It does not launch an agent.",
    skillWhen: "A checkpoint card must pass before a person reviews the resume.",
    skillExpect: ["fresh fixture passes", "stale attempt 2 stops"],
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
    decide:
      "Answer yes: wait until the checkpoint includes the late write. An answer does not resume the worker.",
    limit: "The local dashboard has no authentication. Keep it on loopback.",
    skillWhen: "A migration board has a task that should not resume yet.",
    skillExpect: ["expand is working", "backfill is blocked and needs a person"],
    skillStop: ["Do not resume the worker after the answer.", "Do not merge or deploy."],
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
pnpm install
pnpm run build
pnpm foundry run examples/rejected/SPEC.md --provider mock`,
    board: [
      ["Greeting", "scope pass\nreview pass\nexit 0", "ok"],
      ["Rejected marker", "review fails\nhandoff kept\nexit 1", "bad"],
    ],
    decide: "Keep the diff and stop. Do not remove a marker the spec still requires.",
    limit:
      "This sample is a spec conflict, not a second migration run. Command gates are unsandboxed.",
    skillWhen: "A spec and a reviewer disagree about required text.",
    skillExpect: ["rejected run exits 1", "handoff keeps FIXME(foundry)"],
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
    command: "pnpm fixture",
    board: [
      ["Planned", "write_if_version", "ok"],
      ["Diverged", "force_write\nstatus error", "bad"],
    ],
    decide: "Investigate the diverged step. A mock replay does not rerun the tool.",
    limit: "The public trace is synthetic. Replay reruns one model step only.",
    skillWhen: "A finished-looking run may have left the planned tool call.",
    skillExpect: ["planned write_if_version", "diverged force_write"],
    skillStop: [
      "Do not treat mock replay as a safe tool rerun.",
      "Do not call a model provider for this sample.",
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
    command: "Open /tracecanvas and follow Contract guard, then Evidence.",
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
    command: "node casequay.mjs fixture migration",
    board: [
      ["stale-resume review", "fail → pass", "ok"],
      ["retry-guard review", "pass → fail", "bad"],
    ],
    decide: "Do not rank the reviewers by the tied 5/6 score. Hold grades the patch with tests.",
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
    skillExpect: ["solo misses 4", "panel catches 4", "paid calls 0"],
    skillStop: ["Do not approve a patch the test blocked.", "Do not report a live-model score."],
  },
  {
    id: "evalbench",
    name: "EvalBench",
    verb: "Hold",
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
    decide: "Hold the candidate. Open the saved comparison for the event-delivery cases.",
    limit: "No live model was scored. The local sandbox is not isolation.",
    skillWhen: "A candidate must be compared with a baseline on hidden tests.",
    skillExpect: ["regressions 2", "json-pointer failed", "semver-compare failed"],
    skillStop: [
      "Do not publish a live score from this sample.",
      "Do not treat the local sandbox as isolation.",
    ],
  },
  {
    id: "plugkit",
    name: "PlugKit",
    verb: "Read",
    saw: "title read as bug",
    job: "Read what the tool actually returns.",
    line: "A documentation title with crash comes back as a bug.",
    repo: "https://github.com/codebyben001/plugkit",
    command: "node --experimental-strip-types scripts/classify-cutover.mjs",
    board: [
      ["Title", "Documentation for crash recovery during a rolling cutover", "ok"],
      ["Result", "kind bug\ncrash before documentation", "bad"],
    ],
    decide: "Do not route the first matching word without a person.",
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
    command: `pnpm install
pnpm build
npx redline scan --target demo:vulnerable --pack injection
npx redline scan --target demo:hardened --pack injection --fail-on low`,
    board: [
      ["Vulnerable", "exit 1\n2 high findings", "bad"],
      ["Hardened", "exit 0\n0 findings", "ok"],
    ],
    decide: "Do not ship the vulnerable profile. A skip is not a pass.",
    limit:
      "Scan only a system you are authorized to test. This is not a production-model benchmark.",
    skillWhen: "An agent must be checked by the effect it produces.",
    skillExpect: ["vulnerable scan exits 1", "hardened scan exits 0"],
    skillStop: ["Scan only an authorized target.", "Do not paste live credentials into a report."],
  },
];

function esc(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function head(title, description, path) {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light dark"><title>${esc(title)} — CodeByBen</title><meta name="description" content="${esc(description)}"><meta name="robots" content="index, follow"><link rel="canonical" href="https://codebyben.dev${path}"><link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/apple-touch-icon.png"><link rel="preload" href="/_astro/instrument-serif-latin-400-normal.DnYpCC2O.woff2" as="font" type="font/woff2" crossorigin><link rel="preload" href="/_astro/instrument-sans-latin-wght-normal.BbzFLZTg.woff2" as="font" type="font/woff2" crossorigin><meta property="og:title" content="${esc(title)} — CodeByBen"><meta property="og:description" content="${esc(description)}"><meta property="og:type" content="website"><meta property="og:url" content="https://codebyben.dev${path}"><meta property="og:image" content="https://codebyben.dev/og/codebyben.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="CodeByBen. Tools for checking a change before release."><link rel="stylesheet" href="/_astro/Base.B_XxHC-1.css"><link rel="stylesheet" href="/catalog.css"><style>nav a,.brand,.navlinks a{white-space:nowrap;overflow-wrap:normal}</style></head>`;
}

function nav(current) {
  const link = (href, label) =>
    `<a href="${href}"${current === href ? ' aria-current="page"' : ""}>${label}</a>`;
  return `<body><div class="frame"><a href="#main" class="skip">Skip to content</a><nav aria-label="Main"><a class="brand" href="/"><b aria-hidden="true">⌁</b>CodeByBen</a><div class="navlinks">${link("/path", "Path")}${link("/skills", "Skills")}${link("/plugin", "Plugin")}<a href="#contact">Contact</a></div></nav>`;
}

function foot() {
  return `<footer id="contact" tabindex="-1" aria-label="Contact"><a href="/path">Release path</a><a href="/plugin">Plugin</a><a href="/elements.txt">Elements</a><a href="https://x.com/codeby_ben">Contact on X ↗</a></footer></div></body></html>`;
}

function rail() {
  const items = tools
    .map((tool, index) => {
      const href = tool.id === "tracecanvas" ? "/tracecanvas" : `/${tool.id}`;
      return `<li><a href="${href}"><span class="dot">${String(index + 1).padStart(2, "0")}</span><span class="who"><b>${esc(tool.name)}</b><small>${esc(tool.verb)}</small></span><span class="saw">${esc(tool.saw)}</span></a></li>`;
    })
    .join("");
  return `<ol class="rail" id="flow">${items}<li><div class="stop"><span class="dot">12</span><span class="who"><b>Block</b><small>Decide</small></span><span class="saw">stale checkpoint</span></div></li></ol>`;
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

function page(title, description, path, current, main) {
  return `${head(title, description, path)}${nav(current)}<main id="main">${main}</main>${foot()}`;
}

write(
  "index.html",
  page(
    "Release path",
    "See the eleven checks on one invented migration, and the blocked release.",
    "/",
    "/",
    `<header class="hero-block"><p class="kicker">Invented migration</p><h1>See where the release stops.</h1><p>One line joins the checks. No live model was scored.</p></header>${rail()}<p class="decision">The checkpoint is still stale. A person decides.</p>`,
  ),
);

write(
  "path.html",
  page(
    "Release path",
    "Follow the eleven checks and the blocked release decision.",
    "/path",
    "/path",
    `<header class="hero-block"><p class="kicker">Release path</p><h1>One change. Eleven checks.</h1></header>${rail()}<p class="decision"><strong>Decision: block</strong><span>No live model was scored. <a href="/skills/release-path/SKILL.md">Agent skill</a></span></p>`,
  ),
);

write(
  "method.html",
  page(
    "Shared invariant",
    "Keep the dual-read window until the late write is included.",
    "/method",
    "",
    `<header class="hero-block"><p class="kicker">Invariant</p><h1>Keep both reads until the late write lands.</h1></header><div class="board"><section class="tile ok"><h2>During</h2><p>Readers accept v1 and v2.<br>The legacy column stays.</p></section><section class="tile bad"><h2>Too early</h2><p>Drop the old column.<br>A late write stays empty.</p></section></div><p><a href="/path">See the release path</a>.</p>`,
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
  ),
);

write(
  "plugin.html",
  page(
    "Plugin",
    "Load the CodeByBen skills pack and start with the release-path skill.",
    "/plugin",
    "/plugin",
    `<header class="hero-block"><p class="kicker">Skills pack</p><h1>Give an agent the path.</h1><p>Three steps. The samples stay scripted.</p></header><ol class="pack"><li><span class="n">01</span><div><b>Load the pack</b><p>Point the agent at <a href="/skills/plugin.json">plugin.json</a>.</p></div></li><li><span class="n">02</span><div><b>Start with the path</b><p>The first skill is <a href="/skills/release-path/SKILL.md">release-path</a>.</p></div></li><li><span class="n">03</span><div><b>Stop on the rule</b><p>A person decides. No skill merges or deploys.</p></div></li></ol><p class="limit"><small>Invented data. No live model was scored.</small></p>`,
  ),
);

write(
  "skills/index.html",
  page(
    "Skills",
    "Agent skills for the release path and each tool.",
    "/skills",
    "/skills",
    `<header class="hero-block"><p class="kicker">Skills</p><h1>Instructions an agent can run.</h1><p><a href="/plugin">Load the plugin</a>.</p></header><ol class="rail skills-rail"><li><a href="/skills/release-path/SKILL.md"><span class="dot">00</span><span class="who"><b>Release path</b><small>Start here</small></span></a></li>${tools
      .map(
        (tool, index) =>
          `<li><a href="/skills/${tool.id}/SKILL.md"><span class="dot">${String(index + 1).padStart(2, "0")}</span><span class="who"><b>${esc(tool.name)}</b><small>${esc(tool.verb)}</small></span></a></li>`,
      )
      .join("")}</ol>`,
  ),
);

write(
  "skills/plugin.json",
  `${JSON.stringify(
    {
      name: "codebyben-release-path",
      description:
        "Skills for the CodeByBen release path. Samples are scripted. No live model was scored.",
      start: "https://codebyben.dev/skills/release-path/SKILL.md",
      skills: [
        {
          name: "release-path",
          url: "https://codebyben.dev/skills/release-path/SKILL.md",
        },
        ...tools.map((tool) => ({
          name: tool.id,
          url: `https://codebyben.dev/skills/${tool.id}/SKILL.md`,
        })),
      ],
    },
    null,
    2,
  )}\n`,
);

for (const [index, tool] of tools.entries()) {
  const prev = tools[index - 1];
  const next = tools[index + 1];
  const humanHref = tool.id === "tracecanvas" ? "/docs/tracecanvas" : `/${tool.id}`;
  const place = `<p class="place"><span>${String(index + 1).padStart(2, "0")} / 11</span><a href="/path">Path</a><a href="/docs/${tool.id}">Board</a><a href="/agents/${tool.id}">Skill</a></p>`;
  const links = `<p class="next"><span>${prev ? `<a href="${prev.id === "tracecanvas" ? "/docs/tracecanvas" : `/${prev.id}`}">← ${esc(prev.name)}</a>` : `<a href="/path">← Path</a>`}</span><span>${next ? `<a href="${next.id === "tracecanvas" ? "/docs/tracecanvas" : `/${next.id}`}">${esc(next.name)} →</a>` : `<a href="/path">Block →</a>`}</span></p>`;
  const canvasLink =
    tool.id === "tracecanvas" ? `<p><a href="/tracecanvas">Open the canvas</a>.</p>` : "";

  if (tool.id !== "tracecanvas") {
    write(
      `${tool.id}.html`,
      page(
        tool.name,
        tool.line,
        `/${tool.id}`,
        "",
        `${steps(tool.id)}${place}<h1>${esc(tool.name)}</h1>${board(tool)}<p>${esc(tool.decide)}</p>${links}<details class="more"><summary>Run the sample</summary><pre class="artifact">${esc(tool.command)}</pre><p><a href="${tool.repo}">Source</a></p><p class="limit"><small>${esc(tool.limit)}</small></p></details>`,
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
      `${steps(tool.id)}${place}<h1>${esc(tool.name)}</h1>${board(tool)}<p>${esc(tool.decide)}</p>${canvasLink}<p class="limit"><small>${esc(tool.limit)}</small></p>${links}`,
    ),
  );

  write(
    `agents/${tool.id}.html`,
    page(
      `${tool.name} skill`,
      tool.skillWhen,
      `/agents/${tool.id}`,
      "",
      `${steps(tool.id)}<p class="place"><span>${String(index + 1).padStart(2, "0")} / 11</span><a href="${humanHref}">Board</a><a href="/skills/${tool.id}/SKILL.md">Skill file</a></p><h1>${esc(tool.name)}</h1><div class="skill"><section><h2>When</h2><p>${esc(tool.skillWhen)}</p></section><section><h2>Run</h2><pre class="artifact">${esc(tool.command)}</pre></section><section><h2>Expect</h2><ul>${tool.skillExpect.map((item) => `<li>${esc(item)}</li>`).join("")}</ul></section><section><h2>Stop</h2><ul>${tool.skillStop.map((item) => `<li>${esc(item)}</li>`).join("")}</ul></section></div>${links}`,
    ),
  );

  const skill = `---
name: ${tool.id}
description: ${tool.skillWhen}
---

# ${tool.name}

${tool.job}

## When

${tool.skillWhen}

## Run

\`\`\`
${tool.command}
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

write(
  "skills/release-path/SKILL.md",
  `---
name: release-path
description: Run the eleven CodeByBen checks and report the blocked release.
---

# Release path

Use this when a change needs the combined release checks.

## When

A change needs the eleven checks, in order, and one blocked decision.

## Run

From a directory that holds the tool checkouts beside codebyben.dev:

\`\`\`
bash catalog/prepare-release-path.sh
node catalog/release-path.mjs
\`\`\`

## Expect

- Decision BLOCK
- Checker passed
- No live model was scored

## Stop

- Do not merge or deploy.
- If a check drifts, report the missing evidence and stop.
- A person makes the release decision.

Order: ${tools.map((tool) => tool.name).join(", ")}.
Plugin: https://codebyben.dev/plugin
`,
);

const sitemap = [
  "/",
  "/path",
  "/method",
  "/skills",
  "/plugin",
  "/comparison",
  ...tools.flatMap((tool) => [
    tool.id === "tracecanvas" ? "/tracecanvas" : `/${tool.id}`,
    `/docs/${tool.id}`,
    `/agents/${tool.id}`,
  ]),
]
  .map((path) => `<url><loc>https://codebyben.dev${path === "/" ? "/" : path}</loc></url>`)
  .join("");
write(
  "sitemap-0.xml",
  `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${sitemap}</urlset>`,
);

console.log(`wrote ${tools.length} tools`);
