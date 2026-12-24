import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const viewports = [
  { name: "narrow", width: 320, height: 720 },
  { name: "mobile", width: 390, height: 844 },
  { name: "desktop", width: 1280, height: 800 },
] as const;

const schemes = ["light", "dark"] as const;
const shotRoutes = ["/", "/guide", "/plugin", "/runcard", "/hitch"] as const;

function catalogRoutes(): string[] {
  const xml = readFileSync("catalog/public/sitemap-0.xml", "utf8");
  return [...xml.matchAll(/<loc>https:\/\/codebyben\.dev([^<]*)<\/loc>/g)].map((match) => {
    const path = match[1] || "/";
    return path === "" ? "/" : path;
  });
}

async function documentFits(page: Page) {
  const size = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(
    size.scrollWidth,
    `scrollWidth ${size.scrollWidth} > ${size.innerWidth}`,
  ).toBeLessThanOrEqual(size.innerWidth);
}

async function openDisclosures(page: Page) {
  const summaries = page.locator("summary");
  const count = await summaries.count();
  for (let index = 0; index < count; index += 1) {
    const summary = summaries.nth(index);
    await summary.focus();
    await expect(summary).toBeFocused();
    await page.keyboard.press("Enter");
  }
}

async function commandsStayIntact(page: Page) {
  const blocks = page.locator("pre");
  const count = await blocks.count();
  for (let index = 0; index < count; index += 1) {
    const block = blocks.nth(index);
    if (!(await block.isVisible())) continue;
    await block.scrollIntoViewIfNeeded();
    const box = await block.boundingBox();
    expect(box, "command block should be reachable").not.toBeNull();
    const selected = await block.evaluate((node) => {
      const range = document.createRange();
      range.selectNodeContents(node);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      return selection?.toString() ?? "";
    });
    const original = (await block.textContent()) ?? "";
    expect(selected.replace(/\n$/, "")).toBe(original.replace(/\n$/, ""));
    expect(selected.length).toBeGreaterThan(0);
  }
}

async function tableCellsStayReachable(page: Page) {
  const cells = page.locator("th, td");
  const count = await cells.count();
  for (let index = 0; index < count; index += 1) {
    const cell = cells.nth(index);
    await cell.scrollIntoViewIfNeeded();
    await expect(cell).toBeVisible();
  }
}

async function focusIsVisible(page: Page) {
  await page.keyboard.press("Tab");
  const outline = await page.evaluate(() => {
    const active = document.activeElement;
    if (!(active instanceof HTMLElement) || active === document.body) return null;
    const style = getComputedStyle(active);
    return {
      tag: active.tagName,
      outlineStyle: style.outlineStyle,
      outlineWidth: style.outlineWidth,
    };
  });
  if (!outline) return;
  expect(outline.outlineStyle === "none" && outline.outlineWidth === "0px").toBeFalsy();
}

async function noNavOverlap(page: Page) {
  const boxes = await page.locator("nav a").evaluateAll((nodes) =>
    nodes.map((node) => {
      const rect = node.getBoundingClientRect();
      return { x: rect.x, y: rect.y, w: rect.width, h: rect.height };
    }),
  );
  for (let i = 0; i < boxes.length; i += 1) {
    for (let j = i + 1; j < boxes.length; j += 1) {
      const a = boxes[i];
      const b = boxes[j];
      const overlap = a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
      expect(overlap, "navigation links overlap").toBeFalsy();
    }
  }
}

async function canvasUsable(page: Page) {
  if (
    !page.url().includes("/tracecanvas") ||
    page.url().includes("/docs/") ||
    page.url().includes("/agents/")
  ) {
    return;
  }
  await expect(page.locator("#viewport")).toBeVisible();
  await expect(page.locator("#fit")).toBeVisible();
  await page.locator("#fit").click();
  await page.locator("#in").click();
  await expect(page.locator("#viewport")).toBeVisible();
}

async function inspectRoute(page: Page, route: string, blockCss: boolean) {
  if (blockCss) {
    await page.route(/\.css(\?|$)/, (request) => request.abort());
  }
  const response = await page.goto(route, { waitUntil: "domcontentloaded" });
  expect(response?.ok() || response?.status() === 304).toBeTruthy();
  await documentFits(page);
  await openDisclosures(page);
  await documentFits(page);
  await commandsStayIntact(page);
  await tableCellsStayReachable(page);
  await noNavOverlap(page);
  await focusIsVisible(page);
  await canvasUsable(page);
  await documentFits(page);
}

