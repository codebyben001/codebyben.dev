export const OWNER = "codebyben001";

export const V1_SKILL_PIN = "73f99ee434c1bdf6bde5506ccbfb8d07912fc276";

export const DEFAULT_SITE_ORIGIN = "https://codebyben.dev";

export function siteOrigin(value = process.env.PUBLIC_SITE_ORIGIN || DEFAULT_SITE_ORIGIN) {
  return String(value).replace(/\/$/, "");
}

export function siteUrl(path, origin = siteOrigin()) {
  const clean = path === "/" ? "/" : path;
  return `${siteOrigin(origin)}${clean}`;
}

export const ACTIVE_SKILLS = [
  {
    name: "codebyben",
    href: "/skills/codebyben/SKILL.md",
    description:
      "Use when reviewing a change visually, planning a spec, verifying readiness, comparing results, inspecting agent actions, or resuming blocked work.",
    proposed: true,
  },
];

export const TASKS = [
  {
    id: "review",
    label: "Review",
    request: "Review this change visually. Show me what could break.",
    aliases: ["ctxpack", "tracecanvas", "hold"],
  },
  {
    id: "plan",
    label: "Plan",
    request: "Plan this spec.",
    aliases: ["foundry"],
  },
  {
    id: "verify",
    label: "Verify",
    request: "What would keep this from shipping?",
    aliases: ["release-path", "factory", "runcard"],
  },
  {
    id: "compare",
    label: "Compare",
    request: "What got worse between these two files?",
    aliases: ["casequay", "evalbench"],
  },
  {
    id: "inspect",
    label: "Inspect",
    request: "Did this trace stay in scope?",
    aliases: ["agentscope", "plugkit", "redline"],
  },
  {
    id: "resume",
    label: "Resume",
    request: "What needs my decision?",
    aliases: ["baton", "docket", "hitch"],
  },
];

export const ENTRY_JOB = "entry and permissions";

export const HISTORICAL_ALIASES = [
  { name: "start", job: ENTRY_JOB, task: "entry" },
  { name: "setup", job: ENTRY_JOB, task: "entry" },
  { name: "next", job: ENTRY_JOB, task: "entry" },
  { name: "release-path", job: "Verify", task: "verify" },
  { name: "factory", job: "Verify", task: "verify" },
  { name: "ctxpack", job: "Review", task: "review" },
  { name: "runcard", job: "Verify", task: "verify" },
  { name: "baton", job: "Resume", task: "resume" },
  { name: "foundry", job: "Plan", task: "plan" },
  { name: "agentscope", job: "Inspect", task: "inspect" },
  { name: "plugkit", job: "Inspect", task: "inspect" },
  { name: "redline", job: "Inspect", task: "inspect" },
  { name: "tracecanvas", job: "Review", task: "review" },
  { name: "casequay", job: "Compare", task: "compare" },
  { name: "hold", job: "Review", task: "review" },
  { name: "evalbench", job: "Compare", task: "compare" },
  { name: "docket", job: "Resume", task: "resume" },
  { name: "hitch", job: "Resume", task: "resume" },
].map((item) => ({
  ...item,
  path: `/skills/${item.name}/SKILL.md`,
  github: `https://github.com/${OWNER}/codebyben.dev/blob/${V1_SKILL_PIN}/skills/${item.name}/SKILL.md`,
}));

export const INVENTORY_SKILLS = HISTORICAL_ALIASES.map((item) => item.name);

export const ORIGINAL_SITEMAP_PATHS = [
  "/",
  "/path",
  "/definition",
  "/learnings",
  "/method",
  "/skills",
  "/plugin",
  "/guide",
  "/steps",
  "/benchmarks",
  "/alternatives",
  "/comparison",
  "/ctxpack",
  "/docs/ctxpack",
  "/agents/ctxpack",
  "/runcard",
  "/docs/runcard",
  "/agents/runcard",
  "/baton",
  "/docs/baton",
  "/agents/baton",
  "/foundry",
  "/docs/foundry",
  "/agents/foundry",
  "/agentscope",
  "/docs/agentscope",
  "/agents/agentscope",
  "/plugkit",
  "/docs/plugkit",
  "/agents/plugkit",
  "/redline",
  "/docs/redline",
  "/agents/redline",
  "/tracecanvas",
  "/docs/tracecanvas",
  "/agents/tracecanvas",
  "/casequay",
  "/docs/casequay",
  "/agents/casequay",
  "/hold",
  "/docs/hold",
  "/agents/hold",
  "/evalbench",
  "/docs/evalbench",
  "/agents/evalbench",
  "/docket",
  "/docs/docket",
  "/agents/docket",
  "/hitch",
  "/docs/hitch",
  "/agents/hitch",
];

