import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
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
  { name: "w768", width: 768, height: 1024 },
  { name: "w1024", width: 1024, height: 900 },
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

test.describe("factory landing", () => {
  for (const viewport of [
    { name: "mobile", width: 390, height: 844 },
    { name: "desktop", width: 1440, height: 900 },
  ] as const) {
    test(`chapters stay usable at ${viewport.name}`, async ({ page }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.goto("/");
      await expect(page.locator("#factory-marble")).toBeVisible();
      await expect(page.getByText("Scripted sample. No live model was scored.")).toBeVisible();
      let previousY = -1;
      for (const chapter of factoryChapters) {
        const section = page.locator(`#${chapter.id}`);
        if (chapter.id === "chapter-launch") {
          await page.evaluate(() => window.scrollTo(0, 0));
        } else {
          await section.scrollIntoViewIfNeeded();
        }
        await expect(section.getByRole("heading", { name: chapter.heading })).toBeVisible();
        await expect.poll(async () => marbleDocumentY(page)).toBeGreaterThan(previousY);
        previousY = await marbleDocumentY(page);
        if (chapter.id === "chapter-verify") {
          await expect(section.locator(".retry-loop")).toBeVisible();
        }
        if (chapter.id === "chapter-compare") {
          await expect(section.locator(".compare-fork")).toBeVisible();
        }
        await documentFits(page);
        await page.screenshot({
          path: `test-results/factory-${chapter.id}-${viewport.name}.png`,
        });
      }
      await page.getByRole("button", { name: "Run the scripted sample" }).click();
      await expect(page.locator("#factory-status")).toContainText("Plan recorded");
      await expect(page.locator('[data-plan-pill="planned"]')).toHaveAttribute(
        "data-active",
        "true",
      );
      await expect(page.locator("#factory-marble")).toHaveAttribute("data-stage", /plan|review/);
      await page.getByRole("button", { name: "Run the check loop" }).click();
      await expect(page.locator("#verify-status")).toContainText("Pass 2 passed");
      await expect(page.locator("#job-verify")).toContainText("INCOMPLETE");
      await expect(page.locator("#factory-marble")).toHaveAttribute("data-stage", "verify-pass");
      await page.getByRole("button", { name: "Lift the hold" }).click();
      await expect(page.locator("#chapter-gate")).toHaveAttribute("data-open", "true");
      await expect(page.locator("#gate-status")).toContainText("A person still decides production");
      await page.locator("#chapter-finale").scrollIntoViewIfNeeded();
      await expect(page.locator("#finale-progress")).toContainText(
        "person still decides production",
      );
      await page.getByRole("button", { name: "Run it again" }).click();
      await expect(page.locator("[data-factory]")).toHaveAttribute("data-run", "idle");
      await expect(page.locator("#factory-marble")).toHaveAttribute("data-stage", "launch");
      await expect(page.locator('[data-job="inspect"]')).toHaveAttribute("aria-pressed", "false");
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
      await page.locator("#chapter-gate").scrollIntoViewIfNeeded();
      const disclaimer = await page.locator(".gate-copy").boundingBox();
      const barrier = await page.locator(".gate-bar").boundingBox();
      expect(disclaimer).toBeTruthy();
      expect(barrier).toBeTruthy();
      expect(await boxesOverlap(disclaimer!, barrier!)).toBe(false);
      await page.getByRole("button", { name: "Lift the hold" }).click();
      const lifted = await page.locator(".gate-bar").boundingBox();
      const liftedDisclaimer = await page.locator(".gate-copy").boundingBox();
      expect(await boxesOverlap(liftedDisclaimer!, lifted!)).toBe(false);
    });
  }

  for (const viewport of [
    { name: "w320", width: 320, height: 720 },
    { name: "w390", width: 390, height: 844 },
  ] as const) {
    test(`mobile rails stay off copy at ${viewport.name}`, async ({ page }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.goto("/");
      await expect(page.locator(".chapter-track").first()).toBeHidden();
      const hits = await page.evaluate(() => {
        const graphics = [...document.querySelectorAll("svg")].filter((node) => {
          const style = getComputedStyle(node);
          return style.display !== "none" && style.visibility !== "hidden";
        });
        const copy = [
          ...document.querySelectorAll(
            "h1, h2, h3, p, button, a.install, .job-preview, .request, figcaption, .sample-hero, li, .kicker",
          ),
        ];
        const overlaps = [];
        for (const graphic of graphics) {
          const a = graphic.getBoundingClientRect();
          if (a.width === 0 || a.height === 0) continue;
          for (const node of copy) {
            const b = node.getBoundingClientRect();
            if (b.width === 0 || b.height === 0) continue;
            const hit = !(
              a.right <= b.left ||
              b.right <= a.left ||
              a.bottom <= b.top ||
              b.bottom <= a.top
            );
            if (hit) {
              overlaps.push(
                `${graphic.className.baseVal || graphic.className} ∩ ${node.tagName}.${node.className}`,
              );
            }
          }
        }
        return overlaps;
      });
      expect(hits).toEqual([]);
      await documentFits(page);
    });
  }

  for (const viewport of [
    { name: "w768", width: 768, height: 1024 },
    { name: "w1024", width: 1024, height: 900 },
    { name: "w1280", width: 1280, height: 800 },
    { name: "w1440", width: 1440, height: 900 },
  ] as const) {
    test(`desktop rails stay in the left column at ${viewport.name}`, async ({ page }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.goto("/");
      await page.locator("#chapter-finale").scrollIntoViewIfNeeded();
      const hits = await page.evaluate(() => {
        const rails = [...document.querySelectorAll(".chapter-track.track-desktop")];
        const copy = [
          ...document.querySelectorAll(
            ".chapter-inner h1, .chapter-inner h2, .chapter-inner h3, .chapter-inner p, .chapter-inner button, .chapter-inner a, .chapter-inner li, .chapter-inner figcaption, .outcome",
          ),
        ];
        const overlaps = [];
        for (const rail of rails) {
          const a = rail.getBoundingClientRect();
          if (a.width === 0 || a.height === 0) continue;
          for (const node of copy) {
            const b = node.getBoundingClientRect();
            if (b.width === 0 || b.height === 0) continue;
            const hit = !(
              a.right <= b.left ||
              b.right <= a.left ||
              a.bottom <= b.top ||
              b.bottom <= a.top
            );
            if (hit)
              overlaps.push(`${rail.closest(".chapter")?.id} ∩ ${node.textContent?.slice(0, 40)}`);
          }
        }
        return overlaps;
      });
      expect(hits).toEqual([]);
      await expect(page.locator("#chapter-verify .retry-loop")).toBeVisible();
      const verifyPaths = await page
        .locator("#chapter-verify .chapter-track.track-desktop path")
        .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("d") ?? ""));
      expect(verifyPaths.some((d) => d.includes("196 328") || d.includes("228"))).toBe(false);
    });
  }

  test("keyboard can launch, retry, lift, and replay", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    await page.getByRole("button", { name: "Run the scripted sample" }).focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("[data-factory]")).toHaveAttribute("data-run", "planned");
    await page.getByRole("button", { name: "Plan", exact: true }).focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#job-plan-heading")).toBeFocused();
    await page.getByRole("button", { name: "Inspect", exact: true }).focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#inspect-heading")).toBeFocused();
    await page.getByRole("button", { name: "Run the check loop" }).focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#verify-mark")).toHaveText("✓");
    await page.getByRole("button", { name: "Lift the hold" }).focus();
    await page.keyboard.press("Space");
    await expect(page.locator("#chapter-gate")).toHaveAttribute("data-open", "true");
    await page.getByRole("button", { name: "Run it again" }).focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("[data-factory]")).toHaveAttribute("data-gate", "held");
    await expect(page.locator('[data-job="inspect"]')).toHaveAttribute("aria-pressed", "false");
  });

  test("replay cancels a stale sample and restores the idle marble", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    await page.getByRole("button", { name: "Run the scripted sample" }).click();
    await page.getByRole("button", { name: "Run the check loop" }).click();
    await page.locator("#chapter-finale").scrollIntoViewIfNeeded();
    await page.getByRole("button", { name: "Run it again" }).click();
    await page.waitForTimeout(900);
    await expect(page.locator("[data-factory]")).toHaveAttribute("data-run", "idle");
    await expect(page.locator("[data-factory]")).toHaveAttribute("data-verify", "idle");
    await expect(page.locator('[data-plan-pill="queued"]')).toHaveAttribute("data-active", "true");
    await expect(page.locator("#factory-marble")).toHaveAttribute("data-stage", "launch");
    await expect(page.locator("#job-verify")).toContainText("Status: INCOMPLETE");
  });

  test("reduced motion keeps every chapter operable", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    for (const chapter of factoryChapters) {
      await expect(page.locator(`#${chapter.id}`)).toBeVisible();
    }
    await page.getByRole("button", { name: "Run the scripted sample" }).click();
    await expect(page.locator("#factory-status")).toContainText("Plan recorded");
    await expect(page.locator("#factory-marble")).toHaveAttribute("data-stage", /plan|review/);
    await page.getByRole("button", { name: "Run the check loop" }).click();
    await expect(page.locator("#verify-pass-label")).toContainText("Pass 2 hits pass");
    await expect(page.locator("#job-verify")).toContainText("INCOMPLETE");
    await page.getByRole("button", { name: "Lift the hold" }).click();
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
  }
});