test.describe("catalog layout", () => {
  const routes = catalogRoutes();

  test("sitemap lists the catalog routes", () => {
    expect(routes).toHaveLength(52);
    expect(routes).toContain("/docs");
    expect(routes).toContain("/hitch");
    expect(routes).toContain("/tracecanvas");
    for (const path of [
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
    ]) {
      expect(routes).toContain(path);
    }
  });

  for (const viewport of viewports) {
    for (const scheme of schemes) {
      for (const blockCss of [false, true]) {
        test(`${viewport.name} ${scheme} ${blockCss ? "no-css" : "css"} stays within the viewport`, async ({
          page,
        }) => {
          test.setTimeout(180_000);
          await page.setViewportSize({ width: viewport.width, height: viewport.height });
          await page.emulateMedia({ colorScheme: scheme });
          for (const route of routes) {
            await inspectRoute(page, route, blockCss);
          }
        });
      }
    }
  }

  test("expanded Hitch stays at 320 px", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 720 });
    await page.goto("/hitch");
    await documentFits(page);
    const summary = page.getByText("Run the sample");
    await summary.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("link", { name: "Hitch source" })).toHaveAttribute(
      "href",
      "https://github.com/codebyben001/hitch",
    );
    await documentFits(page);
    const command = page.locator("pre.artifact");
    const selected = await command.evaluate((node) => {
      const range = document.createRange();
      range.selectNodeContents(node);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      return selection?.toString() ?? "";
    });
    expect(selected).toContain("git clone https://github.com/codebyben001/hitch.git");
    expect(selected).toContain("node hitch.mjs demo");
  });

  test("zoom keeps the named pages readable", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    for (const route of shotRoutes) {
      await page.goto(route);
      if (route === "/hitch") {
        await page.getByText("Run the sample").click();
      }
      await documentFits(page);
      await page.evaluate(() => {
        document.documentElement.style.zoom = "2";
      });
      await documentFits(page);
    }
  });

  test("captures named pages before and after the layout fix checks", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 720 });
    for (const route of shotRoutes) {
      await page.goto(route);
      await page.screenshot({
        path: `test-results/catalog-${route === "/" ? "home" : route.slice(1)}-320-before.png`,
        fullPage: true,
      });
      if (route === "/hitch") {
        await page.getByText("Run the sample").click();
      }
      await documentFits(page);
      await page.screenshot({
        path: `test-results/catalog-${route === "/" ? "home" : route.slice(1)}-320-after.png`,
        fullPage: true,
      });
    }

    await page.setViewportSize({ width: 1280, height: 800 });
    for (const route of shotRoutes) {
      await page.goto(route);
      await page.screenshot({
        path: `test-results/catalog-${route === "/" ? "home" : route.slice(1)}-desktop-before.png`,
        fullPage: true,
      });
      if (route === "/hitch") {
        await page.getByText("Run the sample").click();
      }
      await documentFits(page);
      await page.screenshot({
        path: `test-results/catalog-${route === "/" ? "home" : route.slice(1)}-desktop-after.png`,
        fullPage: true,
      });
    }
  });

  for (const viewport of viewports) {
    test(`first visit stays usable at ${viewport.width}px`, async ({ page, context }) => {
      await context.grantPermissions(["clipboard-read", "clipboard-write"]);
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.goto("/");
      await expect(
        page.getByRole("heading", { name: "Review the change in front of you." }),
      ).toBeVisible();
      const nav = page.getByRole("navigation", { name: "Main" });
      await expect(nav.getByRole("link", { name: "Jobs" })).toHaveAttribute("href", "/skills");
      await expect(nav.getByRole("link", { name: "Install" })).toHaveAttribute("href", "/plugin");
      await expect(nav.getByRole("link", { name: "Guide" })).toHaveAttribute("href", "/guide");
      await expect(nav.getByRole("link", { name: "Examples" })).toHaveAttribute("href", "/path");
      await expect(nav.getByRole("link", { name: "Docs" })).toHaveAttribute("href", "/docs");
      await expect(page.locator("#chapter-launch a.install")).toHaveAttribute("href", "/plugin");
      await expect(page.locator("#chapter-finale a.install")).toHaveAttribute("href", "/plugin");
      await expect(page.locator("#request-text")).toHaveText(
        "Use CodeByBen to review this change visually. Show me what could break.",
      );
      await page.getByRole("button", { name: "Copy request" }).click();
      await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
      const copied = await page.evaluate(() => navigator.clipboard.readText());
      expect(copied).toBe(
        "Use CodeByBen to review this change visually. Show me what could break.",
      );
      await page.getByRole("button", { name: "Plan", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page.locator("#job-plan")).toBeVisible();
      await expect(page.locator("#job-review")).toBeVisible();
      await expect(page.locator("#job-plan")).toContainText("FIXME(foundry)");
      await expect(page.locator("#job-plan-heading")).toBeFocused();
      for (const name of ["Verify", "Compare", "Inspect", "Resume", "Review"]) {
        await page.getByRole("button", { name, exact: true }).click();
        const panel = page.locator(`#job-${name.toLowerCase()}`);
        await expect(panel).toBeVisible();
        await expect(panel).toBeInViewport();
      }
      await page.getByRole("button", { name: "Inspect", exact: true }).click();
      await expect(page.locator("#inspect-heading")).toBeFocused();
      await expect(page.locator("#job-inspect")).toBeInViewport();
      await expect(page.getByText("A person decides production.").first()).toBeVisible();
      await documentFits(page);
      await commandsStayIntact(page);
      await page.locator("#chapter-launch a.install").click();
      await expect(page).toHaveURL(/\/plugin$/);
      await expect(
        page.getByText("claude plugin marketplace add codebyben001/codebyben.dev"),
      ).toBeVisible();
      await documentFits(page);
      await commandsStayIntact(page);
    });
  }

  test("first visit works without JavaScript", async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.setViewportSize({ width: 320, height: 720 });
    await page.goto("/");
    await expect(page.locator("#chapter-launch a.install")).toBeVisible();
    await expect(page.locator("#chapter-finale a.install")).toBeVisible();
    await expect(page.locator("#request-text")).toHaveText(
      "Use CodeByBen to review this change visually. Show me what could break.",
    );
    await expect(page.locator("#job-review")).toBeVisible();
    await expect(page.locator("#job-resume")).toBeVisible();
    await documentFits(page);
    await page.locator("#chapter-launch a.install").click();
    await expect(page.getByRole("heading", { name: "Claude Code" })).toBeVisible();
    await context.close();
  });

  test("portable archive extracts the skill", async ({ request }) => {
    const response = await request.get("/codebyben.zip");
    expect(response.ok()).toBeTruthy();
    const dir = mkdtempSync(join(tmpdir(), "codebyben-zip-"));
    const zipPath = join(dir, "codebyben.zip");
    writeFileSync(zipPath, Buffer.from(await response.body()));
    execFileSync("unzip", ["-q", zipPath, "-d", dir]);
    const skill = readFileSync(join(dir, "codebyben", "SKILL.md"), "utf8");
    expect(skill).toContain("name: codebyben");
    expect(skill).toContain("Review this change visually");
  });

  test("baseline routes, aliases, resources, and demo semantics stay intact", async ({
    page,
    request,
  }) => {
    const baseline = JSON.parse(readFileSync("tests/product/routes-v1.json", "utf8"));
    expect(baseline.htmlRoutes).toHaveLength(52);
    expect(baseline.aliases).toHaveLength(18);
    for (const route of baseline.htmlRoutes) {
      const response = await request.get(route);
      expect(response.ok(), route).toBeTruthy();
      const html = await response.text();
      const title = html.match(/<title>([^<]+)<\/title>/)?.[1] ?? "";
      expect(title.length, route).toBeGreaterThan(0);
      if (route.startsWith("/agents/")) {
        expect(title).toContain("routing note");
        expect(html).toContain("Routing note");
        expect(html).not.toContain("git clone");
      }
      if (
        route !== "/tracecanvas" &&
        !route.startsWith("/docs/") &&
        route !== "/" &&
        [
          "ctxpack",
          "runcard",
          "baton",
          "foundry",
          "agentscope",
          "plugkit",
          "redline",
          "casequay",
          "hold",
          "evalbench",
          "docket",
          "hitch",
        ].some((id) => route === `/${id}`)
      ) {
        expect(html).toContain("Labelled example");
      }
    }
    const pathHtml = await (await request.get("/path")).text();
    expect(pathHtml).toContain("Decision: block");
    expect(pathHtml).toContain("Migration approval");
    const definitionHtml = await (await request.get("/definition")).text();
    expect(definitionHtml).toContain("gate: human");
    expect(definitionHtml).toContain("result: block");
    expect(definitionHtml).toContain("A person makes the release decision.");
    const stepsHtml = await (await request.get("/steps")).text();
    expect(stepsHtml).toContain("The migration gate is where a person decides.");
    for (const alias of baseline.aliases) {
      const response = await request.get(alias.path);
      expect(response.ok(), alias.path).toBeTruthy();
      const text = await response.text();
      expect(text).toContain("Legacy migration pointer");
      expect(text).toContain("Job:");
      expect(text).not.toMatch(/^---/);
      expect(text).not.toContain("git clone");
    }
    for (const path of [
      "/docs",
      "/skills/plugin.json",
      "/llms.txt",
      "/sitemap-0.xml",
      "/definition.yaml",
      "/benchmarks.json",
      "/install.sh",
      "/setup-checkouts.sh",
      "/skills/codebyben/SKILL.md",
      "/codebyben.zip",
    ]) {
      expect((await request.get(path)).ok(), path).toBeTruthy();
    }
    const plugin = await (await request.get("/skills/plugin.json")).json();
    expect(plugin.name).toBe("codebyben-skills");
    expect(plugin.skills).toHaveLength(1);
    expect(plugin.skills[0].name).toBe("codebyben");
    await page.goto("/docs");
    await expect(page.getByRole("heading", { name: "Jobs", exact: true })).toBeVisible();
    await expect(page.locator("#examples")).toBeVisible();
    await expect(page.locator("#repositories")).toBeVisible();
    await expect(page.locator("#limits")).toBeVisible();
    await page.getByLabel("Search the directory").fill("TraceCanvas canvas");
    await expect(page.locator("#tool-tracecanvas")).toBeVisible();
    await expect(page.locator("#tool-ctxpack")).toBeHidden();
    await page.goto("/path");
    await expect(page.getByText("Decision: block")).toBeVisible();
    await page.goto("/agents/runcard");
    await expect(page.getByRole("heading", { name: "runcard" })).toBeVisible();
    await expect(page.getByText("Routing note", { exact: true })).toBeVisible();
    await expect(page.locator("pre")).toHaveCount(0);
    await page.goto("/docs/tracecanvas");
    await expect(page.getByText("Labelled example", { exact: true })).toBeVisible();
    await page.goto("/tracecanvas");
    await expect(page.locator("#viewport")).toBeVisible();
  });

  test("first-time tester starts at the local homepage without a tool name", async ({
    page,
    request,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: "Review the change in front of you." }),
    ).toBeVisible();
    await expect(page.locator("#request-text")).toHaveText(
      "Use CodeByBen to review this change visually. Show me what could break.",
    );
    const home = await page.content();
    for (const name of [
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
      "factory",
    ]) {
      expect(home.toLowerCase()).not.toContain(`install ${name}`);
    }
    expect(home).not.toContain("git clone");
    expect(home).not.toMatch(/\bnpm install\b/);
    expect(home).not.toContain("npx ");
    await page.locator("#chapter-launch a.install").click();
    await expect(page).toHaveURL(/\/plugin$/);
    await expect(page.getByRole("heading", { name: "Claude Code" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Codex" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Other hosts" })).toBeVisible();
    await page.goto("/guide");
    await expect(
      page.getByText(
        "Open review.html in the private output folder. Choose review.json from the same folder. If the viewer is unavailable, read the answer in chat.",
      ),
    ).toBeVisible();
    await expect(page.getByText("A person decides production.").first()).toBeVisible();
    const plugin = await (await request.get("/skills/plugin.json")).json();
    expect(plugin.skills).toHaveLength(1);
    expect(plugin.skills[0].name).toBe("codebyben");
    const reachable = await request.get("/definition.yaml");
    expect(reachable.ok()).toBeTruthy();
    const definition = await reachable.text();
    expect(definition).toContain("result: block");
    expect(definition).toContain("A person makes the release decision.");
  });

  test("HTTP status alone is not product success", async ({ request }) => {
    const plugin = await request.get("/plugin");
    expect(plugin.ok()).toBeTruthy();
    const html = await plugin.text();
    expect(html).toContain(
      "Installation does not run tests, download a runtime or perform work by itself.",
    );
    const path = await (await request.get("/path")).text();
    expect(path).toContain("Decision: block");
    expect(path).toContain("No live model was scored.");
    const home = await (await request.get("/")).text();
    expect(home).toContain("Invented example");
    expect(home).toContain("A person decides production.");
  });
});