export const SITEMAP_PATHS = [...ORIGINAL_SITEMAP_PATHS, "/docs"];

export const PATH_TOOLS = [
  "ctxpack",
  "runcard",
  "baton",
  "foundry",
  "agentscope",
  "plugkit",
  "redline",
  "tracecanvas",
  "casequay",
  "hold",
  "evalbench",
];

export const ADDON_TOOLS = ["docket", "hitch"];

export const CATALOG_TOOLS = [...PATH_TOOLS, ...ADDON_TOOLS];

export const ALLOWED_HOSTS = [
  "codebyben.dev",
  "www.codebyben.dev",
  "factory.codebyben.dev",
  "ctxpack.codebyben.dev",
  "foundry.codebyben.dev",
  "agentscope.codebyben.dev",
  "plugkit.codebyben.dev",
  "redline.codebyben.dev",
  "evalbench.codebyben.dev",
];

export const EXAMPLE_HOSTS = [
  {
    label: "CtxPack demo",
    href: "https://ctxpack.codebyben.dev",
    note: "Precomputed only. Health is /api/health.",
  },
  {
    label: "Foundry demo",
    href: "https://foundry.codebyben.dev",
    note: "Mock review. The hosted demo does not execute tests.",
  },
  {
    label: "AgentScope demo",
    href: "https://agentscope.codebyben.dev",
    note: "Synthetic trace. Meta is /api/meta. Replay is a mock model step only.",
  },
  {
    label: "PlugKit demo",
    href: "https://plugkit.codebyben.dev",
    note: "Read-only demo. The classifier is a keyword heuristic.",
  },
  {
    label: "Redline demo",
    href: "https://redline.codebyben.dev",
    note: "Bundled demo agents only.",
  },
  {
    label: "EvalBench demo",
    href: "https://evalbench.codebyben.dev",
    note: "Mock board.",
  },
];

export const AVAILABLE_HOSTS = [
  {
    label: "CodeByBen site",
    href: "https://codebyben.dev",
    note: "Public catalog. TraceCanvas runs on this host.",
  },
  ...EXAMPLE_HOSTS,
];

export const PROTOCOL_ENDPOINTS = [
  {
    label: "CtxPack pack endpoint",
    href: "https://ctxpack.codebyben.dev/api/pack",
    note: "GET returns 405. The endpoint expects POST.",
  },
  {
    label: "PlugKit MCP endpoint",
    href: "https://plugkit.codebyben.dev/mcp",
    note: "GET returns 405. The endpoint expects POST.",
  },
];

export const EVALBENCH_COMPARE =
  "https://evalbench.codebyben.dev/compare?base=11111111-1111-4111-8111-111111111111&candidate=22222222-2222-4222-8222-222222222222";

export const DEMO_LIMITS = {
  ctxpack: "Precomputed only.",
  foundry: "Mock, without test execution.",
  agentscope: "Synthetic, with mock model-step replay only.",
  plugkit: "Read-only, with a keyword classifier.",
  redline: "Bundled demo agents only.",
  evalbench: "The board shows mock runs.",
  tracecanvas: "Runs no tests.",
  runcard: "Local.",
  baton: "Local.",
  casequay: "Local.",
  hold: "Local.",
  docket: "Local.",
  hitch: "Local.",
};

export const DEMO_LIMIT_LINES = [
  "CtxPack is precomputed only.",
  "Foundry is mock, without test execution.",
  "AgentScope is synthetic, with mock model-step replay only.",
  "PlugKit is read-only, with a keyword classifier.",
  "Redline uses bundled demo agents only.",
  "EvalBench shows mock runs.",
  "TraceCanvas runs no tests.",
  "runcard, Baton, CaseQuay, Hold, Docket, and Hitch are local.",
  "The invented migration decision stays BLOCK. No live model was scored. A person decides production.",
];

const factoryTransportFiles = [
  "/versions/0.1.0-preview.19",
  "/versions/0.1.0-preview.20",
  "/versions/0.1.0-preview.21",
  "/versions/0.1.0-preview.22",
].flatMap((factoryTransportScope) =>
  [
    ".well-known/agent-skills/index.json",
    "artifacts/codebyben-checkpoint.zip",
    "artifacts/codebyben-factory.zip",
    "artifacts/codebyben-threads.zip",
  ].map((path) => ({
    label: "Factory immutable transport " + path,
    href: factoryTransportScope + "/" + path,
    file: factoryTransportScope.slice(1) + "/" + path,
    directory: false,
  })),
);

