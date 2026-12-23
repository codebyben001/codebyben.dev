export const OWNER = "codebyben001";

export const INVENTORY_SKILLS = [
  "start",
  "setup",
  "next",
  "release-path",
  "factory",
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
  "docket",
  "hitch",
];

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
  "ctxpack.codebyben.dev",
  "foundry.codebyben.dev",
  "agentscope.codebyben.dev",
  "plugkit.codebyben.dev",
  "redline.codebyben.dev",
  "evalbench.codebyben.dev",
];

export const AVAILABLE_HOSTS = [
  {
    label: "CodeByBen site",
    href: "https://codebyben.dev",
    note: "Public catalog. TraceCanvas runs on this host.",
  },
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

export const SITE_FILES = [
  { label: "Shared definition", href: "/definition.yaml", file: "definition.yaml" },
  { label: "Benchmark results", href: "/benchmarks.json", file: "benchmarks.json" },
  { label: "Checkout script", href: "/setup-checkouts.sh", file: "setup-checkouts.sh" },
  { label: "Factory install script", href: "/install.sh", file: "install.sh" },
  { label: "Agent index", href: "/llms.txt", file: "llms.txt" },
  { label: "Element names", href: "/elements.txt", file: "elements.txt" },
  { label: "Sitemap index", href: "/sitemap-index.xml", file: "sitemap-index.xml" },
  { label: "Sitemap", href: "/sitemap-0.xml", file: "sitemap-0.xml" },
];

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

export const V1_SKILL_PIN = "73f99ee434c1bdf6bde5506ccbfb8d07912fc276";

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
      "skills/start/SKILL.md",
      "skills/setup/SKILL.md",
      "skills/next/SKILL.md",
      "skills/release-path/SKILL.md",
      "skills/ctxpack/SKILL.md",
      "skills/runcard/SKILL.md",
      "skills/baton/SKILL.md",
      "skills/foundry/SKILL.md",
      "skills/agentscope/SKILL.md",
      "skills/plugkit/SKILL.md",
      "skills/redline/SKILL.md",
      "skills/tracecanvas/SKILL.md",
      "skills/casequay/SKILL.md",
      "skills/hold/SKILL.md",
      "skills/evalbench/SKILL.md",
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
      "plugin.json",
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

export function directoryHrefs() {
  const hrefs = new Set([
    ...SITEMAP_PATHS,
    ...INVENTORY_SKILLS.map(skillHref),
    ...SITE_FILES.map((item) => item.href),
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

export function checkInventory(input) {
  const failures = [];
  const sitemap = [...input.sitemap.matchAll(/<loc>https:\/\/codebyben\.dev([^<]*)<\/loc>/g)].map(
    (match) => (match[1] === "" || match[1] === "/" ? "/" : match[1]),
  );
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
  const expectedSkills = INVENTORY_SKILLS.map(skillHref);
  if (
    skillLinks.length !== expectedSkills.length ||
    expectedSkills.some((href) => !skillLinks.includes(href))
  ) {
    failures.push("agent index skill set drifted");
  }

  for (const path of SITEMAP_PATHS) {
    const href = path === "/" ? "/" : path;
    if (!input.docsHtml.includes(`href="${href}"`)) failures.push(`directory omitted ${path}`);
  }
  for (const name of INVENTORY_SKILLS) {
    if (!input.docsHtml.includes(`href="${skillHref(name)}"`)) {
      failures.push(`directory omitted skill ${name}`);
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

  for (const host of hostsIn(`${input.docsHtml}\n${input.llms}\n${input.skillsHtml}`)) {
    if (!ALLOWED_HOSTS.includes(host)) failures.push(`invented host ${host}`);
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
  const llmsUrls = [...input.llms.matchAll(/https:\/\/[^\s)]+/g)].map((match) => match[0]);
  if (!unique(llmsUrls)) failures.push("agent index has duplicate URLs");
  return failures;
}