const factoryChapters = [
  { id: "chapter-launch", heading: "Review the change in front of you.", stage: "launch" },
  { id: "chapter-plan", heading: "One entry, then a scoped plan.", stage: "plan" },
  { id: "chapter-review", heading: "Gather the evidence, then review it.", stage: "review" },
  { id: "chapter-verify", heading: "Fail, retry, then pass.", stage: "verify" },
  { id: "chapter-compare", heading: "Compare the results. Inspect the trace.", stage: "compare" },
  { id: "chapter-gate", heading: "A person holds or releases.", stage: "gate" },
  { id: "chapter-finale", heading: "The whole track, then the next step.", stage: "finale" },
] as const;

const factoryWidths = [
  { name: "w320", width: 320, height: 720 },
  { name: "w390", width: 390, height: 844 },
  { name: "w640", width: 640, height: 900 },
  { name: "w768", width: 768, height: 1024 },
  { name: "w960", width: 960, height: 900 },
  { name: "w1024", width: 1024, height: 900 },
  { name: "w1101", width: 1101, height: 900 },
  { name: "w1120", width: 1120, height: 900 },
  { name: "w1280", width: 1280, height: 800 },
  { name: "w1440", width: 1440, height: 900 },
] as const;

async function marbleDocumentY(page: Page) {
  return page.locator("#factory-marble").evaluate((node) => {
    const rect = node.getBoundingClientRect();
    return rect.top + window.scrollY;
  });
}

async function boxesOverlap(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
) {
  return !(
    a.x + a.width <= b.x ||
    b.x + b.width <= a.x ||
    a.y + a.height <= b.y ||
    b.y + b.height <= a.y
  );
}

async function marbleSample(page: Page) {
  return page.evaluate(() => {
    const marble = document.getElementById("factory-marble");
    const factory = document.querySelector("[data-factory]");
    if (!marble || !factory) return null;
    const disk = marble.getBoundingClientRect();
    const root = factory.getBoundingClientRect();
    const copy = [
      ...document.querySelectorAll(
        "h1, h2, h3, .gate-copy, .kicker, .factory-status, .pass-label, .job-preview, .sample-hero, button, a.install",
      ),
    ];
    const hits: string[] = [];
    for (const node of copy) {
      const box = node.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) continue;
      const overlap = !(
        disk.right <= box.left ||
        box.right <= disk.left ||
        disk.bottom <= box.top ||
        box.bottom <= disk.top
      );
      if (overlap) hits.push(`${node.tagName}.${node.id || node.className}`);
    }
    return {
      disk: { x: disk.x, y: disk.y, width: disk.width, height: disk.height },
      factory: { left: root.left, right: root.right, top: root.top, bottom: root.bottom },
      viewport: { width: window.innerWidth, height: window.innerHeight },
      hits,
      clippedFactory:
        disk.left < root.left - 0.5 ||
        disk.right > root.right + 0.5 ||
        disk.top < root.top - 0.5 ||
        disk.bottom > root.bottom + 0.5,
    };
  });
}

async function assertMarbleClear(page: Page) {
  const sample = await marbleSample(page);
  expect(sample).toBeTruthy();
  expect(sample!.hits, sample!.hits.join(", ")).toEqual([]);
  expect(sample!.clippedFactory).toBe(false);
  expect(sample!.disk.x).toBeGreaterThanOrEqual(-0.5);
  expect(sample!.disk.x + sample!.disk.width).toBeLessThanOrEqual(sample!.viewport.width + 0.5);
}

async function reveal(page: Page, id: string) {
  const stage = page.locator(`#${id} [data-track-stage]`);
  if ((await stage.count()) > 0) await stage.scrollIntoViewIfNeeded();
  else await page.locator(`#${id}`).scrollIntoViewIfNeeded();
}

async function marbleInViewport(page: Page) {
  return page.locator("#factory-marble").evaluate((node) => {
    const disk = node.getBoundingClientRect();
    return (
      disk.bottom > 0 &&
      disk.top < window.innerHeight &&
      disk.right > 0 &&
      disk.left < window.innerWidth
    );
  });
}

async function followLaunchFromIdle(page: Page) {
  await reveal(page, "chapter-plan");
  await expect(page.locator("#factory-status")).toContainText(
    /Plan recorded|Scroll (back )?to Review|Review recorded/,
  );
  await reveal(page, "chapter-review");
  await expect(page.locator("#factory-marble")).toHaveAttribute("data-stage", "review", {
    timeout: 8000,
  });
}

async function followLaunch(page: Page) {
  await page.getByRole("button", { name: "Run the scripted sample" }).click();
  await followLaunchFromIdle(page);
}

async function followVerify(page: Page) {
  await reveal(page, "chapter-verify");
  await page.getByRole("button", { name: "Run the check loop" }).click();
  await reveal(page, "chapter-verify");
  await expect(page.locator("#verify-status")).toContainText("Pass 2 passed", { timeout: 12000 });
  await reveal(page, "chapter-compare");
  await expect(page.locator("#factory-marble")).toHaveAttribute("data-stage", /compare|inspect/, {
    timeout: 8000,
  });
  await reveal(page, "chapter-compare");
  await expect(page.locator("#factory-marble")).toHaveAttribute("data-stage", /inspect|gate/, {
    timeout: 8000,
  });
  const gateStatus = page.locator("#gate-status");
  await expect(gateStatus).toHaveText("Scroll to the hold to continue the sample.");
  await reveal(page, "chapter-gate");
  await expect(page.locator("#factory-marble")).toHaveAttribute("data-stage", "gate", {
    timeout: 8000,
  });
  await expect(gateStatus).toHaveText("Hold. A person decides production.");
}

async function followLift(page: Page) {
  await reveal(page, "chapter-gate");
  await page.getByRole("button", { name: "Lift the hold" }).click();
  await followToFinale(page);
}

async function followToFinale(page: Page) {
  await reveal(page, "chapter-gate");
  await expect(page.locator("#factory-marble")).toHaveAttribute("data-stage", /exit|finale/, {
    timeout: 8000,
  });
  await reveal(page, "chapter-finale");
  await expect(page.locator("#factory-marble")).toHaveAttribute("data-stage", "finale", {
    timeout: 8000,
  });
}

async function expectFinaleStatus(page: Page, caption: string) {
  await expect(page.locator("#finale-progress")).toHaveText(caption);
  await expect(page.locator("#factory-status")).toHaveText(caption);
  await expect(page.locator("#gate-status")).toHaveText(
    "Barrier lifted for this sample. A person still decides production.",
  );
}