const reviewTransportFiles = [
  "/review/versions/2.0.0",
  "/review/versions/2.0.1",
  "/review/versions/2.1.0-preview.1",
  "/review/versions/2.1.0-preview.2",
  "/review/versions/2.1.0-preview.3",
].flatMap((scope) =>
  [
    ".well-known/agent-skills/index.json",
    "artifacts/codebyben.zip",
    "codebyben.zip",
    "manifest.json",
  ].map((path) => ({
    label: "Review immutable scope " + path,
    href: scope + "/" + path,
    file: scope.slice(1) + "/" + path,
    directory: false,
  })),
);

export const SITE_FILES = [
  ...reviewTransportFiles,
  {
    label: "Factory preferred discovery descriptor",
    href: "/.well-known/agent-skills/index.json",
    file: ".well-known/agent-skills/index.json",
    directory: false,
  },
  ...factoryTransportFiles,
  {
    label: "Factory skills 0.1.0-preview.22 (ZIP)",
    href: "/codebyben-factory-0.1.0-preview.22.zip",
    file: "codebyben-factory-0.1.0-preview.22.zip",
    directory: false,
  },
  {
    label: "Factory skills 0.1.0-preview.21 (ZIP)",
    href: "/codebyben-factory-0.1.0-preview.21.zip",
    file: "codebyben-factory-0.1.0-preview.21.zip",
    directory: false,
  },
  {
    label: "Factory skills 0.1.0-preview.20 (ZIP)",
    href: "/codebyben-factory-0.1.0-preview.20.zip",
    file: "codebyben-factory-0.1.0-preview.20.zip",
    directory: false,
  },
  {
    label: "Factory skills 0.1.0-preview.19 (ZIP)",
    href: "/codebyben-factory-0.1.0-preview.19.zip",
    file: "codebyben-factory-0.1.0-preview.19.zip",
    directory: false,
  },
  {
    label: "Factory skills 0.1.0-preview.17 (ZIP)",
    href: "/codebyben-factory-0.1.0-preview.17.zip",
    file: "codebyben-factory-0.1.0-preview.17.zip",
    directory: false,
  },
  {
    label: "Factory skills 0.1.0-preview.16 (ZIP)",
    href: "/codebyben-factory-0.1.0-preview.16.zip",
    file: "codebyben-factory-0.1.0-preview.16.zip",
    directory: false,
  },
  {
    label: "Factory skills 0.1.0-preview.15 (ZIP)",
    href: "/codebyben-factory-0.1.0-preview.15.zip",
    file: "codebyben-factory-0.1.0-preview.15.zip",
    directory: false,
  },
  {
    label: "Factory skills 0.1.0-preview.14 (ZIP)",
    href: "/codebyben-factory-0.1.0-preview.14.zip",
    file: "codebyben-factory-0.1.0-preview.14.zip",
    directory: false,
  },
  {
    label: "Factory skills 0.1.0-preview.13 (ZIP)",
    href: "/codebyben-factory-0.1.0-preview.13.zip",
    file: "codebyben-factory-0.1.0-preview.13.zip",
    directory: false,
  },
  {
    label: "Factory skills 0.1.0-preview.12 (ZIP)",
    href: "/codebyben-factory-0.1.0-preview.12.zip",
    file: "codebyben-factory-0.1.0-preview.12.zip",
    directory: false,
  },
  {
    label: "Factory skills 0.1.0-preview.11 (ZIP)",
    href: "/codebyben-factory-0.1.0-preview.11.zip",
    file: "codebyben-factory-0.1.0-preview.11.zip",
    directory: false,
  },
  {
    label: "Factory skill discovery index",
    href: "/.well-known/skills/index.json",
    file: ".well-known/skills/index.json",
  },
  {
    label: "Factory assembly line animation",
    href: "/factory-line.js",
    file: "factory-line.js",
  },
  { label: "Shared definition", href: "/definition.yaml", file: "definition.yaml" },
  { label: "Benchmark results", href: "/benchmarks.json", file: "benchmarks.json" },
  { label: "Checkout script", href: "/setup-checkouts.sh", file: "setup-checkouts.sh" },
  { label: "Legacy Factory CLI installer", href: "/install.sh", file: "install.sh" },
  { label: "Agent index", href: "/llms.txt", file: "llms.txt" },
  { label: "Element names", href: "/elements.txt", file: "elements.txt" },
  { label: "Sitemap index", href: "/sitemap-index.xml", file: "sitemap-index.xml" },
  { label: "Sitemap", href: "/sitemap-0.xml", file: "sitemap-0.xml" },
];

