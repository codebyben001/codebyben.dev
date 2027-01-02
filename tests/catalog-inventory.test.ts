import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  ACTIVE_SKILLS,
  EXAMPLE_HOSTS,
  HISTORICAL_ALIASES,
  KEEP_REACHABLE,
  ORIGINAL_SITEMAP_PATHS,
  OWNER_REPOS,
  PROTOCOL_ENDPOINTS,
  SITE_FILES,
  SITEMAP_PATHS,
  TASKS,
  checkInventory,
  pluginManifest,
} from "../catalog/inventory.mjs";

const routes = JSON.parse(readFileSync("tests/product/routes-v1.json", "utf8"));

function load() {
  return {
    docsHtml: readFileSync("catalog/public/docs/index.html", "utf8"),
    sitemap: readFileSync("catalog/public/sitemap-0.xml", "utf8"),
    llms: readFileSync("catalog/public/llms.txt", "utf8"),
    skillsHtml: readFileSync("catalog/public/skills/index.html", "utf8"),
    pluginJson: readFileSync("catalog/public/skills/plugin.json", "utf8"),
  };
}

describe("catalog inventory", () => {
  it("keeps one inventory, the baseline routes, and the new machine index", () => {
    expect(ACTIVE_SKILLS).toHaveLength(1);
    expect(TASKS).toHaveLength(6);
    expect(HISTORICAL_ALIASES).toHaveLength(18);
    expect(OWNER_REPOS).toHaveLength(15);
    expect(EXAMPLE_HOSTS).toHaveLength(6);
    expect(PROTOCOL_ENDPOINTS).toHaveLength(2);
    expect(ORIGINAL_SITEMAP_PATHS).toHaveLength(51);
    expect(SITEMAP_PATHS).toEqual([...ORIGINAL_SITEMAP_PATHS, "/docs"]);
    expect(load().llms).toContain("https://factory.codebyben.dev/");
    expect(load().docsHtml).toContain('href="https://factory.codebyben.dev/"');
    expect(routes.htmlRoutes).toHaveLength(52);
    expect(routes.aliases).toHaveLength(18);
    expect(routes.oldManifest.skills).toHaveLength(18);
    expect(routes.oldManifest.start).toBe("https://codebyben.dev/skills/start/SKILL.md");
    expect(checkInventory(load())).toEqual([]);
    expect(JSON.parse(load().pluginJson)).toEqual(pluginManifest());
  });

  it("keeps historical archives reachable without promoting a second Factory install path", () => {
    const page = load().docsHtml;
    for (const archive of [
      "/codebyben-factory-0.1.0-preview.11.zip",
      "/codebyben-factory-0.1.0-preview.12.zip",
      "/codebyben-factory-0.1.0-preview.13.zip",
      "/codebyben-factory-0.1.0-preview.14.zip",
      "/codebyben-factory-0.1.0-preview.15.zip",
      "/codebyben-factory-0.1.0-preview.16.zip",
      "/codebyben-factory-0.1.0-preview.17.zip",
      "/codebyben-factory-0.1.0-preview.19.zip",
      "/codebyben-factory-0.1.0-preview.20.zip",
      "/codebyben-factory-0.1.0-preview.21.zip",
      "/codebyben-factory-0.1.0-preview.23.zip",
      "/codebyben-factory-0.1.0-preview.24.zip",
      "/codebyben-factory-0.1.0-preview.25.zip",
      "/codebyben-factory-0.1.0-preview.26.zip",
      "/codebyben-factory-0.1.0-preview.27.zip",
      "/codebyben-factory-0.1.0-preview.28.zip",
      "/codebyben-factory-0.1.0-preview.29.zip",
      "/codebyben-factory-0.1.0-preview.30.zip",
      "/codebyben-factory-0.1.0-preview.31.zip",
      "/codebyben-factory-0.1.0-preview.32.zip",
    ]) {
      expect(SITE_FILES.find((item) => item.href === archive)).toMatchObject({
        file: archive.slice(1),
        directory: false,
      });
      expect(page).not.toContain(`href="${archive}"`);
      expect(existsSync(`catalog/public${archive}`)).toBe(true);
    }
    expect(page).toContain('href="https://factory.codebyben.dev/"');
    for (const [file, label] of [
      ["install.sh", "Legacy Factory CLI installer"],
      [".well-known/skills/index.json", "Factory skill discovery index"],
      ["factory-line.js", "Factory assembly line animation"],
    ]) {
      const href = `/${file}`;
      expect(SITE_FILES.filter((item) => item.href === href)).toEqual([{ href, file, label }]);
      expect(page).not.toContain(`href="${href}"`);
      expect(existsSync(`catalog/public${href}`)).toBe(true);
    }
  });

  it("keeps maintainer notes in the repository and off the public docs", () => {
    const current = load();
    const maintainer = readFileSync("catalog/README.md", "utf8");
    for (const path of [
      "/install.sh",
      "/setup-checkouts.sh",
      "/definition.yaml",
      "/benchmarks.json",
    ]) {
      expect(maintainer).toContain(`https://codebyben.dev${path}`);
      expect(current.docsHtml).not.toContain(`href="${path}"`);
      expect(current.llms).not.toContain(`https://codebyben.dev${path}`);
    }
    expect(current.docsHtml).not.toContain("Direct files");
    expect(current.docsHtml).not.toContain('<ul class="lessons"></ul>');
    for (const repo of ["codebyben.dev", "runcard", "baton", "docket"]) {
      expect(current.docsHtml).not.toContain(`/${repo}/blob/main/AGENTS.md`);
    }
    expect(
      checkInventory({ ...current, docsHtml: `${current.docsHtml}<h2>Maintainer notes</h2>` }),
    ).toContain("public docs expose maintainer notes");
    expect(
      checkInventory({ ...current, llms: `${current.llms}- https://codebyben.dev/install.sh\n` }),
    ).toContain("agent index promotes site file install.sh");
  });

  it("names the opt-in Review version that the Install page offers", () => {
    const offered = readFileSync("catalog/public/plugin.html", "utf8").match(
      /opt into Review (\S+) in your project/,
    )?.[1];
    expect(offered).toBeTruthy();
    for (const file of [
      "README.md",
      "catalog/README.md",
      "catalog/public/guide.html",
      "catalog/public/llms.txt",
    ]) {
      const text = readFileSync(file, "utf8");
      expect(text, file).toContain("Marketplace and portable installs remain on 2.0.0.");
      expect(text, file).toContain(`opt-in Review ${offered} `);
    }
  });

  it("maps every alias, pins 18 sources, and keeps helper files reachable", () => {
    const page = load().docsHtml;
    const mapping = {
      start: "entry and permissions",
      setup: "entry and permissions",
      next: "entry and permissions",
      "release-path": "Verify",
      factory: "Verify",
      runcard: "Verify",
      ctxpack: "Review",
      tracecanvas: "Review",
      hold: "Review",
      foundry: "Plan",
      agentscope: "Inspect",
      plugkit: "Inspect",
      redline: "Inspect",
      casequay: "Compare",
      evalbench: "Compare",
      baton: "Resume",
      docket: "Resume",
      hitch: "Resume",
    };
    for (const alias of HISTORICAL_ALIASES) {
      expect(alias.job).toBe(mapping[alias.name as keyof typeof mapping]);
      expect(page).toContain(alias.path);
      expect(page).toContain(alias.github);
      const text = readFileSync(`catalog/public/skills/${alias.name}/SKILL.md`, "utf8");
      expect(text.startsWith("---")).toBe(false);
      expect(text).toContain(`Job: ${alias.job}`);
      expect(text).not.toContain("```");
      expect(text).not.toContain("git clone");
    }
    for (const repo of OWNER_REPOS) {
      expect(page).toContain(repo.href);
      expect(page).toContain(repo.readme);
    }
    expect(page).toContain('id="jobs"');
    expect(page).toContain('id="examples"');
    expect(page).toContain('id="repositories"');
    expect(page).toContain('id="limits"');
    expect(page).toContain("Precomputed only.");
    expect(page).toContain("Mock, without test execution.");
    expect(page).toContain("Synthetic, with mock model-step replay only.");
    expect(page).toContain("Read-only, with a keyword classifier.");
    expect(page).toContain("Bundled demo agents only.");
    expect(page).toContain("Runs no tests.");
    expect(page).toContain("The board shows mock runs.");
    expect(page).toContain('href="/docs/tracecanvas">TraceCanvas walkthrough<');
    expect(page).toContain('href="/tracecanvas">TraceCanvas canvas<');
    expect(page).not.toContain("/docs does not exist on the live site");
    expect(page).not.toContain("https://github.com/codebyben001/codebyben.dev/blob/main/skills/");
    expect(page).not.toContain(
      "https://github.com/codebyben001/codebyben.dev/blob/main/plugin.json",
    );
    expect(page).toContain(
      "https://github.com/codebyben001/codebyben.dev/blob/main/plugins/codebyben-skills/plugin.json",
    );
    expect(page).not.toContain("proposed until verified");
    expect(load().llms).not.toContain("git clone ");
    expect(load().llms.match(/npx [^`\n]*/g)).toEqual(["npx skills add codebyben.dev"]);
    expect(load().skillsHtml).toContain("/skills/codebyben/SKILL.md");
    expect(load().skillsHtml).not.toContain("/skills/start/SKILL.md");
    expect(existsSync("catalog/public/skills/codebyben/references/review.md")).toBe(true);
    expect(existsSync("catalog/public/skills/codebyben/assets/review.html")).toBe(true);
    for (const path of KEEP_REACHABLE) {
      const file =
        path === "/docs"
          ? "catalog/public/docs/index.html"
          : path === "/definition" || path === "/benchmarks"
            ? `catalog/public${path}.html`
            : `catalog/public${path}`;
      expect(existsSync(file)).toBe(true);
    }
    for (const endpoint of PROTOCOL_ENDPOINTS) {
      expect(page).toContain(endpoint.href);
    }
  });

  it("fails when a page is omitted, TraceCanvas links reverse, a host is invented, or routing drifts", () => {
    const current = load();
    expect(
      checkInventory({
        ...current,
        docsHtml: current.docsHtml.replace('href="/method"', 'href="/missing-method"'),
      }).some((item) => item.includes("omitted /method")),
    ).toBe(true);
    expect(
      checkInventory({
        ...current,
        docsHtml: current.docsHtml
          .replace(
            'href="/docs/tracecanvas">TraceCanvas walkthrough<',
            'href="/tracecanvas">TraceCanvas walkthrough<',
          )
          .replace(
            'href="/tracecanvas">TraceCanvas canvas<',
            'href="/docs/tracecanvas">TraceCanvas canvas<',
          ),
      }).some((item) => item.includes("TraceCanvas")),
    ).toBe(true);
    expect(
      checkInventory({
        ...current,
        docsHtml: `${current.docsHtml}<a href="https://runcard.codebyben.dev">runcard host</a>`,
      }).some((item) => item.includes("invented host")),
    ).toBe(true);
    expect(
      checkInventory({
        ...current,
        docsHtml: `${current.docsHtml}/docs does not exist on the live site until a later authorized release.`,
      }).some((item) => item.includes("stale preview language")),
    ).toBe(true);
    expect(
      checkInventory({
        ...current,
        skillsHtml: `${current.skillsHtml}<a href="/skills/start/SKILL.md">start/SKILL.md</a>`,
      }).some((item) => item.includes("agent index skill set drifted")),
    ).toBe(true);
    expect(
      checkInventory({
        ...current,
        pluginJson: JSON.stringify({
          ...pluginManifest(),
          skills: [{ name: "start", url: "https://codebyben.dev/skills/start/SKILL.md" }],
        }),
      }).some((item) => item.includes("plugin")),
    ).toBe(true);
  });

  it("checks live keep-reachable URLs, example hosts, and protocol GET 405", async () => {
    const urls = [
      ...KEEP_REACHABLE.map((path) => `https://codebyben.dev${path}`),
      ...EXAMPLE_HOSTS.map((item) => item.href),
      ...PROTOCOL_ENDPOINTS.map((item) => item.href),
    ];
    for (const url of urls) {
      const response = await fetch(url, { redirect: "follow" });
      if (PROTOCOL_ENDPOINTS.some((item) => item.href === url)) {
        expect(response.status, url).toBe(405);
      } else {
        expect(response.ok, `${url} ${response.status}`).toBe(true);
      }
    }
  });
});