test.describe("factory landing", () => {
  for (const viewport of [
    { name: "mobile", width: 390, height: 844 },
    { name: "desktop", width: 1440, height: 900 },
  ] as const) {
    test(`chapters stay usable at ${viewport.name}`, async ({ page }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.goto("/");
      await expect(page.locator("#factory-marble")).toBeVisible();
      await expect(page.locator("#factory-track")).toBeVisible();
      await expect(page.getByText("Scripted sample. No live model was scored.")).toBeVisible();
      for (const chapter of factoryChapters) {
        const section = page.locator(`#${chapter.id}`);
        await section.scrollIntoViewIfNeeded();
        await expect(section.getByRole("heading", { name: chapter.heading })).toBeVisible();
        if (chapter.id === "chapter-verify") {
          await expect(section.locator(".retry-loop")).toBeVisible();
        }
        if (chapter.id === "chapter-compare") {
          await expect(section.locator(".compare-fork")).toBeVisible();
        }
        await documentFits(page);
      }
      const launchY = await marbleDocumentY(page);
      await followLaunch(page);
      await expect(page.locator('[data-plan-pill="planned"]')).toHaveAttribute(
        "data-active",
        "true",
      );
      expect(await marbleDocumentY(page)).toBeGreaterThan(launchY);
      await followVerify(page);
      await expect(page.locator("#job-verify")).toContainText("INCOMPLETE");
      await expect(page.locator("#job-resume")).toContainText("BLOCK");
      const heldY = await marbleDocumentY(page);
      await followLift(page);
      await expect(page.locator("#chapter-gate")).toHaveAttribute("data-open", "true");
      expect(await marbleDocumentY(page)).toBeGreaterThan(heldY - 1);
      await expectFinaleStatus(
        page,
        "Marble reached the overview. A person still decides production.",
      );
      await expect(page.locator('[data-overview="gate"]')).toHaveAttribute("data-reached", "true");
      await page.getByRole("button", { name: "Run it again" }).click();
      await expect(page.locator("[data-factory]")).toHaveAttribute("data-gate", "held");
      await expect(page.locator("[data-factory]")).toHaveAttribute("data-verify", "idle");
      await expect(page.locator("#factory-marble")).toHaveAttribute(
        "data-stage",
        /launch|plan|review/,
      );
      await expect(page.locator('[data-job="inspect"]')).toHaveAttribute("aria-pressed", "false");
      await expect(page.locator("#factory-status")).toContainText(
        /running|Plan recorded|Scroll (back )?to/,
      );
      await documentFits(page);
    });
  }

  for (const viewport of factoryWidths) {
    test(`geometry stays clear at ${viewport.name}`, async ({ page }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.goto("/");
      await documentFits(page);
      await page.locator("#chapter-plan").scrollIntoViewIfNeeded();
      const planHeading = await page.locator("#plan-heading").boundingBox();
      const planStops = await page.locator(".plan-stops").boundingBox();
      expect(planHeading).toBeTruthy();
      expect(planStops).toBeTruthy();
      expect(await boxesOverlap(planHeading!, planStops!)).toBe(false);
      await page.locator("#chapter-verify").scrollIntoViewIfNeeded();
      const evidence = await page.locator("#job-verify").boundingBox();
      expect(evidence?.width ?? 0).toBeGreaterThanOrEqual(180);
      await page.locator("#chapter-compare").scrollIntoViewIfNeeded();
      const comparePane = await page.locator(".compare-pane").boundingBox();
      const inspectPane = await page.locator(".inspect-pane").boundingBox();
      expect(comparePane).toBeTruthy();
      expect(inspectPane).toBeTruthy();
      expect(await boxesOverlap(comparePane!, inspectPane!)).toBe(false);
      await page.locator("#chapter-gate").scrollIntoViewIfNeeded();
      const disclaimer = await page.locator(".gate-copy").boundingBox();
      const barrier = await page.locator(".gate-bar").boundingBox();
      expect(disclaimer).toBeTruthy();
      expect(barrier).toBeTruthy();
      expect(await boxesOverlap(disclaimer!, barrier!)).toBe(false);
      await page.locator("#factory-marble").scrollIntoViewIfNeeded();
      await assertMarbleClear(page);
      await followVerify(page);
      await assertMarbleClear(page);
      await followLift(page);
      await reveal(page, "chapter-gate");
      const lifted = await page.locator(".gate-bar").boundingBox();
      const liftedDisclaimer = await page.locator(".gate-copy").boundingBox();
      expect(await boxesOverlap(liftedDisclaimer!, lifted!)).toBe(false);
    });
  }

  for (const viewport of factoryWidths) {
    test(`shared track stays joined at ${viewport.name}`, async ({ page }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.goto("/");
      await expect(page.locator("#factory-track")).toBeVisible();
      await expect(page.locator("#marble-path")).toHaveAttribute("d", /M /);
      const joined = await page.evaluate(() => {
        const path = document.getElementById("marble-path") as SVGPathElement | null;
        const rails = document.querySelectorAll("#factory-rails .twin-rail");
        if (!path) return { length: 0, rails: 0, curves: false };
        return {
          length: path.getTotalLength(),
          rails: rails.length,
          curves:
            (path.getAttribute("d") ?? "").includes("C ") ||
            (path.getAttribute("d") ?? "").split("L").length > 8,
        };
      });
      expect(joined.length).toBeGreaterThan(800);
      expect(joined.rails).toBeGreaterThanOrEqual(8);
      expect(joined.curves).toBe(true);
      const reach = await page.evaluate(() => {
        const path = document.getElementById("marble-path") as SVGPathElement | null;
        const finale = document.querySelector('[data-track-stage="finale"]');
        const factory = document.querySelector("[data-factory]");
        if (!path || !finale || !factory) return { fill: "", endY: 0, finaleY: 0, schematicH: 0 };
        const end = path.getPointAtLength(path.getTotalLength());
        const root = factory.getBoundingClientRect();
        const stage = finale.getBoundingClientRect();
        const schematic = document.getElementById("track-schematic");
        return {
          fill: getComputedStyle(path).fill,
          endY: end.y,
          finaleY: stage.top - root.top + stage.height / 2,
          schematicH: schematic?.getBoundingClientRect().height ?? 0,
        };
      });
      expect(reach.fill === "none" || reach.fill === "rgba(0, 0, 0, 0)").toBe(true);
      expect(Math.abs(reach.endY - reach.finaleY)).toBeLessThan(8);
      const overview = await page.evaluate(() => {
        const schematic = document.getElementById(
          "track-schematic",
        ) as unknown as SVGSVGElement | null;
        const rail = document.querySelector(
          "#schematic-rails .twin-rail.core",
        ) as unknown as SVGPathElement | null;
        const gate = document.querySelector("#schematic-rails .schematic-gate");
        if (!schematic || !rail || !gate) {
          return { height: 0, loopW: 0, loopH: 0, forkGap: 0, gateW: 0, inside: false };
        }
        const box = schematic.getBoundingClientRect();
        const ctm = rail.getScreenCTM();
        const length = rail.getTotalLength();
        const points: { x: number; y: number }[] = [];
        for (let i = 0; i <= 360; i += 1) {
          const local = rail.getPointAtLength((length * i) / 360);
          const svgPoint = schematic.createSVGPoint();
          svgPoint.x = local.x;
          svgPoint.y = local.y;
          const screen = ctm ? svgPoint.matrixTransform(ctm) : local;
          points.push({ x: screen.x, y: screen.y });
        }
        const midY = box.top + box.height * 0.38;
        const loopPts = points.filter(
          (point) => point.y > box.top + box.height * 0.22 && point.y < midY,
        );
        const loopW =
          Math.max(...loopPts.map((point) => point.x)) -
          Math.min(...loopPts.map((point) => point.x));
        const loopH =
          Math.max(...loopPts.map((point) => point.y)) -
          Math.min(...loopPts.map((point) => point.y));
        const forkPts = points.filter(
          (point) => point.y > box.top + box.height * 0.42 && point.y < box.top + box.height * 0.7,
        );
        const forkRows = forkPts.filter((point) => point.x > box.left + box.width * 0.35);
        const forkGap =
          forkRows.length === 0
            ? 0
            : Math.max(...forkRows.map((point) => point.y)) -
              Math.min(...forkRows.map((point) => point.y));
        const gateBox = gate.getBoundingClientRect();
        const inside =
          gateBox.top >= box.top - 1 &&
          gateBox.bottom <= box.bottom + 1 &&
          gateBox.left >= box.left - 1 &&
          gateBox.right <= box.right + 1;
        return {
          height: box.height,
          loopW,
          loopH,
          forkGap,
          gateW: gateBox.width,
          inside,
        };
      });
      expect(overview.height).toBeLessThanOrEqual(560);
      if (viewport.width < 768) {
        expect(overview.height).toBeGreaterThanOrEqual(320);
        expect(overview.height).toBeLessThanOrEqual(400);
      } else {
        expect(overview.height).toBeGreaterThanOrEqual(420);
        expect(overview.height).toBeLessThanOrEqual(520);
      }
      expect(overview.loopW).toBeGreaterThan(36);
      expect(overview.loopH).toBeGreaterThan(24);
      expect(overview.forkGap).toBeGreaterThan(28);
      expect(overview.gateW).toBeGreaterThan(48);
      expect(overview.inside).toBe(true);
      const cradle = await page.locator(".launch-cradle").boundingBox();
      expect(cradle).toBeTruthy();
      expect(cradle!.x).toBeGreaterThanOrEqual(-0.5);
      expect(cradle!.x + cradle!.width).toBeLessThanOrEqual(viewport.width + 0.5);
      await page.locator("#chapter-finale").scrollIntoViewIfNeeded();
      const schematic = await page.locator("#schematic-rails path").count();
      expect(schematic).toBeGreaterThanOrEqual(8);
    });
  }

  test("keyboard can launch, retry, lift, and replay", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    await page.getByRole("button", { name: "Run the scripted sample" }).focus();
    await page.keyboard.press("Enter");
    await reveal(page, "chapter-plan");
    await expect(page.locator("[data-factory]")).toHaveAttribute("data-run", "planned");
    await reveal(page, "chapter-review");
    await page.getByRole("button", { name: "Plan", exact: true }).focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#job-plan-heading")).toBeFocused();
    await page.getByRole("button", { name: "Inspect", exact: true }).focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#inspect-heading")).toBeFocused();
    await reveal(page, "chapter-verify");
    await page.getByRole("button", { name: "Run the check loop" }).focus();
    await page.keyboard.press("Enter");
    await reveal(page, "chapter-verify");
    await expect(page.locator("#verify-status")).toContainText("Pass 2 passed", { timeout: 12000 });
    await reveal(page, "chapter-compare");
    await expect(page.locator("#factory-marble")).toHaveAttribute("data-stage", /compare|inspect/, {
      timeout: 8000,
    });
    await reveal(page, "chapter-compare");
    await expect(page.locator("#factory-marble")).toHaveAttribute("data-stage", /inspect|gate/, {
      timeout: 8000,
    });
    await reveal(page, "chapter-gate");
    await expect(page.locator("#factory-marble")).toHaveAttribute("data-stage", "gate", {
      timeout: 8000,
    });
    await page.getByRole("button", { name: "Lift the hold" }).focus();
    await page.keyboard.press("Space");
    await expect(page.locator("#chapter-gate")).toHaveAttribute("data-open", "true");
    await reveal(page, "chapter-gate");
    await expect(page.locator("#factory-marble")).toHaveAttribute("data-stage", /exit|finale/, {
      timeout: 8000,
    });
    await reveal(page, "chapter-finale");
    await page.getByRole("button", { name: "Run it again" }).focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("[data-factory]")).toHaveAttribute("data-gate", "held");
    await expect(page.locator('[data-job="inspect"]')).toHaveAttribute("aria-pressed", "false");
  });

  test("idle Verify shortcut does not announce a finished check", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    await page.getByRole("button", { name: "Verify", exact: true }).click();
    await expect(page.locator("#job-verify-heading")).toBeFocused();
    await expect(page.locator("#verify-status")).toHaveText("Verify idle.");
    await expect(page.locator("[data-factory]")).toHaveAttribute("data-verify", "idle");
    await expect(page.locator("[data-factory]")).toHaveAttribute("data-progress", "launch");
    await expect(page.locator("#factory-marble")).toHaveAttribute("data-stage", "launch");
  });

  test("early launch interruption cancels the pending plan", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    await page.getByRole("button", { name: "Run the scripted sample" }).click();
    await page.getByRole("button", { name: "Run it again" }).click();
    await reveal(page, "chapter-plan");
    await page.waitForTimeout(700);
    await expect(page.locator("[data-factory]")).toHaveAttribute("data-verify", "idle");
    await expect(page.locator("#factory-status")).toContainText(/running|Plan recorded/);
    await expect(page.locator("#verify-status")).toHaveText("Verify idle.");
  });

  test("lift during retry ignores stale verify callbacks", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    await reveal(page, "chapter-verify");
    await page.getByRole("button", { name: "Run the check loop" }).click();
    await reveal(page, "chapter-verify");
    await expect(page.locator("[data-factory]")).toHaveAttribute("data-verify", "fail");
    await expect(page.locator("[data-factory]")).toHaveAttribute("data-verify", "retry", {
      timeout: 4000,
    });
    await page.getByRole("button", { name: "Lift the hold" }).click();
    await reveal(page, "chapter-gate");
    await expect(page.locator("#factory-marble")).toHaveAttribute("data-stage", /exit|finale/, {
      timeout: 8000,
    });
    await reveal(page, "chapter-finale");
    await expect(page.locator("[data-factory]")).toHaveAttribute("data-gate", "lifted");
    await expect(page.locator("#chapter-gate")).toHaveAttribute("data-open", "true");
    await expect(page.locator("#factory-marble")).toHaveAttribute("data-stage", /exit|finale/, {
      timeout: 8000,
    });
    await expect(page.locator("[data-factory]")).toHaveAttribute("data-verify", "canceled");
    await expect(page.locator("#verify-pass-label")).not.toHaveText("Retrying the scripted check.");
    await expect(page.locator('[data-overview="launch"]')).toHaveAttribute("data-reached", "true");
    await expect(page.locator('[data-overview="verify"]')).toHaveAttribute("data-reached", "false");
    await expect(page.locator('[data-overview="compare"]')).toHaveAttribute(
      "data-reached",
      "false",
    );
    await expect(page.locator('[data-overview="plan"]')).toHaveAttribute(
      "data-state",
      "unfinished",
    );
  });

  test("end-to-end progression keeps honest fixture statuses", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    await followLaunch(page);
    await followVerify(page);
    await expect(page.locator("#job-verify")).toContainText("INCOMPLETE");
    await expect(page.locator("#job-resume")).toContainText("BLOCK");
    await followLift(page);
    await expect(page.locator("#job-verify")).toContainText("INCOMPLETE");
    await expect(page.locator("#job-resume")).toContainText("BLOCK");
  });

  test("held scroll cannot carry the marble past the closed gate", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    await followVerify(page);
    const held = await marbleDocumentY(page);
    await page.locator("#chapter-finale").scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.waitForTimeout(200);
    await expect(page.locator("[data-factory]")).toHaveAttribute("data-gate", "held");
    await expect(page.locator("#factory-marble")).toHaveAttribute("data-stage", "gate");
    expect(Math.abs((await marbleDocumentY(page)) - held)).toBeLessThan(2);
  });

  test("repeated Replay from fail and retry reruns from launch", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    await reveal(page, "chapter-verify");
    await page.getByRole("button", { name: "Run the check loop" }).click();
    await reveal(page, "chapter-verify");
    await expect(page.locator("[data-factory]")).toHaveAttribute("data-verify", "fail");
    await page.getByRole("button", { name: "Run it again" }).click();
    await expect(page.locator("#factory-marble")).toHaveAttribute("data-stage", /launch|plan/);
    await reveal(page, "chapter-verify");
    await page.getByRole("button", { name: "Run the check loop" }).click();
    await reveal(page, "chapter-verify");
    await expect(page.locator("[data-factory]")).toHaveAttribute("data-verify", /fail|retry/);
    await page.getByRole("button", { name: "Run it again" }).click();
    await page.waitForTimeout(900);
    await expect(page.locator("[data-factory]")).toHaveAttribute("data-verify", "idle");
    await expect(page.locator("[data-factory]")).toHaveAttribute("data-gate", "held");
    await expect(page.locator("#verify-pass-label")).toHaveText("Waiting for the scripted check.");
    await expect(page.locator("#job-verify")).toContainText("Status: INCOMPLETE");
    await expect(page.locator("#factory-status")).toContainText(
      /running|Plan recorded|Scroll (back )?to/,
    );
  });

  test("reduced motion keeps every chapter operable", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    for (const chapter of factoryChapters) {
      await expect(page.locator(`#${chapter.id}`)).toBeVisible();
    }
    await followLaunch(page);
    await followVerify(page);
    await expect(page.locator("#verify-pass-label")).toContainText("Pass 2 hits pass");
    await expect(page.locator("#job-verify")).toContainText("INCOMPLETE");
    await followLift(page);
    await expect(page.locator("#gate-status")).toContainText("A person still decides production");
    await documentFits(page);
  });

  for (const scheme of ["light", "dark"] as const) {
    test(`CTA and skip-link contrast holds in ${scheme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto("/");
      const contrast = async (selector: string) =>
        page.locator(selector).evaluate((node) => {
          const style = getComputedStyle(node);
          const parse = (value: string) => {
            const match = value.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
            return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : [0, 0, 0];
          };
          const lum = ([r, g, b]: number[]) => {
            const chan = (c: number) => {
              const s = c / 255;
              return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
            };
            return 0.2126 * chan(r) + 0.7152 * chan(g) + 0.0722 * chan(b);
          };
          const fg = lum(parse(style.color));
          const bg = lum(parse(style.backgroundColor));
          const lighter = Math.max(fg, bg);
          const darker = Math.min(fg, bg);
          return (lighter + 0.05) / (darker + 0.05);
        });
      expect(await contrast("#chapter-launch a.install")).toBeGreaterThanOrEqual(4.5);
      expect(await contrast("#copy-request")).toBeGreaterThanOrEqual(4.5);
      expect(await contrast("#chapter-finale a.install")).toBeGreaterThanOrEqual(4.5);
      await page.locator(".skip").focus();
      expect(await contrast(".skip")).toBeGreaterThanOrEqual(4.5);
    });

    test(`keyboard focus and selected shortcuts stay distinct in ${scheme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto("/");
      await page.keyboard.press("Tab");
      await expect(page.locator(".skip")).toBeFocused();
      const tabTo = async (selector: string) => {
        for (let i = 0; i < 40; i += 1) {
          if (await page.locator(selector).evaluate((node) => node === document.activeElement)) {
            return;
          }
          await page.keyboard.press("Tab");
        }
        throw new Error(`Tab did not reach ${selector}`);
      };
      const focusRing = async (selector: string) =>
        page.locator(selector).evaluate((node) => {
          const style = getComputedStyle(node);
          const parse = (value: string) => {
            const match = value.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
            return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null;
          };
          const lum = (rgb: number[]) => {
            const chan = (c: number) => {
              const s = c / 255;
              return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
            };
            return 0.2126 * chan(rgb[0]) + 0.7152 * chan(rgb[1]) + 0.0722 * chan(rgb[2]);
          };
          const ratio = (a: number[], b: number[]) => {
            const lighter = Math.max(lum(a), lum(b));
            const darker = Math.min(lum(a), lum(b));
            return (lighter + 0.05) / (darker + 0.05);
          };
          const chapter = node.closest(".chapter") ?? document.body;
          const surface = parse(getComputedStyle(chapter).backgroundColor) ??
            parse(getComputedStyle(document.body).backgroundColor) ?? [240, 230, 207];
          const rings = [parse(style.outlineColor), parse(style.boxShadow)].filter(
            (value): value is number[] => value !== null,
          );
          return Math.max(0, ...rings.map((ring) => ratio(ring, surface)));
        });
      await tabTo("#chapter-launch a.install");
      expect(await focusRing("#chapter-launch a.install")).toBeGreaterThanOrEqual(3);
      await tabTo("#copy-request");
      expect(await focusRing("#copy-request")).toBeGreaterThanOrEqual(3);
      const idle = await page
        .locator('[data-job="review"]')
        .evaluate((node) => getComputedStyle(node).backgroundColor);
      await tabTo('[data-job="plan"]');
      await page.keyboard.press("Enter");
      const selected = await page.locator('[data-job="plan"]').evaluate((node) => {
        const style = getComputedStyle(node);
        return {
          background: style.backgroundColor,
          outline: style.outlineStyle,
          shadow: style.boxShadow,
        };
      });
      expect(selected.background).not.toBe(idle);
      expect(selected.outline === "solid" || selected.shadow !== "none").toBe(true);
      const selectedContrast = await page
        .locator('[data-job="plan"]')
        .evaluate((node, idleColor) => {
          const parse = (value: string) => {
            const match = value.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
            return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : [0, 0, 0];
          };
          const lum = (rgb: number[]) => {
            const chan = (c: number) => {
              const s = c / 255;
              return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
            };
            return 0.2126 * chan(rgb[0]) + 0.7152 * chan(rgb[1]) + 0.0722 * chan(rgb[2]);
          };
          const a = lum(parse(getComputedStyle(node).backgroundColor));
          const b = lum(parse(idleColor));
          const lighter = Math.max(a, b);
          const darker = Math.min(a, b);
          return (lighter + 0.05) / (darker + 0.05);
        }, idle);
      expect(selectedContrast).toBeGreaterThanOrEqual(3);
      await tabTo('nav a[href="/skills"]');
      expect(await focusRing('nav a[href="/skills"]')).toBeGreaterThanOrEqual(3);
      const seen = new Set<string>();
      for (let i = 0; i < 80; i += 1) {
        await page.keyboard.press("Tab");
        const info = await page.evaluate(() => {
          const node = document.activeElement;
          if (!(node instanceof HTMLElement)) return null;
          if (node === document.body) return null;
          const style = getComputedStyle(node);
          const parse = (value: string) => {
            const match = value.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
            return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null;
          };
          const lum = (rgb: number[]) => {
            const chan = (c: number) => {
              const s = c / 255;
              return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
            };
            return 0.2126 * chan(rgb[0]) + 0.7152 * chan(rgb[1]) + 0.0722 * chan(rgb[2]);
          };
          const ratio = (a: number[], b: number[]) => {
            const lighter = Math.max(lum(a), lum(b));
            const darker = Math.min(lum(a), lum(b));
            return (lighter + 0.05) / (darker + 0.05);
          };
          const surface = parse(
            getComputedStyle(node.closest(".chapter") ?? document.body).backgroundColor,
          ) ?? [22, 19, 17];
          const ring = parse(style.outlineColor);
          const key = `${node.tagName}:${node.id || node.getAttribute("href") || node.textContent?.trim()}`;
          return {
            key,
            ring: ring && style.outlineStyle !== "none" ? ratio(ring, surface) : 0,
          };
        });
        if (!info) break;
        if (seen.has(info.key) && seen.size > 8) break;
        seen.add(info.key);
        expect(info.ring, info.key).toBeGreaterThanOrEqual(3);
      }
      expect(seen.size).toBeGreaterThan(8);
      await page.locator("#chapter-finale").scrollIntoViewIfNeeded();
      await page.locator("#chapter-finale a.install").focus();
      await page.keyboard.press("Shift+Tab");
      await page.keyboard.press("Tab");
      expect(await focusRing("#chapter-finale a.install")).toBeGreaterThanOrEqual(3);
    });
  }

  test("idle Finale does not claim the marble reached the overview", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    await page.locator("#chapter-finale").scrollIntoViewIfNeeded();
    await expect(page.locator("#finale-progress")).toHaveText(
      "Marble at launch. Human disposition still missing.",
    );
    await expect(page.locator("#finale-progress")).not.toContainText("reached the overview");
    await expect(page.locator('[data-overview="launch"]')).toHaveAttribute("data-reached", "true");
    for (const key of ["plan", "review", "verify", "compare", "gate"]) {
      await expect(page.locator(`[data-overview="${key}"]`)).toHaveAttribute(
        "data-reached",
        "false",
      );
    }
    await expect(page.locator("#factory-marble")).toHaveAttribute("data-stage", "launch");
  });

  test("completed run marks every overview stage and names the arrival", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await followLaunch(page);
    await followVerify(page);
    await followLift(page);
    await expect(page.locator("#factory-marble")).toHaveAttribute("data-stage", "finale");
    await expect(page.locator("#finale-progress")).toHaveText(
      "Marble reached the overview. A person still decides production.",
    );
    for (const key of ["launch", "plan", "review", "verify", "compare", "gate"]) {
      await expect(page.locator(`[data-overview="${key}"]`)).toHaveAttribute(
        "data-reached",
        "true",
      );
    }
  });

  test("idle lift leaves unrun stages unfinished", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    await page.getByRole("button", { name: "Lift the hold" }).click();
    await reveal(page, "chapter-gate");
    await expect(page.locator("#factory-marble")).toHaveAttribute("data-stage", /exit|finale/, {
      timeout: 8000,
    });
    await reveal(page, "chapter-finale");
    await expect(page.locator("#factory-marble")).toHaveAttribute("data-stage", "finale", {
      timeout: 8000,
    });
    await expect(page.locator("[data-factory]")).toHaveAttribute("data-verify", "idle");
    await expect(page.locator('[data-overview="launch"]')).toHaveAttribute("data-reached", "true");
    await expect(page.locator('[data-overview="plan"]')).toHaveAttribute("data-reached", "false");
    await expect(page.locator('[data-overview="verify"]')).toHaveAttribute(
      "data-state",
      "unfinished",
    );
    await expect(page.locator("#finale-progress")).toContainText("Unfinished:");
  });

  test("completed run then Run it again resets gate verify and progress", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await followLaunch(page);
    await followVerify(page);
    await followLift(page);
    await page.getByRole("button", { name: "Run it again" }).click();
    await expect(page.locator("[data-factory]")).toHaveAttribute("data-gate", "held");
    await expect(page.locator("[data-factory]")).toHaveAttribute("data-verify", "idle");
    await expect(page.locator("#verify-pass-label")).toHaveText("Waiting for the scripted check.");
    await expect(page.locator("#verify-mark")).toHaveText("");
    await expect(page.locator("#factory-marble")).toHaveAttribute(
      "data-stage",
      /launch|plan|review/,
    );
    await expect(page.locator('[data-overview="verify"]')).toHaveAttribute("data-reached", "false");
    const progress = await page.locator("[data-factory]").getAttribute("data-progress");
    expect(progress === "launch" || progress === "plan" || progress === "review").toBe(true);
  });

  test("marble travel stays monotonic on a natural scroll without forcing the marble into view", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await page.getByRole("button", { name: "Run the scripted sample" }).click();
    const samples: number[] = [];
    let visibleMoving = 0;
    let moving = 0;
    const started = Date.now();
    await reveal(page, "chapter-plan");
    while (Date.now() - started < 2200) {
      const stage = await page.locator("#factory-marble").getAttribute("data-stage");
      if (stage === "plan") await reveal(page, "chapter-review");
      const length = Number(await page.locator("#factory-marble").getAttribute("data-path-length"));
      if (samples.length && Math.abs(length - samples[samples.length - 1]) > 1) {
        moving += 1;
        if (await marbleInViewport(page)) visibleMoving += 1;
      }
      samples.push(length);
      await page.waitForTimeout(40);
    }
    for (let i = 1; i < samples.length; i += 1) {
      expect(samples[i] + 2).toBeGreaterThanOrEqual(samples[i - 1]);
    }
    expect(moving).toBeGreaterThan(2);
    expect(visibleMoving).toBeGreaterThan(0);
    await expect(page.locator("#factory-marble")).toHaveAttribute("data-stage", "review", {
      timeout: 8000,
    });
  });

  test("jumping ahead or back does not invent arrivals or force the marble into view", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await page.getByRole("button", { name: "Run the scripted sample" }).click();
    await page.locator("#chapter-finale").scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    await expect(page.locator("#factory-marble")).toHaveAttribute("data-stage", "launch");
    await expect(page.locator("#factory-status")).toContainText(
      /Scroll back to Plan|Scroll to Plan/,
    );
    await expect(page.locator("#finale-progress")).toHaveText(
      "Marble at launch. Human disposition still missing.",
    );
    await expect(page.locator('[data-overview="plan"]')).toHaveAttribute("data-reached", "false");
    await reveal(page, "chapter-plan");
    await expect(page.locator("#factory-status")).toContainText(
      /Plan recorded|Scroll (back )?to Review|Review recorded/,
      { timeout: 8000 },
    );
    await page.locator("#chapter-launch").scrollIntoViewIfNeeded();
    await expect(page.locator("#factory-marble")).toHaveAttribute("data-stage", "plan");
  });

  test("rapid interruptions keep one coherent sample state", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    await page.getByRole("button", { name: "Run the scripted sample" }).click();
    await page.getByRole("button", { name: "Run the check loop" }).click();
    await page.getByRole("button", { name: "Lift the hold" }).click();
    await page.getByRole("button", { name: "Run it again" }).click();
    await page.waitForTimeout(500);
    await expect(page.locator("[data-factory]")).toHaveAttribute("data-gate", "held");
    await expect(page.locator("[data-factory]")).toHaveAttribute("data-verify", "idle");
    await expect(page.locator("#verify-pass-label")).toHaveText("Waiting for the scripted check.");
    await expect(page.locator("#factory-marble")).toHaveAttribute(
      "data-stage",
      /launch|plan|review/,
    );
  });

  test("mobile launch and finale stay tighter than the previous tall chapters", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    const launch = await page
      .locator("#chapter-launch")
      .evaluate((node) => node.getBoundingClientRect().height);
    const finale = await page
      .locator("#chapter-finale")
      .evaluate((node) => node.getBoundingClientRect().height);
    expect(launch).toBeLessThan(1100);
    expect(finale).toBeLessThan(1050);
    const schematic = await page.locator("#track-schematic").boundingBox();
    expect(schematic?.height ?? 0).toBeGreaterThanOrEqual(320);
    expect(schematic?.height ?? 0).toBeLessThanOrEqual(400);
  });

  test("leaving Verify during retry then lifting stays honest", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    await reveal(page, "chapter-verify");
    await page.getByRole("button", { name: "Run the check loop" }).click();
    await reveal(page, "chapter-verify");
    await expect(page.locator("[data-factory]")).toHaveAttribute("data-verify", "retry", {
      timeout: 8000,
    });
    await page.locator("#chapter-launch").scrollIntoViewIfNeeded();
    await page.getByRole("button", { name: "Lift the hold" }).click();
    await reveal(page, "chapter-gate");
    await expect(page.locator("#factory-marble")).toHaveAttribute("data-stage", /exit|finale/, {
      timeout: 8000,
    });
    await reveal(page, "chapter-finale");
    await expect(page.locator("[data-factory]")).toHaveAttribute("data-verify", "canceled");
    await expect(page.locator('[data-overview="verify"]')).toHaveAttribute("data-reached", "false");
    await expect(page.locator("#verify-status")).toContainText("INCOMPLETE");
    await expect(page.locator("#job-verify")).toContainText("INCOMPLETE");
  });

  test("leaving Compare before Inspect does not mark Inspect arrived", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await followLaunch(page);
    await reveal(page, "chapter-verify");
    await page.getByRole("button", { name: "Run the check loop" }).click();
    await reveal(page, "chapter-verify");
    await expect(page.locator("#verify-status")).toContainText("Pass 2 passed", { timeout: 12000 });
    await page.evaluate(() => {
      const stage = document.querySelector('[data-track-stage="compare"]');
      const rect = stage!.getBoundingClientRect();
      window.scrollBy(0, rect.top + rect.height * 0.28 - window.innerHeight * 0.45);
    });
    await expect(page.locator("#factory-marble")).toHaveAttribute("data-stage", "compare", {
      timeout: 8000,
    });
    await page.locator("#chapter-launch").scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
    await expect(page.locator("#factory-marble")).toHaveAttribute("data-stage", "compare");
    await expect(page.locator('[data-overview="compare"]')).toHaveAttribute(
      "data-inspect",
      "false",
    );
    await expect(page.locator("#finale-progress")).toContainText("Inspect still pending");
  });

  test("restart during retry and after a held gate clears stale completions", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    await reveal(page, "chapter-verify");
    await page.getByRole("button", { name: "Run the check loop" }).click();
    await reveal(page, "chapter-verify");
    await expect(page.locator("[data-factory]")).toHaveAttribute("data-verify", "retry", {
      timeout: 8000,
    });
    await page.getByRole("button", { name: "Run the scripted sample" }).click();
    await page.waitForTimeout(700);
    await expect(page.locator("[data-factory]")).toHaveAttribute("data-verify", "idle");
    await expect(page.locator("#verify-pass-label")).toHaveText("Waiting for the scripted check.");
    await expect(page.locator("#factory-marble")).toHaveAttribute(
      "data-stage",
      /launch|plan|review/,
    );
    await followVerify(page);
    await expect(page.locator("#factory-marble")).toHaveAttribute("data-stage", "gate");
    await page.getByRole("button", { name: "Run it again" }).click();
    await expect(page.locator("[data-factory]")).toHaveAttribute("data-gate", "held");
    await expect(page.locator("[data-factory]")).toHaveAttribute("data-verify", "idle");
    await expect(page.locator('[data-overview="gate"]')).toHaveAttribute("data-reached", "false");
  });

  test("replay resets the finale caption before the launch scroll", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await followLaunch(page);
    await followVerify(page);
    await followLift(page);
    await expect(page.locator("#finale-progress")).toContainText("reached the overview");
    await page.getByRole("button", { name: "Run it again" }).click();
    await expect(page.locator("#finale-progress")).not.toContainText("reached the overview");
    await expect(page.locator("[data-factory]")).toHaveAttribute("data-gate", "held");
    await expect(page.locator('[data-overview="verify"]')).toHaveAttribute("data-reached", "false");
  });

  test("resize keeps held and moving marble honest across 390 and 1440", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await followLaunch(page);
    await followVerify(page);
    const heldStage = await page.locator("#factory-marble").getAttribute("data-stage");
    expect(heldStage).toBe("gate");
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForTimeout(200);
    await expect(page.locator("#factory-marble")).toHaveAttribute("data-stage", "gate");
    await expect(page.locator("[data-factory]")).toHaveAttribute("data-gate", "held");
    const afterWide = Number(
      await page.locator("#factory-marble").getAttribute("data-path-length"),
    );
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(200);
    await expect(page.locator("#factory-marble")).toHaveAttribute("data-stage", "gate");
    await page.getByRole("button", { name: "Copy request" }).click();
    await page.waitForTimeout(150);
    await expect(page.locator("#factory-marble")).toHaveAttribute("data-stage", "gate");
    await page.getByRole("button", { name: "Lift the hold" }).click();
    await reveal(page, "chapter-gate");
    await expect(page.locator("#factory-marble")).toHaveAttribute("data-stage", /exit|finale/, {
      timeout: 8000,
    });
    await page.setViewportSize({ width: 1440, height: 900 });
    await reveal(page, "chapter-gate");
    await reveal(page, "chapter-finale");
    await expect(page.locator("#factory-marble")).toHaveAttribute("data-stage", /exit|finale/, {
      timeout: 8000,
    });
    expect(afterWide).toBeGreaterThan(0);
  });

  test("plan fan-out shows one pass branching into scoped categories", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await reveal(page, "chapter-plan");
    await expect(page.locator(".plan-fan-root")).toHaveText("One pass");
    await expect(page.locator("[data-plan-branch]")).toHaveCount(4);
    await expect(page.locator("#chapter-plan")).toContainText("does not start parallel agents");
  });

  for (const scheme of ["light", "dark"] as const) {
    test(`selected and focused nav ring stays distinct in ${scheme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto("/");
      const brand = page.locator("nav a.brand");
      await expect(brand).toHaveAttribute("aria-current", "page");
      await brand.focus();
      const ring = await brand.evaluate((node) => {
        const style = getComputedStyle(node);
        return {
          outline: style.outlineStyle,
          shadow: style.boxShadow,
        };
      });
      expect(ring.outline).toBe("solid");
      expect(ring.shadow).not.toBe("none");
      await page.locator('[data-job="plan"]').click();
      await page.locator('[data-job="plan"]').focus();
      const selected = await page.locator('[data-job="plan"]').evaluate((node) => {
        const style = getComputedStyle(node);
        return { pressed: node.getAttribute("aria-pressed"), shadow: style.boxShadow };
      });
      expect(selected.pressed).toBe("true");
      expect(selected.shadow).not.toBe("none");
    });

    test(`factory landing has no axe violations at 390 and 1440 in ${scheme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      for (const viewport of [
        { width: 390, height: 844 },
        { width: 1440, height: 900 },
      ]) {
        await page.setViewportSize(viewport);
        await page.goto("/");
        const results = await new AxeBuilder({ page }).analyze();
        expect(results.violations, JSON.stringify(results.violations)).toEqual([]);
      }
    });
  }

  for (const viewport of [
    { name: "mobile", width: 390, height: 844 },
    { name: "desktop", width: 1440, height: 900 },
  ] as const) {
    test(`verify edge exposure pauses until the rail is visible at ${viewport.name}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.goto("/");
      await followLaunch(page);
      await page.evaluate(() => {
        const node = document.querySelector('[data-track-stage="verify"]');
        const rect = node!.getBoundingClientRect();
        window.scrollBy(0, rect.top - (window.innerHeight - 76));
      });
      await page.waitForTimeout(80);
      const before = await page.evaluate(() => {
        const rail = document.querySelector('[data-track-stage="verify"]')!.getBoundingClientRect();
        return { visible: window.innerHeight - rail.top, top: rail.top };
      });
      expect(before.visible).toBeGreaterThan(60);
      expect(before.visible).toBeLessThan(90);
      await page.locator("#run-verify").evaluate((node) => (node as HTMLButtonElement).click());
      await page.waitForTimeout(1800);
      await expect(page.locator("[data-factory]")).not.toHaveAttribute("data-verify", "pass");
      await expect(page.locator("#factory-marble")).toHaveAttribute("data-stage", "review");
      const paused = await page.evaluate(() => {
        const disk = document.getElementById("factory-marble")!.getBoundingClientRect();
        return disk.top >= 0 && disk.bottom <= window.innerHeight;
      });
      expect(paused).toBe(true);
      await reveal(page, "chapter-verify");
      await expect(page.locator("#verify-status")).toContainText("Pass 2 passed", {
        timeout: 12000,
      });
      const arrived = await page.evaluate(() => {
        const disk = document.getElementById("factory-marble")!.getBoundingClientRect();
        return (
          disk.bottom > 0 &&
          disk.top < window.innerHeight &&
          disk.right > 0 &&
          disk.left < window.innerWidth
        );
      });
      expect(arrived).toBe(true);
    });

    test(`lift after pass 2 keeps verify reached at ${viewport.name}`, async ({ page }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.goto("/");
      await followLaunch(page);
      await reveal(page, "chapter-verify");
      await page.getByRole("button", { name: "Run the check loop" }).click();
      await expect(page.locator("#verify-status")).toContainText("Pass 2 passed", {
        timeout: 12000,
      });
      await expect(page.locator("[data-factory]")).toHaveAttribute("data-verify", "pass");
      await page.locator("#chapter-launch").scrollIntoViewIfNeeded();
      await expect(page.locator("#factory-status")).toContainText(/Scroll (back )?to Compare/);
      // Lift without scrolling to the gate so the exit wait overwrites its status.
      await page.getByRole("button", { name: "Lift the hold" }).dispatchEvent("click");
      await expect(page.locator("#gate-status")).toContainText(/Scroll (back )?to the hold/);
      await expect(page.locator("[data-factory]")).toHaveAttribute("data-verify", "pass");
      await expect(page.locator("[data-factory]")).toHaveAttribute("data-gate", "lifted");
      await expect(page.locator("#verify-status")).toContainText("Pass 2 passed");
      await expect(page.locator('[data-overview="verify"]')).toHaveAttribute(
        "data-reached",
        "true",
      );
      await expect(page.locator('[data-overview="compare"]')).toHaveAttribute(
        "data-reached",
        "false",
      );
      await expect(page.locator("#finale-progress")).toContainText("compare");
      await followToFinale(page);
      await expectFinaleStatus(
        page,
        "Marble reached the overview. Unfinished: compare, inspect. A person still decides production.",
      );
    });

    for (const motion of ["no-preference", "reduce"] as const) {
      test(`run after finale resets caption before overview at ${viewport.name} ${motion}`, async ({
        page,
      }) => {
        await page.emulateMedia({ reducedMotion: motion });
        await page.setViewportSize({ width: viewport.width, height: viewport.height });
        await page.goto("/");
        await followLaunch(page);
        await followVerify(page);
        await followLift(page);
        await expect(page.locator("#finale-progress")).toContainText("reached the overview");
        await page.locator("#run-sample").evaluate((node) => (node as HTMLButtonElement).click());
        const direct = await page.evaluate(() => ({
          caption: document.getElementById("finale-progress")!.textContent ?? "",
          stage: document.getElementById("factory-marble")!.dataset.stage,
        }));
        expect(direct.caption).not.toContain("reached the overview");
        expect(direct.stage).toBe("launch");
        await page.waitForTimeout(250);
        await expect(page.locator("#finale-progress")).not.toContainText("reached the overview");
        await followLaunchFromIdle(page);
        await followVerify(page);
        await followLift(page);
        await page
          .locator("#replay-sample")
          .evaluate((node) => (node as HTMLButtonElement).click());
        const replay = await page.evaluate(() => ({
          caption: document.getElementById("finale-progress")!.textContent ?? "",
          stage: document.getElementById("factory-marble")!.dataset.stage,
        }));
        expect(replay.caption).not.toContain("reached the overview");
        expect(["launch", "plan", "review"]).toContain(replay.stage);
        await page.waitForTimeout(250);
        await expect(page.locator("#finale-progress")).not.toContainText("reached the overview");
      });
    }

    test(`recheck restores verify entry and honest status at ${viewport.name}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.goto("/");
      await followLaunch(page);
      await followVerify(page);
      await followLift(page);
      await page.locator("#run-verify").evaluate((node) => (node as HTMLButtonElement).click());
      const during = await page.evaluate(() => {
        const marble = document.getElementById("factory-marble")!;
        const factory = document.querySelector("[data-factory]")!;
        return {
          stage: marble.dataset.stage,
          path: Number(marble.dataset.pathLength),
          verify: factory.getAttribute("data-verify"),
          gate: factory.getAttribute("data-gate"),
          progress: factory.getAttribute("data-progress"),
          status: document.getElementById("factory-status")!.textContent ?? "",
          verifyStatus: document.getElementById("verify-status")!.textContent ?? "",
          caption: document.getElementById("finale-progress")!.textContent ?? "",
        };
      });
      expect(during.stage).toBe("review");
      expect(during.gate).toBe("held");
      expect(during.progress).toBe("review");
      expect(during.status).toContain("Review recorded");
      expect(during.caption).toContain("Marble reached Review");
      expect(during.caption).not.toContain("reached the overview");
      expect(during.verify === "queued" || during.verify === "idle").toBe(true);
      await expect(page.locator('[data-overview="verify"]')).toHaveAttribute(
        "data-reached",
        "false",
      );
      await expect(page.locator('[data-overview="gate"]')).toHaveAttribute("data-reached", "false");
      await reveal(page, "chapter-verify");
      await expect(page.locator("#verify-status")).toContainText("Pass 2 passed", {
        timeout: 12000,
      });
      await expect(page.locator("#job-verify")).toContainText("INCOMPLETE");
      await expect(page.locator("[data-factory]")).toHaveAttribute("data-verify", "pass");
    });
  }

  test("plan review label wraps on whole words at 390", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await reveal(page, "chapter-plan");
    const wrap = await page.evaluate(() => {
      const el = document.querySelector('[data-plan-branch="review"]')!;
      const range = document.createRange();
      range.selectNodeContents(el);
      const rects = [...range.getClientRects()];
      return {
        text: el.textContent,
        lines: rects.length,
        overflowWrap: getComputedStyle(el).overflowWrap,
        lastWidth: rects.at(-1)?.width ?? 0,
      };
    });
    expect(wrap.text).toBe("Review evidence");
    expect(wrap.overflowWrap).toBe("normal");
    expect(wrap.lastWidth).toBeGreaterThan(12);
  });
});