// Preserve historical files in SITE_FILES even when the public directory
// no longer promotes them as an installation path.
export const DIRECTORY_FILES = SITE_FILES.filter((item) => item.directory !== false);

export const SITE_SCRIPTS = [
  {
    label: "catalog/prepare-release-path.sh",
    href: "https://github.com/codebyben001/codebyben.dev/blob/main/catalog/prepare-release-path.sh",
  },
  {
    label: "catalog/release-path.mjs",
    href: "https://github.com/codebyben001/codebyben.dev/blob/main/catalog/release-path.mjs",
  },
  {
    label: "catalog/benchmark.mjs",
    href: "https://github.com/codebyben001/codebyben.dev/blob/main/catalog/benchmark.mjs",
  },
  {
    label: "catalog/check-definition.mjs",
    href: "https://github.com/codebyben001/codebyben.dev/blob/main/catalog/check-definition.mjs",
  },
  {
    label: "catalog/setup-checkouts.sh",
    href: "https://github.com/codebyben001/codebyben.dev/blob/main/catalog/setup-checkouts.sh",
  },
];

export const KEEP_REACHABLE = [
  "/docs",
  "/skills/plugin.json",
  "/llms.txt",
  "/sitemap-0.xml",
  "/definition",
  "/definition.yaml",
  "/benchmarks",
  "/benchmarks.json",
  "/install.sh",
  "/setup-checkouts.sh",
];

function blob(repo, path, ref = "main") {
  return `https://github.com/${OWNER}/${repo}/blob/${ref}/${path}`;
}

function siteSkillBlob(path) {
  return blob("codebyben.dev", path, V1_SKILL_PIN);
}

function repo(name, title, docs, direct) {
  return {
    name,
    title,
    href: `https://github.com/${OWNER}/${name}`,
    readme: blob(name, "README.md"),
    docs: docs.map((path) => ({
      path,
      href:
        name === "codebyben.dev" && path.startsWith("skills/")
          ? siteSkillBlob(path)
          : blob(name, path),
      label: path,
    })),
    direct: direct.map((path) => ({ path, href: blob(name, path), label: path })),
  };
}

