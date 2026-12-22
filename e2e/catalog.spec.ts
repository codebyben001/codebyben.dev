import { readFileSync } from "node:fs";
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
});