export const OWNER_REPOS = [
  repo(
    "codebyben.dev",
    "CodeByBen site",
    [
      "AGENTS.md",
      "LICENSE",
      "catalog/README.md",
      ...HISTORICAL_ALIASES.map((item) => `skills/${item.name}/SKILL.md`),
    ],
    [
      "AGENTS.md",
      "LICENSE",
      "README.md",
      "astro.config.ts",
      "eslint.config.js",
      "factory.yaml",
      "package.json",
      "playwright.catalog.config.ts",
      "playwright.config.ts",
      "plugins/codebyben-skills/plugin.json",
      "pnpm-lock.yaml",
      "prettier.config.js",
      "tsconfig.e2e.json",
      "tsconfig.json",
      "tsconfig.tools.json",
      "tsconfig.worker.json",
      "vitest.config.ts",
      "worker-configuration.d.ts",
      "wrangler.jsonc",
    ],
  ),
  repo(
    "factory",
    "Factory",
    ["AGENTS.md", "LICENSE", "skills/start/SKILL.md", "skills/setup/SKILL.md"],
    ["AGENTS.md", "LICENSE", "README.md", "factory.yaml", "install.sh", "package.json"],
  ),
  repo(
    "ctxpack",
    "CtxPack",
    ["CONTRIBUTING.md", "LICENSE", "SECURITY.md", "docs/ARCHITECTURE.md"],
    [
      "CONTRIBUTING.md",
      "LICENSE",
      "README.md",
      "SECURITY.md",
      "eslint.config.js",
      "package.json",
      "pnpm-lock.yaml",
      "pnpm-workspace.yaml",
      "tsconfig.base.json",
      "vitest.config.ts",
    ],
  ),
  repo(
    "runcard",
    "runcard",
    [
      "AGENTS.md",
      "docs/concepts.md",
      "docs/principles.md",
      "docs/recipe.md",
      "docs/workflow.md",
      "plugins/runcard/skills/review-a-patch/SKILL.md",
    ],
    ["AGENTS.md", "README.md", "runcard.py", "runcard_workflow.py"],
  ),
  repo(
    "baton",
    "Baton",
    ["AGENTS.md"],
    ["AGENTS.md", "README.md", "build.mjs", "package-lock.json", "package.json", "tsconfig.json"],
  ),
  repo(
    "foundry",
    "Foundry",
    ["CONTRIBUTING.md", "LICENSE", "SECURITY.md", "docs/ARCHITECTURE.md"],
    [
      "CONTRIBUTING.md",
      "LICENSE",
      "README.md",
      "SECURITY.md",
      "eslint.config.js",
      "package.json",
      "pnpm-lock.yaml",
      "pnpm-workspace.yaml",
      "tsconfig.base.json",
      "vitest.config.ts",
      "wrangler.jsonc",
    ],
  ),
  repo(
    "agentscope",
    "AgentScope",
    ["CONTRIBUTING.md", "LICENSE", "SECURITY.md", "docs/ARCHITECTURE.md"],
    [
      "CONTRIBUTING.md",
      "LICENSE",
      "README.md",
      "SECURITY.md",
      "eslint.config.js",
      "package.json",
      "pnpm-lock.yaml",
      "pnpm-workspace.yaml",
      "tsconfig.base.json",
      "vitest.config.ts",
      "wrangler.jsonc",
    ],
  ),
  repo(
    "plugkit",
    "PlugKit",
    ["CONTRIBUTING.md", "LICENSE", "SECURITY.md", "docs/ARCHITECTURE.md"],
    [
      "CONTRIBUTING.md",
      "LICENSE",
      "README.md",
      "SECURITY.md",
      "eslint.config.js",
      "package.json",
      "pnpm-lock.yaml",
      "pnpm-workspace.yaml",
      "tsconfig.base.json",
      "tsconfig.json",
      "vitest.config.ts",
    ],
  ),
  repo(
    "redline",
    "Redline",
    ["CONTRIBUTING.md", "LICENSE", "SECURITY.md", "docs/ARCHITECTURE.md"],
    [
      "CONTRIBUTING.md",
      "LICENSE",
      "README.md",
      "SECURITY.md",
      "eslint.config.js",
      "package.json",
      "pnpm-lock.yaml",
      "pnpm-workspace.yaml",
      "prettier.config.js",
      "tsconfig.base.json",
      "tsconfig.json",
      "vitest.config.ts",
      "wrangler.jsonc",
    ],
  ),
  repo(
    "tracecanvas",
    "TraceCanvas",
    ["LICENSE", "offline/README.md"],
    ["LICENSE", "README.md", "package.json"],
  ),
  repo("casequay", "CaseQuay", ["demo/report.md"], ["README.md", "casequay.mjs", "contract.d.ts"]),
  repo(
    "hold",
    "Hold",
    ["LICENSE"],
    ["LICENSE", "README.md", "hold.mjs", "package.json", "reviewers.mjs"],
  ),
  repo(
    "evalbench",
    "EvalBench",
    [
      "CONTRIBUTING.md",
      "LICENSE",
      "SECURITY.md",
      "docs/ARCHITECTURE.md",
      "tasks/csv-format/fixture/README.md",
      "tasks/html-escape/fixture/README.md",
      "tasks/interval-overlap/fixture/README.md",
      "tasks/json-pointer/fixture/README.md",
      "tasks/paginate/fixture/README.md",
      "tasks/parse-duration/fixture/README.md",
      "tasks/retry-backoff/fixture/README.md",
      "tasks/semver-compare/fixture/README.md",
      "tasks/stable-dedupe/fixture/README.md",
      "tasks/token-bucket/fixture/README.md",
    ],
    [
      "CONTRIBUTING.md",
      "LICENSE",
      "README.md",
      "SECURITY.md",
      "eslint.config.js",
      "package.json",
      "pnpm-lock.yaml",
      "pnpm-workspace.yaml",
      "pricing.example.json",
      "tsconfig.base.json",
      "tsconfig.json",
      "vitest.config.ts",
      "vitest.dashboard.config.ts",
    ],
  ),
  repo(
    "docket",
    "Docket",
    ["AGENTS.md", "LICENSE", "SKILL.md"],
    [
      "AGENTS.md",
      "LICENSE",
      "README.md",
      "SKILL.md",
      "docket.mjs",
      "lib.mjs",
      "package.json",
      "sample.mjs",
    ],
  ),
  repo(
    "hitch",
    "Hitch",
    ["LICENSE", "SKILL.md"],
    ["LICENSE", "README.md", "SKILL.md", "hitch.mjs", "package.json"],
  ),
];

export function skillHref(name) {
  return `/skills/${name}/SKILL.md`;
}

export function activeSkillHref() {
  return ACTIVE_SKILLS[0].href;
}

export function aliasByName(name) {
  return HISTORICAL_ALIASES.find((item) => item.name === name);
}

export function walkthroughHref(id) {
  return id === "tracecanvas" ? "/docs/tracecanvas" : `/${id}`;
}

export function boardHref(id) {
  return `/docs/${id}`;
}

export function canvasHref(id) {
  return id === "tracecanvas" ? "/tracecanvas" : null;
}

export function agentHref(id) {
  return `/agents/${id}`;
}

export function toolTitle(id) {
  const titles = {
    ctxpack: "CtxPack",
    runcard: "runcard",
    baton: "Baton",
    foundry: "Foundry",
    agentscope: "AgentScope",
    plugkit: "PlugKit",
    redline: "Redline",
    tracecanvas: "TraceCanvas",
    casequay: "CaseQuay",
    hold: "Hold",
    evalbench: "EvalBench",
    docket: "Docket",
    hitch: "Hitch",
  };
  return titles[id] ?? id;
}

export function pluginManifest(origin = siteOrigin()) {
  const skill = ACTIVE_SKILLS[0];
  const href = siteUrl(skill.href, origin);
  return {
    name: "codebyben-skills",
    description:
      "One CodeByBen skill for six local jobs. Samples are invented and scripted. No live model was scored.",
    start: href,
    skills: [{ name: skill.name, url: href }],
  };
}

export function legacyPointer(name, origin = siteOrigin()) {
  const alias = aliasByName(name);
  if (!alias) throw new Error(`Unknown historical alias ${name}`);
  const current = siteUrl(activeSkillHref(), origin);
  return `# Legacy migration pointer: ${alias.name}

This path is a historical alias. It is not a current skill and it has no runnable instructions.

Job: ${alias.job}

Open the current CodeByBen skill at ${current}

Historical source: ${alias.github}

Moving branch files removed after the v1 pin cannot be redirected by this site.

Published samples are invented and scripted. No live model was scored. The invented migration stays BLOCK because its checkpoint is stale. A person decides production.
`;
}

export function llmsText(origin = siteOrigin()) {
  const current = siteUrl(activeSkillHref(), origin);
  const jobs = TASKS.map((task) => `- ${task.label}: ${task.request}`).join("\n");
  const aliases = HISTORICAL_ALIASES.map(
    (item) =>
      `- ${siteUrl(item.path, origin)} — historical alias for ${item.job}. Source: ${item.github}`,
  ).join("\n");
  const samples = ORIGINAL_SITEMAP_PATHS.map(
    (path) => `- ${siteUrl(path === "/" ? "/" : path, origin)}`,
  ).join("\n");
  const repos = OWNER_REPOS.map((item) => `- ${item.href}\n- ${item.readme}`).join("\n");
  const hosts = EXAMPLE_HOSTS.map((item) => `- ${item.href}`).join("\n");
  const limits = DEMO_LIMIT_LINES.map((item) => `- ${item}`).join("\n");
  return `# CodeByBen

> Skills deliver instructions and bundled static resources. They do not install a CLI, provision a Worker or run a checkout. Published samples are invented and scripted. No live model was scored. The invented migration stays BLOCK because its checkpoint is stale. A person decides production. Passing checks grant no release authority.

## CodeByBen review skill

The review skill index at /skills/plugin.json lists one skill with six jobs. Marketplace and portable installs remain on 2.0.0. Choose one install method at /plugin, including the pinned Review 2.0.1 skills CLI option. The bare-domain skills command installs Factory instead. Start a fresh session with one enabled Review skill; save local edits before disabling an older copy.

- ${current}
- ${siteUrl("/skills/plugin.json", origin)}
- ${siteUrl("/plugin", origin)}
- ${siteUrl("/skills", origin)}

## Jobs

${jobs}

## Directory

Use /docs for jobs, examples, repositories and demo limits. Use /guide after install. Use /skills for the six jobs in one skill.

- ${siteUrl("/docs", origin)}
- ${siteUrl("/llms.txt", origin)}

## CodeByBen Factory preview

Factory is the separate implementation workflow with three Markdown skills for making a change, requesting an independent review and handing off work. The bare-domain skills install selects the default 0.1.0-preview.19 through skills discovery (V2 preferred, V1 fallback). See the Factory installation guide for explicit versioned scopes; the default does not automatically upgrade.

- https://factory.codebyben.dev/

## Samples

${samples}

## Historical aliases

These 18 paths stay reachable as legacy migration pointers. They are outside active discovery.

${aliases}

## Source

${repos}

## Example hosts

- ${siteUrl("/", origin)}
${hosts}
- https://ctxpack.codebyben.dev/api/health
- https://agentscope.codebyben.dev/api/meta
- ${EVALBENCH_COMPARE}

## Protocol endpoints

Both endpoints below return HTTP 405 for GET and expect POST.

${PROTOCOL_ENDPOINTS.map((item) => `- ${item.href}`).join("\n")}

## Limits

${limits}

## Rule

The published samples are invented and scripted. No live model was scored. A person makes the release decision. Do not merge or deploy.

## Maintainer notes

Historical helpers stay available for maintainers. They are not part of active discovery.

- ${siteUrl("/install.sh", origin)}
- ${siteUrl("/setup-checkouts.sh", origin)}
- ${siteUrl("/definition.yaml", origin)}
- ${siteUrl("/benchmarks.json", origin)}
`;
}

export function directoryHrefs() {
  const hrefs = new Set([
    ...SITEMAP_PATHS,
    activeSkillHref(),
    ...HISTORICAL_ALIASES.map((item) => item.path),
    ...DIRECTORY_FILES.map((item) => item.href),
    "/guide",
    "/skills",
  ]);
  return hrefs;
}

function unique(values) {
  return new Set(values).size === values.length;
}

function hostsIn(text) {
  return [...text.matchAll(/https:\/\/([a-z0-9.-]+\.codebyben\.dev|codebyben\.dev)/g)].map(
    (match) => match[1],
  );
}

function sitemapPaths(sitemap) {
  return [...sitemap.matchAll(/<loc>https:\/\/codebyben\.dev([^<]*)<\/loc>/g)].map((match) =>
    match[1] === "" || match[1] === "/" ? "/" : match[1],
  );
}

export function checkInventory(input) {
  const failures = [];
  const sitemap = sitemapPaths(input.sitemap);
  if (!unique(sitemap)) failures.push("sitemap has duplicate entries");
  if (
    sitemap.length !== SITEMAP_PATHS.length ||
    SITEMAP_PATHS.some((path) => !sitemap.includes(path))
  ) {
    failures.push("sitemap set drifted");
  }
  if (sitemap.includes("/404") || sitemap.includes("/docs/tracecanvas.html")) {
    failures.push("sitemap includes a failed or redirected URL");
  }

  const skillLinks = [
    ...new Set(
      [...input.skillsHtml.matchAll(/href="(\/skills\/[^"]+\/SKILL\.md)"/g)].map(
        (match) => match[1],
      ),
    ),
  ];
  if (skillLinks.length !== 1 || skillLinks[0] !== activeSkillHref()) {
    failures.push("agent index skill set drifted");
  }

  for (const path of SITEMAP_PATHS) {
    const href = path === "/" ? "/" : path;
    if (!input.docsHtml.includes(`href="${href}"`)) failures.push(`directory omitted ${path}`);
  }
  if (!input.docsHtml.includes(`href="${activeSkillHref()}"`)) {
    failures.push("directory omitted the current skill");
  }
  for (const alias of HISTORICAL_ALIASES) {
    if (!input.docsHtml.includes(`href="${alias.path}"`)) {
      failures.push(`directory omitted alias ${alias.name}`);
    }
    if (!input.docsHtml.includes(alias.github)) {
      failures.push(`directory omitted pinned source ${alias.name}`);
    }
    if (!input.docsHtml.includes(alias.job)) {
      failures.push(`directory omitted job mapping ${alias.name}`);
    }
  }
  for (const item of OWNER_REPOS) {
    if (!input.docsHtml.includes(`href="${item.href}"`))
      failures.push(`directory omitted ${item.name}`);
    if (!input.docsHtml.includes(`href="${item.readme}"`)) {
      failures.push(`directory omitted ${item.name} README`);
    }
    for (const doc of item.docs) {
      if (!input.docsHtml.includes(`href="${doc.href}"`)) {
        failures.push(`directory omitted ${item.name} ${doc.path}`);
      }
    }
  }
  for (const anchor of ["jobs", "examples", "repositories", "limits"]) {
    if (!input.docsHtml.includes(`id="${anchor}"`)) failures.push(`directory omitted #${anchor}`);
  }
  if (
    !input.docsHtml.includes('href="/docs/tracecanvas"') ||
    !input.docsHtml.includes(">TraceCanvas walkthrough<")
  ) {
    failures.push("TraceCanvas walkthrough link drifted");
  }
  if (
    !input.docsHtml.includes('href="/tracecanvas"') ||
    !input.docsHtml.includes(">TraceCanvas canvas<")
  ) {
    failures.push("TraceCanvas canvas link drifted");
  }
  const trace = input.docsHtml.match(/id="tool-tracecanvas"[\s\S]*?<\/article>/);
  if (!trace) failures.push("TraceCanvas directory entry missing");
  else {
    if (
      !trace[0].includes('href="/docs/tracecanvas"') ||
      !trace[0].includes("TraceCanvas walkthrough")
    ) {
      failures.push("TraceCanvas walkthrough is not the board");
    }
    if (!trace[0].includes('href="/tracecanvas"') || !trace[0].includes("TraceCanvas canvas")) {
      failures.push("TraceCanvas tool route is not the canvas");
    }
    if (trace[0].includes('href="/tracecanvas">TraceCanvas walkthrough')) {
      failures.push("TraceCanvas links are reversed");
    }
  }

  const agentText = `${input.docsHtml}\n${input.llms}\n${input.skillsHtml}\n${input.pluginJson ?? ""}`;
  for (const host of hostsIn(agentText)) {
    if (!ALLOWED_HOSTS.includes(host)) failures.push(`invented host ${host}`);
  }
  for (const item of SITE_FILES) {
    const linked = input.docsHtml.includes(`href="${item.href}"`);
    if (item.directory === false && linked)
      failures.push(`directory promotes historical file ${item.file}`);
    else if (item.directory !== false && !linked) failures.push(`directory omitted ${item.file}`);
  }
  for (const endpoint of PROTOCOL_ENDPOINTS) {
    if (!input.docsHtml.includes(endpoint.href))
      failures.push(`missing protocol endpoint ${endpoint.href}`);
  }
  const stalePreview = [
    "/docs does not exist on the live site",
    "later authorized release",
    "local preview is not a production change",
    "not on public main yet",
    "not on the live site until",
  ];
  for (const phrase of stalePreview) {
    if (
      input.docsHtml.includes(phrase) ||
      input.llms.includes(phrase) ||
      input.skillsHtml.includes(phrase)
    ) {
      failures.push(`stale preview language: ${phrase}`);
    }
  }
  if (!input.docsHtml.includes('href="/guide"') || !input.docsHtml.includes('href="/skills"')) {
    failures.push("directory omitted /guide or /skills");
  }
  if (!input.llms.includes("https://codebyben.dev/docs"))
    failures.push("agent index omitted /docs");
  for (const path of [
    "/definition",
    "/learnings",
    "/method",
    "/steps",
    "/alternatives",
    "/comparison",
  ]) {
    if (!input.llms.includes(`https://codebyben.dev${path}`))
      failures.push(`agent index omitted ${path}`);
  }
  for (const item of OWNER_REPOS) {
    if (!input.llms.includes(item.href)) failures.push(`agent index omitted ${item.name}`);
  }
  if (!input.llms.includes(siteUrl(activeSkillHref()))) {
    failures.push("agent index omitted the current skill");
  }
  if (input.llms.includes("git clone ") || input.llms.includes("npx ")) {
    failures.push("agent index still asks to clone or install with npx");
  }
  const removedMain = HISTORICAL_ALIASES.map(
    (item) => `https://github.com/${OWNER}/codebyben.dev/blob/main/skills/${item.name}/SKILL.md`,
  );
  for (const href of removedMain) {
    if (input.docsHtml.includes(href) || input.llms.includes(href)) {
      failures.push("links a removed main blob");
    }
  }
  if (input.pluginJson) {
    const plugin = JSON.parse(input.pluginJson);
    const expected = pluginManifest();
    if (plugin.name !== expected.name) failures.push("plugin name drifted");
    if (plugin.start !== expected.start) failures.push("plugin start drifted");
    if (!Array.isArray(plugin.skills) || plugin.skills.length !== 1) {
      failures.push("plugin skill count drifted");
    } else if (
      plugin.skills[0].name !== expected.skills[0].name ||
      plugin.skills[0].url !== expected.skills[0].url
    ) {
      failures.push("plugin skill drifted");
    }
  }
  if (ACTIVE_SKILLS.length !== 1) failures.push("active skill count drifted");
  if (TASKS.length !== 6) failures.push("task count drifted");
  if (HISTORICAL_ALIASES.length !== 18) failures.push("alias count drifted");
  if (OWNER_REPOS.length !== 15) failures.push("repository count drifted");
  if (EXAMPLE_HOSTS.length !== 6) failures.push("example host count drifted");
  if (PROTOCOL_ENDPOINTS.length !== 2) failures.push("endpoint count drifted");
  if (!input.docsHtml.includes("Maintainer notes")) {
    failures.push("directory omitted maintainer notes");
  }
  return failures;
}
