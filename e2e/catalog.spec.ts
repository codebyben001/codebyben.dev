import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type Route } from "@playwright/test";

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
    expect(routes).not.toContain("/factory-kit");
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
          for (const route of [...routes, "/factory-kit"]) {
            await inspectRoute(page, route, blockCss);
          }
        });
      }
    }
  }

  function factoryInstalls(page: Page) {
    const install = page.locator("#install");
    return [
      {
        option: install.locator("div.install-option"),
        version: "19",
        command: "npx skills add codebyben.dev",
        revision: "008d82d2cb08be5569066e030b480e7939da6317",
      },
      {
        option: install.locator("details.install-option"),
        version: "24",
        command: "npx skills add https://factory.codebyben.dev/versions/0.1.0-preview.24",
        revision: "cbde3ee75f267d667a635a727773513e244847ee",
      },
      {
        option: install.locator("#factory-latest-optin"),
        version: "32",
        command: `npx skills add ${new URL(page.url()).origin}/versions/0.1.0-preview.32`,
        revision: null,
      },
    ];
  }

  async function checkCurrentOriginOptinTransport(page: Page) {
    // Exercise the exact current-origin address the no-script instruction gives.
    const origin = new URL(page.url()).origin;
    const scope = "/versions/0.1.0-preview.32";
    const indexResponse = await page.request.get(
      `${origin}${scope}/.well-known/agent-skills/index.json`,
    );
    expect(indexResponse.ok()).toBe(true);
    const descriptor = (await indexResponse.json()) as {
      skills: Array<{ name: string; type: string; url: string; digest: string }>;
    };
    expect(descriptor.skills.map(({ name }) => name)).toEqual([
      "codebyben-checkpoint",
      "codebyben-factory",
      "codebyben-threads",
    ]);
    for (const entry of descriptor.skills) {
      expect(entry.type).toBe("archive");
      expect(entry.url).toBe(`${scope}/artifacts/${entry.name}.zip`);
      const artifact = await page.request.get(`${origin}${entry.url}`);
      expect(artifact.ok()).toBe(true);
      const hash = createHash("sha256")
        .update(await artifact.body())
        .digest("hex");
      expect(entry.digest).toBe(`sha256:${hash}`);
    }
    // Root discovery on the same origin stays on the preview.19 default.
    const defaultIndex = await page.request.get(`${origin}/.well-known/agent-skills/index.json`);
    expect(defaultIndex.ok()).toBe(true);
    const defaults = (await defaultIndex.json()) as { skills: Array<{ url: string }> };
    expect(defaults.skills.length).toBeGreaterThan(0);
    for (const entry of defaults.skills) {
      expect(entry.url.startsWith("/versions/0.1.0-preview.19/")).toBe(true);
    }
  }

  async function checkFactoryInstalls(
    page: Page,
    { javaScript = true }: { javaScript?: boolean } = {},
  ) {
    const [primary, optional, latest] = factoryInstalls(page);
    await expect(primary.option.locator(".install-command")).toBeInViewport();
    await expect(primary.option.getByText("0.1.0-preview.19 is the default.")).toBeVisible();
    const summary = optional.option.locator("summary");
    await expect(summary).toHaveText("Try an opt-in preview");
    await expect(summary).toBeVisible();
    await expect(optional.option.locator(":scope > .install-command")).toBeHidden();
    await expect(latest.option).toBeHidden();
    await documentFits(page);
    await summary.press("Enter");
    await expect(summary).toBeFocused();
    await expect(optional.option.getByText(/frozen locks we tested/)).toBeVisible();
    const repository = "https://github.com/codebyben001/codebyben.dev";
    for (const { option, version, command, revision } of [primary, optional, latest]) {
      const code = option.locator(":scope > .install-command code");
      if (revision === null) {
        await expect(option.getByText("Latest experimental preview (.32)")).toBeVisible();
        await expect(
          option.getByText(/Hosted CLI installation hasn’t been verified/),
        ).toBeVisible();
        await expect(option.getByRole("link", { name: "Versioned skill index" })).toHaveAttribute(
          "href",
          "/versions/0.1.0-preview.32/.well-known/agent-skills/index.json",
        );
        if (javaScript) {
          await expect(code).toBeVisible();
          expect(await code.textContent()).toBe(command);
        } else {
          // Without JS the origin-specific command is disclosed as text so a
          // preview origin never shows a misleading production URL or an empty box.
          await expect(option.locator(":scope > .install-command")).toBeHidden();
          expect(await code.textContent()).toBe("");
          const fallback = option.locator("noscript");
          await expect(option.getByText(/Use this page’s origin/)).toBeVisible();
          const codes = fallback.locator("code");
          expect(await codes.allTextContents()).toEqual([
            "/versions/0.1.0-preview.32",
            "npx skills add",
          ]);
          for (const part of await codes.all()) await expect(part).toBeVisible();
          await expect(option.getByRole("button")).toHaveCount(0);
        }
        await checkCurrentOriginOptinTransport(page);
        continue;
      }
      await expect(code).toBeVisible();
      expect(await code.textContent()).toBe(command);
      const source = option.getByRole("link", { name: `Skill source for preview.${version}` });
      const manifest = option.getByRole("link", {
        name: `Nine-file manifest for preview.${version}`,
      });
      await expect(source).toHaveAttribute(
        "href",
        `${repository}/tree/${revision}/product/factory/skills`,
      );
      await expect(manifest).toHaveAttribute(
        "href",
        `${repository}/blob/${revision}/examples/factory-onboarding/source-preview${version}-manifest.sha256`,
      );
    }
    await documentFits(page);
    await commandsStayIntact(page);
  }

  test("Factory installer commands are selectable and discovery matches reviewed files", async ({
    page,
    request,
  }) => {
    const prefix = "/.well-known/skills/";
    const index = await request.get(prefix + "index.json");
    expect(index.ok()).toBe(true);
    expect(await index.body()).toEqual(readFileSync("catalog/public" + prefix + "index.json"));
    const latestIndexPath = "/versions/0.1.0-preview.32/.well-known/agent-skills/index.json";
    const latestIndex = await request.get(latestIndexPath);
    expect(latestIndex.ok()).toBe(true);
    expect(await latestIndex.body()).toEqual(readFileSync("catalog/public" + latestIndexPath));
    const entries = (await index.json()).skills as { name: string; files: string[] }[];
    expect(entries).toHaveLength(3);
    const paths = entries.flatMap((entry) =>
      entry.files.map((file) => prefix + entry.name + "/" + file),
    );
    expect(paths).toHaveLength(9);
    for (const path of paths) {
      const response = await request.get(path);
      expect(response.ok()).toBe(true);
      expect(await response.body()).toEqual(readFileSync("catalog/public" + path));
      expect((await request.head(path)).ok()).toBe(true);
    }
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
      "/codebyben.zip",
    ]) {
      const response = await request.get(archive);
      expect(response.ok()).toBe(true);
      expect(await response.body()).toEqual(readFileSync("catalog/public" + archive));
    }
    for (const viewport of viewports) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      for (const colorScheme of schemes) {
        await page.emulateMedia({ colorScheme });
        await page.goto("/factory-kit");
        await page.locator("#line-request").getByRole("link", { name: "Install Factory" }).click();
        await checkFactoryInstalls(page);
        await expect(page.locator("a[href$='.zip'], a[download]")).toHaveCount(0);
        await expect(page.getByText(/\b(?:ZIP|checksum|manual install)\b/i)).toHaveCount(0);
        const skills = page.getByRole("region", { name: "Factory skills" });
        for (const name of ["Factory", "Threads", "Checkpoint"]) {
          await expect(skills.getByRole("heading", { name, exact: true })).toBeVisible();
        }
        const install = page.locator("#install");
        await expect(install.getByRole("link", { name: "Skill discovery index" })).toHaveAttribute(
          "href",
          "/.well-known/skills/index.json",
        );
        await expect(
          install.getByText("Installation alone does not guarantee activation.", { exact: false }),
        ).toBeVisible();
        const defaults = install.getByText("Use Factory by default", { exact: true });
        await defaults.focus();
        await page.keyboard.press("Enter");
        await expect(page.locator("#factory-default")).toBeVisible();
        await expect(page.locator("#factory-default")).toHaveText(
          "For software changes or vague improvement goals, load and follow codebyben-factory first unless the task is a trivial mechanical edit or I ask otherwise.",
        );
        await documentFits(page);
        await commandsStayIntact(page);
        await install.getByRole("link", { name: "Try it.", exact: true }).click();
        await expect(page).toHaveURL(/#example$/);
        await expect(page.locator("#example blockquote")).toHaveText(
          "Make team onboarding self-serve.",
        );
        await expect(
          page.locator("#example").getByRole("link", { name: "Team Desk starter" }),
        ).toHaveAttribute(
          "href",
          "https://github.com/codebyben001/codebyben.dev/tree/main/examples/factory-onboarding/round2/synthetic-starter",
        );
        await expect(
          page.locator("#example").getByRole("link", { name: "source index", exact: true }),
        ).toHaveAttribute(
          "href",
          "https://github.com/codebyben001/codebyben.dev/blob/main/examples/factory-onboarding/round2/evaluation-research-index.md",
        );
        await expect(
          page.locator("#example").getByText("research/INDEX.md", { exact: true }),
        ).toBeVisible();
        await expect(page.locator("#evidence .label")).toHaveText(
          "Earlier guided trials · 25 Dec 2026",
        );
        await page.getByRole("link", { name: "Results", exact: true }).click();
        await expect(page).toHaveURL(/#evidence$/);
        await expect(page.locator("#evidence h2")).toHaveText("One onboarding goal.");
        await expect(page.locator("#evidence")).toContainText("its intended recipient could join");
        const onboarding = page.getByText("What the onboarding trial showed", { exact: true });
        await onboarding.focus();
        await page.keyboard.press("Enter");
        await expect(page.getByText(/15\/15 authored tests/)).toBeVisible();
        await expect(page.getByText(/wrong-account privacy probe also passed/)).toBeVisible();
        await documentFits(page);
        await onboarding.focus();
        await page.keyboard.press("Enter");
        await expect(page.getByText(/15\/15 authored tests/)).not.toBeVisible();
        const interrupted = page.getByText("Why the first attempt was interrupted", {
          exact: true,
        });
        await interrupted.focus();
        await page.keyboard.press("Enter");
        await expect(
          page.getByText(/invitation preview revealed target email and workspace metadata/),
        ).toBeVisible();
        await documentFits(page);
        await interrupted.focus();
        await page.keyboard.press("Enter");
        const comparison = page.getByText("Earlier checkout pair · preview.12", { exact: true });
        await comparison.focus();
        await page.keyboard.press("Enter");
        await expect(
          page.getByText(/Factory took 211.4 seconds and used more tokens/),
        ).toBeVisible();
        await documentFits(page);
        await comparison.focus();
        await page.keyboard.press("Enter");
        await expect(
          page.getByText(/Factory took 211.4 seconds and used more tokens/),
        ).not.toBeVisible();
        await page.getByRole("link", { name: "Install", exact: true }).click();
        const help = install.getByText("Select Factory for this request", { exact: true });
        await help.focus();
        await page.keyboard.press("Enter");
        await expect(
          install
            .locator("details")
            .filter({ hasText: "Select Factory for this request" })
            .getByText(/project skills/),
        ).toBeVisible();
        await page.locator(".ending").getByRole("link", { name: "Install Factory" }).click();
        await expect(page).toHaveURL(/#install$/);
        await documentFits(page);
      }
    }
  });

  test("Factory copies exact commands or selects them when clipboard access fails", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 720 });
    await page.goto("/factory-kit#install");
    const installs = factoryInstalls(page);
    await installs[1].option.locator("summary").press("Enter");
    for (const mode of ["success", "denied", "unavailable"] as const) {
      const writes = await page.evaluateHandle((mode) => {
        const calls: string[] = [];
        const clipboard = {
          async writeText(text: string) {
            calls.push(text);
            if (mode === "denied") throw new DOMException("Denied", "NotAllowedError");
          },
        };
        Object.defineProperty(navigator, "clipboard", {
          configurable: true,
          value: mode === "unavailable" ? undefined : clipboard,
        });
        return calls;
      }, mode);
      for (const { option, version, command } of installs) {
        const button = option.getByRole("button", {
          name: `Copy preview.${version} install command`,
        });
        await button.focus();
        await expect(button).toBeFocused();
        await page.keyboard.press("Enter");
        const status = option.locator(":scope > [role=status]");
        if (mode === "success") {
          await expect(status).toHaveText("Copied.");
        } else {
          await expect(status).toHaveText("Command selected. Copy it manually.");
          expect(await page.evaluate(() => window.getSelection()?.toString())).toBe(command);
          await expect(page.locator("#install")).not.toContainText("Copied.");
        }
        await documentFits(page);
      }
      expect(await writes.jsonValue()).toEqual(
        mode === "unavailable" ? [] : installs.map(({ command }) => command),
      );
    }
  });

  test("Factory first-run help opens setup details and copies the checkpoint steps", async ({
    page,
    context,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    for (const [width, colorScheme] of [
      [390, "dark"],
      [1280, "light"],
    ] as const) {
      await page.setViewportSize({ width, height: 844 });
      await page.emulateMedia({ colorScheme });
      await page.goto("/factory-kit");
      const example = page.locator("#example");
      const setup = page.getByRole("region", { name: "Save a checkpoint." });
      for (const [name, id] of [
        ["the Factory instruction", "factory-default"],
        ["select the installed Factory skill", "factory-select"],
      ]) {
        const target = page.locator(`#${id}`);
        await expect(target).toBeHidden();
        await example.getByRole("link", { name }).press("Enter");
        await expect(target).toBeInViewport();
        await target.evaluate((node) => node.closest("details")!.removeAttribute("open"));
        await example.getByRole("link", { name }).click();
        await expect(target).toBeVisible();
      }
      await page.getByRole("link", { name: "Set up checkpoints" }).click();
      await expect(page).toHaveURL(/#checkpoints$/);
      await expect(setup.getByRole("heading", { level: 2 })).toBeInViewport();
      await expect(setup.getByRole("list").getByRole("heading", { level: 3 })).toHaveText([
        "Keep checkpoints out of Git",
        "Ask for a save",
        "Check the saved file",
      ]);
      for (const [name, text] of [
        ["Copy goal", "Make team onboarding self-serve."],
        ["Copy .gitignore line", ".codebyben/"],
        [
          "Copy checkpoint save request",
          "Use codebyben-checkpoint to save a local checkpoint for this group under .codebyben/. I approve that location.",
        ],
      ]) {
        const button = page.getByRole("button", { name, exact: true });
        expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
        await button.press("Enter");
        await expect(page.getByRole("status").filter({ hasText: "Copied." })).toHaveCount(1);
        await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(text);
      }
      await documentFits(page);
      const { violations } = await new AxeBuilder({ page })
        .include(".skills")
        .include("#example")
        .include("#checkpoints")
        .analyze();
      expect(violations, JSON.stringify(violations)).toEqual([]);
      await page.evaluate(() =>
        Object.defineProperty(navigator, "clipboard", { configurable: true, value: undefined }),
      );
      await setup.getByRole("button", { name: "Copy .gitignore line" }).click();
      await expect(setup.getByText("Line selected. Copy it manually.")).toBeVisible();
      expect(await page.evaluate(() => window.getSelection()?.toString())).toBe(".codebyben/");
      await setup.getByRole("link", { name: "later observations" }).click();
      await expect(page.getByText(/Checkpoint integrity remains on HOLD, and/)).toBeVisible();
      await setup.getByRole("link", { name: "opt-in preview" }).click();
      await expect(
        page.getByRole("button", { name: "Copy preview.24 install command" }),
      ).toBeInViewport();
    }
  });

  test("Factory checkpoint setup stays readable without JavaScript", async ({
    browser,
    baseURL,
  }) => {
    const context = await browser.newContext({
      baseURL,
      javaScriptEnabled: false,
      viewport: { width: 320, height: 720 },
    });
    try {
      const page = await context.newPage();
      await page.goto("/factory-kit");
      await page.getByRole("link", { name: "Set up checkpoints" }).click();
      const setup = page.locator("#checkpoints");
      await expect(setup.locator("pre").first()).toBeInViewport();
      await expect(setup.locator("pre")).toHaveCount(2);
      await expect(page.locator("[data-copy] button:visible")).toHaveCount(0);
      await commandsStayIntact(page);
      await documentFits(page);
      await page.locator("#example").getByRole("link", { name: "the Factory instruction" }).click();
      await expect(page.locator("#factory-default")).toBeVisible();
      await page.getByText("Try an opt-in preview", { exact: true }).click();
      const latest = page.locator("#factory-latest-optin");
      await expect(latest.getByText(/Use this page’s origin/)).toBeVisible();
      await expect(latest.locator(".install-command")).toBeHidden();
      await expect(latest.getByRole("button")).toHaveCount(0);
      await expect(latest.getByRole("link", { name: "Versioned skill index" })).toBeVisible();
      await documentFits(page);
    } finally {
      await context.close();
    }
  });

  test("Factory explains the invitation choice by keyboard without relying on the artwork", async ({
    page,
  }) => {
    for (const viewport of viewports) {
      await page.setViewportSize(viewport);
      await page.emulateMedia({
        reducedMotion: viewport.width === 390 ? "reduce" : "no-preference",
        colorScheme: viewport.width === 320 ? "dark" : "light",
      });
      await page.goto("/factory-kit");
      await page.evaluate(() => document.fonts.ready);
      const follow = page.getByRole("link", { name: "Follow an example" });
      await follow.focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/#line-plan$/);
      const plan = page.locator("#line-plan");
      await expect(plan).toContainText(/Team Desk.*single-use.*24 hours/);
      const summary = plan.getByText("Why not a shared link?", { exact: true });
      await page.keyboard.press("Tab");
      await expect(summary).toBeFocused();
      await expect(summary).toBeInViewport();
      await expect
        .poll(() =>
          summary.evaluate((element) => {
            const box = element.getBoundingClientRect();
            const topmost = document.elementFromPoint(
              box.left + box.width / 2,
              box.top + box.height / 2,
            );
            return topmost === element || element.contains(topmost);
          }),
        )
        .toBe(true);
      await page.keyboard.press("Enter");
      await expect(plan.getByText(/wrong person/)).toBeVisible();
      await expect(plan.locator("dt")).toHaveText(["GitHub", "Slack", "GitLab"]);
      const accessibility = await new AxeBuilder({ page })
        .include("#line-plan")
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      expect(accessibility.violations).toEqual([]);
      await documentFits(page);
      if (viewport.width === 320) {
        const story = page.locator("#factory-line");
        const work = page.locator("#line-work");
        await work.evaluate((chapter) => chapter.scrollIntoView());
        await expect(story).toHaveAttribute("data-active-stage", "work");
        // Back up until the next chapter is just below the fold. The open
        // notes should still have their full illustration, without a wipe.
        await work.evaluate((chapter) =>
          scrollBy(0, chapter.getBoundingClientRect().top - innerHeight - 8),
        );
        await expect(story).toHaveAttribute("data-active-stage", "plan");
        await expect(story.locator("[data-story-next-field]")).toHaveAttribute("height", "0");
      }
      await summary.focus();
      await page.keyboard.press("Space");
      await expect(plan.locator("dl")).toBeHidden();
      await expect(summary).toBeFocused();
    }
  });

  test("Factory tells an editorial story through native scroll and reversible artwork", async ({
    page,
  }) => {
    const stages = ["request", "plan", "work", "review", "checkpoint", "evidence", "decision"];
    const line = page.locator("#factory-line");
    const art = page.locator("[data-factory-art]");
    const readState = () =>
      line.evaluate((element) => {
        const root = element as HTMLElement;
        const field = root.querySelector("[data-story-field]")!;
        const nextField = root.querySelector("[data-story-next-field]")!;
        const parts = Array.from(root.querySelectorAll<SVGGElement>("[data-story-part]"));
        return {
          stage: root.dataset.activeStage,
          progress: Number(root.dataset.progress),
          field: field.getAttribute("fill"),
          seam: nextField.getAttribute("height"),
          receipt: root.querySelector('[data-story-receipt="second"]')!.getAttribute("transform"),
          parts: parts.map((part) => ({
            name: part.dataset.storyPart,
            opacity: part.getAttribute("opacity"),
            pose: part.querySelector("[data-story-motion]")!.getAttribute("transform"),
            clip: part.getAttribute("clip-path"),
          })),
        };
      });
    const settle = () =>
      page.evaluate(
        () =>
          new Promise<void>((done) => {
            requestAnimationFrame(() => requestAnimationFrame(() => done()));
          }),
      );
    const go = async (stage: string) => {
      await page
        .locator(`#line-${stage}`)
        .evaluate((chapter) => chapter.scrollIntoView({ block: "start" }));
      await settle();
      await expect(line).toHaveAttribute("data-active-stage", stage);
    };
    for (const viewport of [
      { width: 1440, height: 900 },
      { width: 390, height: 844 },
      { width: 320, height: 640 },
    ]) {
      await page.setViewportSize(viewport);
      await page.emulateMedia({ colorScheme: viewport.width === 320 ? "dark" : "light" });
      await page.goto("/factory-kit#line-request");
      await page.evaluate(() => document.fonts.ready);
      await settle();
      // The scripted scroll sweep represents an engaged reader, not a
      // native restoration during the bounded untouched-bookmark repair.
      await page.keyboard.press("Shift");
      await expect(line).toHaveAttribute("data-motion", "full");
      const accessibility = await new AxeBuilder({ page })
        .include("#factory-line")
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      expect(accessibility.violations).toEqual([]);
      await expect(line.locator("nav")).toHaveCount(0);
      await expect(art).toHaveAttribute("viewBox", "0 0 680 560");
      const snapshots: Awaited<ReturnType<typeof readState>>[] = [];
      for (const stage of stages) {
        await go(stage);
        snapshots.push(await readState());
        await documentFits(page);
      }
      const visible = snapshots.map((snapshot) =>
        snapshot.parts.filter((part) => part.opacity === "1").map((part) => part.name),
      );
      expect(visible).toEqual([
        ["prompt"],
        ["plan"],
        ["editor"],
        ["editor", "review"],
        ["report"],
        ["receipts"],
        ["finished"],
      ]);
      expect(new Set(snapshots.map((snapshot) => snapshot.field)).size).toBe(7);
      expect(snapshots[0].progress).toBe(0);
      expect(snapshots.at(-1)?.progress).toBe(1);
      expect(
        snapshots.every((snapshot, i) => i === 0 || snapshot.progress > snapshots[i - 1].progress),
      ).toBe(true);
      for (const [index, stage] of [...stages].reverse().entries()) {
        await go(stage);
        expect(await readState()).toEqual(snapshots[stages.length - 1 - index]);
      }
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await expect(line).toHaveAttribute("data-progress", "1");
      expect(
        await page.evaluate(
          () => scrollY + innerHeight >= document.documentElement.scrollHeight - 2,
        ),
      ).toBe(true);
      await page.goto("/factory-kit#line-review");
      await page.evaluate(() => document.fonts.ready);
      await settle();
      await expect(line).toHaveAttribute("data-active-stage", "review");
      expect(await readState()).toEqual(snapshots[3]);
      const positions = await line.evaluate((element) => {
        const offset = parseFloat(getComputedStyle(element).getPropertyValue("--line-anchor"));
        const pages = Array.from(element.querySelectorAll("[data-factory-stage]"));
        return pages.slice(0, -1).map((current, i) => {
          const start = current.getBoundingClientRect().top + scrollY - offset;
          const end = pages[i + 1].getBoundingClientRect().top + scrollY - offset;
          return Math.round((start + end) / 2);
        });
      });
      const poseAt = async (position: number) => {
        await page.evaluate((top) => window.scrollTo({ top, behavior: "instant" }), position);
        await settle();
        return readState();
      };
      const intermediate = [];
      for (const [i, position] of positions.entries()) {
        const snapshot = await poseAt(position);
        intermediate.push(snapshot);
        expect(snapshot.progress).toBeGreaterThan(snapshots[i].progress);
        expect(snapshot.progress).toBeLessThan(snapshots[i + 1].progress);
        expect(Number(snapshot.seam)).toBeGreaterThan(0);
        expect(Number(snapshot.seam)).toBeLessThan(560);
        expect(snapshot.parts.some((part) => part.opacity === "1")).toBe(true);
        expect(snapshot.parts).not.toEqual(snapshots[i].parts);
        expect(snapshot.parts).not.toEqual(snapshots[i + 1].parts);
      }
      for (const [i, position] of [...positions].reverse().entries()) {
        expect(await poseAt(position)).toEqual(intermediate[positions.length - 1 - i]);
      }
    }
    await page.setViewportSize({ width: 844, height: 390 });
    await settle();
    await go("decision");
    await expect(line).toHaveAttribute("data-progress", "1");
    await page.setViewportSize({ width: 390, height: 844 });
    await settle();
    await go("work");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(line).toHaveAttribute("data-motion", "reduced");
    await expect(line).toHaveAttribute("data-progress", "0");
    for (const stage of stages) await expect(page.locator(`#line-${stage}`)).toBeVisible();
    await page.locator('a[href="#line-plan"]').focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/#line-plan$/);
    await expect(page.locator("#line-plan")).toBeInViewport();
    await page.goto("/factory-kit#line-decision");
    await page.reload();
    await expect(line).toHaveAttribute("data-motion", "reduced");
    await expect(page.locator("#line-decision")).toBeInViewport();
  });

  test("Factory restores an untouched bookmark after late native scroll restoration", async ({
    browser,
    baseURL,
  }) => {
    for (const reducedMotion of ["no-preference", "reduce"] as const) {
      const page = await browser.newPage({
        baseURL,
        viewport: { width: 390, height: 844 },
        reducedMotion,
      });
      try {
        await page.addInitScript(() => {
          // Reproduce WebKit restoring a reloaded fragment to the top after load.
          window.addEventListener("load", () => {
            window.setTimeout(() => {
              window.scrollTo({ top: 0, behavior: "instant" });
              document.documentElement.dataset.lateRestore = "done";
            }, 180);
          });
        });
        await page.goto("/factory-kit#line-review");
        await expect(page.locator("html")).toHaveAttribute("data-late-restore", "done");
        await expect(page.locator("#line-review")).toBeInViewport();
        await expect
          .poll(() =>
            page.locator("#line-review").evaluate((chapter) => {
              const margin = parseFloat(getComputedStyle(chapter).scrollMarginBlockStart);
              return Math.abs(chapter.getBoundingClientRect().top - margin);
            }),
          )
          .toBeLessThan(2);
        if (reducedMotion === "no-preference") {
          await expect(page.locator("#factory-line")).toHaveAttribute(
            "data-active-stage",
            "review",
          );
        } else {
          await expect(page.locator("#factory-line")).toHaveAttribute("data-motion", "reduced");
          await expect(page.locator("#factory-line")).toHaveAttribute("data-progress", "0");
        }
      } finally {
        await page.close();
      }
    }
  });

  test("Factory startup bookmark alignment yields to reader input", async ({
    browser,
    baseURL,
  }) => {
    for (const input of ["keyboard", "touch", "wheel"] as const) {
      const page = await browser.newPage({
        baseURL,
        viewport: { width: 390, height: 844 },
        hasTouch: input === "touch",
        reducedMotion: "no-preference",
      });
      try {
        await page.goto("/factory-kit#line-review");
        await expect(page.locator("#factory-line")).toHaveAttribute("data-active-stage", "review");
        if (input === "keyboard") await page.keyboard.press("Home");
        else if (input === "touch") await page.touchscreen.tap(10, 10);
        else await page.mouse.wheel(0, -1800);
        // A reader may change position while the first load is still settling.
        await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
        await page.waitForTimeout(700);
        await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
        await expect(page.locator("#factory-line")).toHaveAttribute("data-active-stage", "request");
        await expect(page).toHaveURL(/#line-review$/);
      } finally {
        await page.close();
      }
    }
  });

  test("Factory no-script route keeps the entire story, direct links and installation accessible", async ({
    browser,
    baseURL,
  }) => {
    const context = await browser.newContext({
      baseURL,
      javaScriptEnabled: false,
      viewport: { width: 390, height: 844 },
    });
    try {
      const page = await context.newPage();
      await page.goto("/factory-kit#line-review");
      await expect(page.locator("#factory-line")).toHaveAttribute("data-motion", "static");
      await expect(page.locator("#line-review")).toBeInViewport();
      await expect(page.locator("[data-factory-stage]")).toHaveCount(7);
      await page.goto("/factory-kit#line-plan");
      const research = page.locator("#line-plan summary");
      await research.focus();
      await page.keyboard.press("Enter");
      await expect(page.locator("#line-plan dl")).toBeVisible();
      await page.keyboard.press("Enter");
      await expect(page.locator("#line-plan dl")).toBeHidden();
      await page.goto("/factory-kit#line-decision");
      await expect(page).toHaveURL(/#line-decision$/);
      await expect(page.locator("#line-decision")).toBeInViewport();
      await page.locator("#line-decision").getByRole("link", { name: "Install Factory" }).click();
      await checkFactoryInstalls(page, { javaScript: false });
      await expect(page.locator("#install button:visible")).toHaveCount(0);
    } finally {
      await context.close();
    }
  });

  test("Jobs, Docs and Install keep touch targets and copyable command pairs on phones", async ({
    page,
  }) => {
    for (const width of [320, 390, 412]) {
      await page.setViewportSize({ width, height: 844 });
      await page.emulateMedia({ colorScheme: width === 390 ? "dark" : "light" });
      await page.goto("/skills");
      await page.evaluate(() => document.fonts.ready);
      for (const link of await page.locator("nav a, .hero-block .actions a").all()) {
        expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }
      const actions = page.locator(".hero-block .actions");
      await expect(actions.locator("a")).toHaveCount(2);
      await expect(actions).not.toContainText("·");
      await page.getByRole("navigation").getByText("Docs").click();
      const field = page.getByRole("searchbox", { name: "Search the directory" });
      const search = (await field.boundingBox())!;
      const label = (await page.locator('label[for="directory-search"]').boundingBox())!;
      expect(search.height).toBeGreaterThanOrEqual(44);
      expect(search.width).toBeGreaterThan(width * 0.85);
      expect(search.y).toBeGreaterThan(label.y + label.height);
      await field.fill("EvalBench");
      await expect(page.locator("#tool-evalbench")).toBeVisible();
      await expect(page.locator("#tool-foundry")).toBeHidden();
      await field.clear();
      await expect(page.locator("#tool-foundry")).toBeVisible();
      await page.getByRole("navigation").getByText("Install").click();
      await page.evaluate(() => document.fonts.ready);
      await commandsStayIntact(page);
      for (const [cli, verb] of [
        ["claude", "install"],
        ["codex", "add"],
      ]) {
        const block = page.locator(`#${cli} pre`);
        const lines = [
          `${cli} plugin marketplace add codebyben001/codebyben.dev`,
          `${cli} plugin ${verb} codebyben-skills@codebyben`,
        ];
        expect(await block.textContent()).toBe(lines.join("\n"));
        await expect(block.locator("code")).toHaveText(lines);
        const measurements = await block.locator("code").evaluateAll((commands) =>
          commands.map((cmd) => {
            const text = cmd.firstChild!;
            const token = document.createRange();
            token.setStart(text, text.textContent!.lastIndexOf(" ") + 1);
            token.setEnd(text, text.textContent!.length);
            return {
              lines: token.getClientRects().length,
              row: cmd.getBoundingClientRect().height,
            };
          }),
        );
        for (const value of measurements) {
          expect(value.lines).toBe(1);
          expect(value.row).toBeGreaterThanOrEqual(44);
        }
      }
      await documentFits(page);
    }
  });

  test("Directory search filters hosts and reports empty results on desktop and phones", async ({
    page,
  }) => {
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto("/docs");
      const field = page.getByRole("searchbox", { name: "Search the directory" });
      const status = page.getByRole("status");
      await expect(field).toBeVisible();
      await field.fill("  EVALBENCH  ");
      await expect(page.locator("#tool-evalbench")).toBeVisible();
      await expect(page.getByRole("link", { name: "EvalBench demo" })).toBeVisible();
      await expect(page.getByRole("link", { name: "CtxPack demo", exact: true })).toBeHidden();
      await expect(page.locator("#tool-foundry")).toBeHidden();
      await expect(status).toHaveText(/\d+ matching entries?\./);
      await field.fill("CtxPack pack endpoint");
      await expect(page.getByRole("link", { name: "CtxPack pack endpoint" })).toBeVisible();
      await expect(page.getByRole("link", { name: "Redline demo", exact: true })).toBeHidden();
      await expect(status).toHaveText("1 matching entry.");
      await field.fill("no-directory-matches-please");
      await expect(status).toHaveText("No matching entries. Try a tool or job name.");
      const fieldBox = (await field.boundingBox())!;
      expect((await status.boundingBox())!.y - fieldBox.y - fieldBox.height).toBeGreaterThanOrEqual(
        8,
      );
      await expect(page.locator("[data-directory-group]:visible")).toHaveCount(0);
      await expect(page.locator("[data-directory-item]:visible")).toHaveCount(0);
      await expect(field).toBeFocused();
      await field.clear();
      await expect(status).toBeEmpty();
      await expect(page.locator("#tool-foundry")).toBeVisible();
      await expect(page.getByRole("link", { name: "CtxPack demo", exact: true })).toBeVisible();
      await documentFits(page);
    }
  });

  test("Directory stays browsable until search enhancement loads and without JavaScript", async ({
    browser,
    page,
  }) => {
    let releaseScript: () => void = () => {};
    const scriptGate = new Promise<void>((resolve) => {
      releaseScript = resolve;
    });
    await page.route("**/docs-search.js", async (route) => {
      await scriptGate;
      await route.continue();
    });
    try {
      await page.goto("/docs", { waitUntil: "commit" });
      await expect(page.locator("#directory-search-controls")).toBeAttached();
      await expect(page.locator("#directory-search-controls")).toBeHidden();
      await expect(page.locator("#tool-foundry")).toBeVisible();
    } finally {
      releaseScript();
    }
    await expect(page.getByRole("searchbox", { name: "Search the directory" })).toBeVisible();
    const context = await browser.newContext({ javaScriptEnabled: false });
    try {
      const basic = await context.newPage();
      await basic.goto("/docs");
      await expect(basic.locator("#directory-search-controls")).toBeHidden();
      await expect(basic.locator("#tool-foundry")).toBeVisible();
      await expect(basic.getByRole("link", { name: "CtxPack demo", exact: true })).toBeVisible();
    } finally {
      await context.close();
    }
  });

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
      await expect(page.locator("#gate-note")).toHaveText(
        "A person reviews the evidence and decides whether to release the change.",
      );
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

  test("review and Factory paths stay distinct across desktop, mobile and no JavaScript", async ({
    browser,
    request,
  }) => {
    for (const { width, height, javaScriptEnabled } of [
      { width: 1280, height: 800, javaScriptEnabled: true },
      { width: 390, height: 844, javaScriptEnabled: true },
      { width: 320, height: 720, javaScriptEnabled: false },
      { width: 390, height: 844, javaScriptEnabled: false },
    ]) {
      const context = await browser.newContext({
        viewport: { width, height },
        javaScriptEnabled,
      });
      try {
        const page = await context.newPage();
        await page.goto("/");
        await expect(page.locator("#chapter-launch a.install")).toHaveAccessibleName(
          "Install review skill",
        );
        await expect(
          page.locator("#chapter-launch").getByRole("link", { name: "implement with Factory" }),
        ).toHaveAttribute("href", "https://factory.codebyben.dev/");
        await expect(page.locator(".factory .chapter")).toHaveCount(7);
        await documentFits(page);
        await page.locator("#chapter-launch a.install").click();
        await expect(page).toHaveURL(/\/plugin$/);
        await expect(
          page.getByRole("heading", { name: "Install the CodeByBen review skill." }),
        ).toBeVisible();
        await expect(page.locator("#claude code")).toHaveText([
          "claude plugin marketplace add codebyben001/codebyben.dev",
          "claude plugin install codebyben-skills@codebyben",
        ]);
        await expect(page.locator("#codex code")).toHaveText([
          "codex plugin marketplace add codebyben001/codebyben.dev",
          "codex plugin add codebyben-skills@codebyben",
        ]);
        await expect(
          page.locator("#other").getByRole("link", { name: "Download portable 2.0.0" }),
        ).toHaveAttribute("href", "/codebyben.zip");
        await expect(page.locator("#other > pre > code")).toHaveText([
          "npx skills add https://codebyben.dev/review/versions/2.0.0 --skill codebyben",
          "npx skills add https://codebyben.dev/review/versions/2.1.0-preview.3 --skill codebyben",
        ]);
        await expect(page.locator("#other")).toContainText(
          "Use the full Review URL. The bare domain installs Factory instead.",
        );
        await expect(page.locator("#other")).toContainText(
          "Each Inspect event must cite evidence. Verify passes require linked evidence; Compare labels must match paired verdicts, and regressions must block. Older records may need correction.",
        );
        const earlier = page.locator("#other details");
        await expect(earlier.locator("pre")).toBeHidden();
        const disclosure = earlier.locator("summary");
        await expect(disclosure).toHaveText("Earlier pinned installs");
        await disclosure.focus();
        await page.keyboard.press("Enter");
        await expect(earlier.locator("pre")).toBeVisible();
        await expect(earlier.locator("code")).toHaveText([
          "npx skills add https://codebyben.dev/review/versions/2.0.1 --skill codebyben",
          "npx skills add https://codebyben.dev/review/versions/2.1.0-preview.1 --skill codebyben",
          "npx skills add https://codebyben.dev/review/versions/2.1.0-preview.2 --skill codebyben",
        ]);
        await page.keyboard.press("Enter");
        await expect(earlier.locator("pre")).toBeHidden();
        await expect(page.locator("main")).toContainText(
          "Marketplace and portable installs remain on 2.0.0.",
        );
        await expect(page.getByRole("link", { name: "open Factory" })).toHaveAttribute(
          "href",
          "https://factory.codebyben.dev/",
        );
        await documentFits(page);
        await page.goto("/docs");
        await expect(
          page.getByRole("link", { name: "install the CodeByBen review skill" }),
        ).toHaveAttribute("href", "/plugin");
        await expect(page.getByRole("link", { name: "open Factory" })).toHaveAttribute(
          "href",
          "https://factory.codebyben.dev/",
        );
        await expect(page.locator("#hosts")).toBeVisible();
        await expect(page.getByText("Maintainer notes")).toHaveCount(0);
        await expect(page.locator('a[href="/setup-checkouts.sh"]')).toHaveCount(0);
        await documentFits(page);
      } finally {
        await context.close();
      }
    }
    const llms = await (await request.get("/llms.txt")).text();
    expect(llms).toContain("The review skill index at /skills/plugin.json lists one skill");
    expect(llms).toContain(
      "The bare-domain skills install selects the default 0.1.0-preview.19 through skills discovery (V2 preferred, V1 fallback).",
    );
    expect(llms.match(/npx [^`\n]*/g)).toEqual(["npx skills add codebyben.dev"]);
    expect(llms).not.toContain("Maintainer notes");
    expect(llms).toContain("default 0.1.0-preview.19");
    expect(llms).not.toContain("Factory is a separate download");
  });

  test("Factory entry points separate the current kit from legacy aliases", async ({ page }) => {
    for (const [width, colorScheme] of [
      [320, "light"],
      [1280, "dark"],
    ] as const) {
      await page.setViewportSize({ width, height: 800 });
      await page.emulateMedia({ colorScheme });
      const accessible = async (...selectors: string[]) => {
        const builder = selectors.reduce((axe, s) => axe.include(s), new AxeBuilder({ page }));
        const { violations } = await builder.analyze();
        expect(violations, JSON.stringify(violations)).toEqual([]);
      };
      await page.goto("/docs");
      await page.getByLabel("Search the directory").fill("factory");
      for (const scope of ["#job-verify", "#aliases"]) {
        const link = page
          .locator(scope)
          .getByRole("link", { name: "Factory for implementing changes" });
        await expect(link).toBeVisible();
        await expect(link).toHaveAttribute("href", "https://factory.codebyben.dev/");
      }
      const repo = page.locator("#repo-factory");
      await expect(repo.getByRole("link", { name: "Factory install guide" })).toHaveAttribute(
        "href",
        "https://factory.codebyben.dev/#install",
      );
      await expect(repo.getByRole("link", { name: /legacy compatibility guide/ })).toHaveCount(2);
      await documentFits(page);
      await accessible("#job-verify", "#aliases", "#repo-factory");
      await page.goto("/factory-kit");
      const later = page.getByText("Installed previews · preview.20 and .21", { exact: true });
      await later.focus();
      await page.keyboard.press("Enter");
      await expect(page.getByText(/same-harness cooperation/)).toBeVisible();
      await expect(page.getByText(/fresh-session resume did not run/)).toBeVisible();
      await documentFits(page);
      await accessible("#evidence");
    }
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
        expect(html).toContain('<p class="kicker">Example</p>');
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
    await expect(page.getByText("Example", { exact: true })).toBeVisible();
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
    await expect(page.getByRole("heading", { name: "Skills CLI" })).toBeVisible();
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
    expect(html).toContain("CodeByBen adds one skill with six jobs. Choose one install method.");
    expect(html).toContain(
      "npx skills add https://codebyben.dev/review/versions/2.1.0-preview.3 --skill codebyben",
    );
    expect(html).toContain("Marketplace and portable installs remain on 2.0.0.");
    const path = await (await request.get("/path")).text();
    expect(path).toContain("Decision: block");
    expect(path).toContain("The checkpoint is stale.");
    const home = await (await request.get("/")).text();
    expect(home).toContain("Interactive walkthrough");
    expect(home).toContain("Example · Migration handoff");
    expect(home).toContain(
      "A person reviews the evidence and decides whether to release the change.",
    );
  });
});

const factoryChapters = [
  { id: "chapter-launch", heading: "Review the change in front of you.", stage: "launch" },
  { id: "chapter-plan", heading: "One entry, then a scoped plan.", stage: "plan" },
  { id: "chapter-review", heading: "Gather the evidence, then review it.", stage: "review" },
  { id: "chapter-verify", heading: "Fail, retry, then pass.", stage: "verify" },
  { id: "chapter-compare", heading: "Compare the results. Inspect the trace.", stage: "compare" },
  { id: "chapter-gate", heading: "When can work resume?", stage: "gate" },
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

const samsung = {
  viewport: { width: 412, height: 915 },
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 2.625,
  userAgent:
    "Mozilla/5.0 (Linux; Android 16; SM-S948B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/29.0 Chrome/136.0.0.0 Mobile Safari/537.36",
} as const;

async function pose(page: Page) {
  return page.locator("#factory-marble").evaluate((node) => {
    const rect = node.getBoundingClientRect();
    const svg = document.getElementById("factory-track")!.getBoundingClientRect();
    const x = rect.x + rect.width / 2;
    const y = rect.y + rect.height / 2;
    const position = Number(node.dataset.position);
    const paths = [...document.querySelectorAll<SVGPathElement>(".guide path")];
    const index = paths.findIndex((path) => Number(path.dataset.end) >= position);
    const path = paths[index];
    const start = index ? Number(paths[index - 1].dataset.end) : 0;
    const fraction = (position - start) / (Number(path.dataset.end) - start);
    const point = path
      .getPointAtLength(fraction * path.getTotalLength())
      .matrixTransform(path.getScreenCTM()!);
    return {
      x,
      y,
      position,
      scroll: scrollY,
      width: svg.width,
      stage: node.dataset.stage,
      distance: Number(node.dataset.pathLength),
      deviation: Math.hypot(x - point.x, y - point.y),
      inView:
        rect.top >= 0 && rect.bottom <= innerHeight && rect.left >= 0 && rect.right <= innerWidth,
      inTrack:
        rect.top >= svg.top &&
        rect.bottom <= svg.bottom &&
        rect.left >= svg.left &&
        rect.right <= svg.right,
      unobscured: document.elementFromPoint(x, y)?.closest("svg")?.id === "factory-track",
    };
  });
}

async function clearMarble(page: Page) {
  const sample = await pose(page);
  expect(sample).toMatchObject({ inView: true, inTrack: true, unobscured: true });
  expect(sample.deviation).toBeLessThan(1.5);
  return sample;
}

// Sample the real viewport and painted pose throughout the native tail window.
async function previewFrames(page: Page, panelId: string) {
  return page.evaluate(async (id) => {
    const panel = document.getElementById(id)!;
    const marble = document.getElementById("factory-marble")!;
    const root = document.documentElement;
    const deadline = performance.now() + 650;
    const samples = [];
    do {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      const margin = parseFloat(getComputedStyle(panel).scrollMarginTop) || 0;
      const bottom = root.scrollHeight - root.clientHeight;
      const anchor = Math.min(
        bottom,
        Math.max(0, panel.getBoundingClientRect().top + scrollY - margin),
      );
      samples.push({
        position: Number(marble.dataset.position),
        error: Math.abs(anchor - scrollY),
        room: bottom - scrollY,
        credits: document.querySelectorAll('[data-overview][data-reached="true"]').length,
      });
    } while (performance.now() < deadline || samples.length < 3);
    return samples;
  }, panelId);
}

// Move the document, never the controller. Read the actual chapter geometry
// after fonts and the sticky stage have settled, including the mobile inset.
async function chapterPosition(page: Page, index: number, fraction: number) {
  return page.evaluate(
    async ({ index, fraction }) => {
      await document.fonts.ready;
      const stacked = matchMedia("(width <= 900px)").matches;
      const inset = stacked ? document.querySelector<HTMLElement>(".console")!.offsetHeight : 0;
      const line =
        inset + ((visualViewport?.height || innerHeight) - inset) * (stacked ? 0.58 : 0.46);
      const chapters = [...document.querySelectorAll<HTMLElement>(".chapters .chapter")];
      const stops = chapters.map((node, i) => {
        const start = node.getBoundingClientRect().top + scrollY - line;
        if (!i) return start;
        const heading = [...chapters[i - 1].querySelectorAll(".job-preview h3")].at(-1)!;
        return Math.max(start, heading.getBoundingClientRect().bottom + scrollY - inset);
      });
      stops[0] = Math.max(180, stops[0]);
      stops.unshift(0);
      const bottom = document.documentElement.scrollHeight - document.documentElement.clientHeight;
      const minSpan = Math.min(80, bottom / stops.length);
      const visibleBottom =
        (visualViewport?.height || innerHeight) + (visualViewport?.offsetTop || 0);
      const outcomeEnd =
        document.getElementById("finale-progress")!.getBoundingClientRect().bottom +
        scrollY -
        visibleBottom;
      stops.push(Math.min(bottom, Math.max(minSpan * stops.length, outcomeEnd)));
      for (let i = stops.length - 2; i > 0; i--)
        stops[i] = Math.min(stops[i], stops[i + 1] - minSpan);
      return Math.round(stops[index] + fraction * (stops[index + 1] - stops[index]));
    },
    { index, fraction },
  );
}

async function scrollChapter(page: Page, index: number, fraction: number) {
  const y = await chapterPosition(page, index, fraction);
  await page.evaluate((top) => window.scrollTo(0, top), y);
  await expect
    .poll(async () => Math.abs((await pose(page)).position - (index + fraction)))
    .toBeLessThan(0.008);
  expect(Math.abs((await pose(page)).scroll - y)).toBeLessThan(2);
  return clearMarble(page);
}

// Native keyboard turns can coalesce while the renderer is busy. Wait for the
// browser's actual scrollend and the visible playhead, not a guessed delay.
async function keyboardTurn(page: Page, key: "PageDown" | "ArrowDown", count = 1) {
  const before = (await pose(page)).scroll;
  const turn = await page.evaluateHandle(
    ({ key, count }) => {
      const result = { keys: 0, end: false, y: 0 };
      function onKey(event: KeyboardEvent) {
        if (event.isTrusted && event.key === key) {
          result.keys++;
          result.end = false;
        }
      }
      function onEnd() {
        if (result.keys !== count || scrollY <= 0) return;
        result.end = true;
        result.y = scrollY;
        removeEventListener("keydown", onKey, true);
        removeEventListener("scrollend", onEnd);
      }
      addEventListener("keydown", onKey, true);
      addEventListener("scrollend", onEnd);
      return result;
    },
    { key, count },
  );
  for (let i = 0; i < count; i++) await page.keyboard.press(key);
  await expect.poll(async () => (await turn.jsonValue()).end).toBe(true);
  const end = await turn.jsonValue();
  await turn.dispose();
  expect(end.keys).toBe(count);
  expect(end.y).toBeGreaterThan(before);
  await expect.poll(async () => (await pose(page)).scroll).toBe(end.y);
  return end.y;
}

async function keyboardAnchors(page: Page) {
  return Promise.all([
    ...Array.from({ length: 7 }, (_, index) => chapterPosition(page, index, 0)),
    chapterPosition(page, 6, 1),
  ]);
}

function keyboardPosition(stops: number[], y: number) {
  if (y >= stops.at(-1)! - 1) return 7;
  const i = Math.max(0, stops.findIndex((stop) => stop > y) - 1);
  return i + (y - stops[i]) / (stops[i + 1] - stops[i]);
}

async function settleKeyboardPosition(page: Page, y: number) {
  const stops = await keyboardAnchors(page);
  const expected = keyboardPosition(stops, y);
  await expect
    .poll(async () => Math.abs((await pose(page)).position - expected))
    .toBeLessThan(0.012);
  return expected;
}

async function observeKeyboardArrivals(page: Page) {
  return page.locator("#factory-marble").evaluateHandle((node) => {
    const positions = [Number(node.dataset.position)];
    const observer = new MutationObserver(() => positions.push(Number(node.dataset.position)));
    observer.observe(node, { attributeFilter: ["data-position"] });
    return positions;
  });
}

function observedKeyboardVisits(positions: number[]) {
  // Credits describe stations the marble actually painted, not merely areas
  // the document crossed. A large seek can land on or beyond a station.
  const arrived = (stop: number) =>
    positions.some(
      (position, i) =>
        i > 0 &&
        position === stop &&
        position > positions[i - 1] &&
        position - positions[i - 1] < 1,
    );
  return [
    true,
    arrived(2),
    arrived(3),
    arrived(3.17) && arrived(3.51) && arrived(3.91),
    arrived(4.4),
    arrived(4.71),
    arrived(5.55),
  ];
}

async function boundedKeyboardFinish(page: Page) {
  // A native PageDown can cross more than one short chapter. Use smaller
  // real keyboard turns when necessary, then verify every actual arrival.
  // An ArrowDown is conventionally 40 CSS px in Chromium; the 64 px bound
  // leaves margin, and the actual measured displacement is asserted below.
  for (let turn = 0; turn < 200; turn++) {
    const before = await pose(page);
    const { bottom, height } = await page.evaluate(() => ({
      bottom: document.documentElement.scrollHeight - innerHeight,
      height: innerHeight,
    }));
    if (before.scroll >= bottom - 1) break;
    const stops = await keyboardAnchors(page);
    const minimum = Math.min(...stops.slice(1).map((stop, i) => stop - stops[i]));
    const from = keyboardPosition(stops, before.scroll);
    const next = keyboardPosition(stops, Math.min(bottom, before.scroll + height));
    const pageTurn = next - from < 0.95;
    const count = pageTurn ? 1 : Math.max(1, Math.floor(minimum / 64));
    const y = await keyboardTurn(page, pageTurn ? "PageDown" : "ArrowDown", count);
    const expected = await settleKeyboardPosition(page, y);
    expect(expected - from).toBeLessThan(0.99);
  }
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollHeight - innerHeight - scrollY))
    .toBeLessThanOrEqual(1);
  await overviewFinished(page);
}

async function pauseAndContinueAtFail(page: Page) {
  const factory = page.locator("[data-factory]");
  const run = page.locator("#run-sample");
  await expect(factory).toHaveAttribute("data-verify", "fail", { timeout: 10000 });
  await expect(run).toHaveText("Pause");
  await run.click();
  await expect(factory).toHaveAttribute("data-run", "paused");
  await expect(factory).toHaveAttribute("data-verify", "fail");
  await expect(run).toHaveText("Continue");
  await run.click();
  await expect(factory).toHaveAttribute("data-run", "playing");
}

async function overviewFinished(page: Page) {
  const factory = page.locator("[data-factory]");
  await expect(factory).toHaveAttribute("data-run", "finished", { timeout: 20000 });
  await expect(factory).toHaveAttribute("data-stage", "finale");
  await expect(page.locator("#station-name")).toHaveText("07 / Overview");
  const ball = await clearMarble(page);
  expect(ball.position).toBe(7);
  const end = await page.locator('[data-track-stage="finale"] .map-end').evaluate((node) => {
    const rect = node.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  });
  expect(Math.hypot(ball.x - end.x, ball.y - end.y)).toBeLessThan(1.5);
  await expect(page.locator('[data-track-stage="finale"] .trail')).toHaveAttribute(
    "stroke-dashoffset",
    "0",
  );
  await expect(page.locator("#factory-status")).toHaveText("End of walkthrough.");
  await expect(page.locator("#lift-gate")).toHaveCount(0);
  await expect(page.locator("#run-sample")).toHaveText("Replay");
  await expect(page.locator("#job-resume")).toContainText("Status: BLOCK");
  await expect(page.locator("#job-verify")).toContainText("Status: INCOMPLETE");
  await expect(page.locator("#finale-progress")).toContainText("migration stays blocked");
}

async function rewindFromOverview(page: Page) {
  const gate = page.locator('[data-overview="gate"]');
  expect((await pose(page)).scroll).toBeGreaterThan(0);
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect.poll(async () => (await pose(page)).position).toBe(0);
  await expect(page.locator("[data-factory]")).toHaveAttribute("data-gate", "closed");
  await expect(gate).toHaveAttribute("data-reached", "false");
  await expect(gate).toHaveAttribute("data-state", "pending");
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await overviewFinished(page);
  await expect(page.locator("[data-factory]")).toHaveAttribute("data-gate", "open");
  await expect(gate).toHaveAttribute("data-state", "skipped");
  await expect(gate.locator("span")).toHaveText("Skipped");
  await expect(page.locator("#map-count")).toHaveText("1 / 7 viewed");
}

test.describe("factory landing", () => {
  for (const profile of [samsung, { viewport: { width: 1440, height: 900 } }]) {
    for (const reducedMotion of ["no-preference", "reduce"] as const) {
      test(`the final outcome reaches the marble's actual endpoint before the footer at ${profile.viewport.width} with motion ${reducedMotion}`, async ({
        browser,
      }) => {
        const page = await browser.newPage({ ...profile, reducedMotion });
        try {
          await page.goto("/");
          await page.evaluate(() => document.fonts.ready);
          const meaningfulEnd = await page
            .locator("#finale-progress")
            .evaluate((node) =>
              Math.ceil(node.getBoundingClientRect().bottom + scrollY - innerHeight + 8),
            );
          await page.evaluate((y) => scrollTo(0, y), meaningfulEnd);
          await expect(page.locator("#finale-progress")).toBeInViewport({ ratio: 1 });
          // The reader can see the entire outcome while the passive footer is still below them.
          const remaining = () =>
            page.evaluate(() => document.documentElement.scrollHeight - innerHeight - scrollY);
          expect(await remaining()).toBeGreaterThan(1);
          await overviewFinished(page);
          await expect(page.locator("#map-count")).toHaveText("1 / 7 viewed");
          // Going farther through footer copy must not restart or falsely complete skipped stages.
          await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
          await overviewFinished(page);
          await page.evaluate((y) => scrollTo(0, y - 100), meaningfulEnd);
          await expect.poll(async () => (await pose(page)).position).toBeLessThan(7);
          await page.evaluate((y) => scrollTo(0, y), meaningfulEnd);
          await overviewFinished(page);
          await expect(page.locator("#map-count")).toHaveText("1 / 7 viewed");
        } finally {
          await page.close();
        }
      });
    }
  }

  for (const method of ["keyboard", "touch"] as const) {
    for (const reducedMotion of ["no-preference", "reduce"] as const) {
      test(`real forward ${method} input at the bottom finishes an untouched Resume preview without credit with motion ${reducedMotion}`, async ({
        browser,
      }) => {
        const page = await browser.newPage({ ...samsung, reducedMotion });
        try {
          await page.goto("/#job-resume");
          await page.evaluate(() => document.fonts.ready);
          await expect(page.locator("[data-factory]")).toHaveAttribute("data-stage", "gate");
          const preview = (await pose(page)).position;
          expect(preview).toBe(5);
          await page.locator("footer a").last().focus();
          await expect
            .poll(() =>
              page.evaluate(() => document.documentElement.scrollHeight - innerHeight - scrollY),
            )
            .toBeLessThanOrEqual(1);
          expect((await pose(page)).position).toBe(preview);
          if (method === "keyboard") await page.keyboard.press("End");
          else {
            const input = await page.context().newCDPSession(page);
            await input.send("Input.dispatchTouchEvent", {
              type: "touchStart",
              touchPoints: [{ x: 200, y: 730 }],
            });
            for (const y of [710, 680, 640, 590]) {
              await input.send("Input.dispatchTouchEvent", {
                type: "touchMove",
                touchPoints: [{ x: 200, y }],
              });
            }
            await input.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
          }
          await overviewFinished(page);
          await expect(page.locator("#map-count")).toHaveText("0 / 7 viewed");
          if (method === "keyboard") await expect(page.locator("footer a").last()).toBeFocused();
        } finally {
          await page.close();
        }
      });
    }
  }

  test("final actions keep install and replay while avoiding duplicate navigation", async ({
    browser,
  }) => {
    for (const javascriptEnabled of [true, false]) {
      const page = await browser.newPage({ ...samsung, javaScriptEnabled: javascriptEnabled });
      try {
        await page.goto("/");
        await expect(page.locator("#chapter-finale .finale-links")).toHaveCount(0);
        await expect(
          page.locator("#chapter-finale .finale-actions a[href='/plugin']"),
        ).toBeVisible();
        if (javascriptEnabled) await expect(page.locator("#replay-sample")).toBeVisible();
        else await expect(page.locator("#replay-sample")).toBeHidden();
        for (const path of ["/plugin", "/skills", "/guide", "/path", "/docs", "/definition"]) {
          expect(
            await page.locator(`nav a[href="${path}"], footer a[href="${path}"]`).count(),
          ).toBeGreaterThan(0);
        }
      } finally {
        await page.close();
      }
    }
  });

  test("public install and directory copy preserve archive compatibility without advertising ZIPs", async ({
    page,
    request,
  }) => {
    await page.goto("/docs");
    await expect(page.locator("main")).not.toContainText(/\bZIP\b/i);
    await expect(page.locator('a[href^="/codebyben-factory-"][href$=".zip"]')).toHaveCount(0);
    for (const name of ["open Factory", "Factory skills"]) {
      const link = page.getByRole("link", { name, exact: true });
      await expect(link).toBeVisible();
      await expect(link).toHaveAttribute("href", "https://factory.codebyben.dev/");
    }
    await page.goto("/plugin");
    await expect(page.locator("main")).not.toContainText(/\b(zip|unzip)\b/i);
    await expect(page.locator('#other a[href="/codebyben.zip"]')).toHaveText(
      "Download portable 2.0.0",
    );
    await expect(page.locator("#other")).toContainText(
      "folder using your host’s local skill instructions.",
    );
    await expect(page.locator("#other > pre > code")).toHaveText([
      "npx skills add https://codebyben.dev/review/versions/2.0.0 --skill codebyben",
      "npx skills add https://codebyben.dev/review/versions/2.1.0-preview.3 --skill codebyben",
    ]);
    await expect(page.locator("#other")).toContainText(
      "Use the full Review URL. The bare domain installs Factory instead.",
    );
    for (const file of [
      "/codebyben.zip",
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
    ]) {
      const response = await request.get(file);
      expect(response.ok()).toBe(true);
      const body = await response.body();
      expect(body.subarray(0, 4)).toEqual(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
      expect(body).toEqual(readFileSync("catalog/public" + file));
    }
  });

  for (const [width, height, fling] of [
    [412, 915, false],
    [393, 760, true],
  ] as const) {
    test(`touch ${fling ? "flings" : "swipes"} reach Overview and reverse at ${width} without a tap`, async ({
      browser,
    }) => {
      const page = await browser.newPage({ ...samsung, viewport: { width, height } });
      try {
        await page.goto("/");
        await page.evaluate(() => document.fonts.ready);
        const start = await clearMarble(page);
        expect(start.position).toBe(0);
        const input = await page.context().newCDPSession(page);
        const events = await page.evaluateHandle(() => {
          const seen = { touches: 0, clicks: 0, maxStep: 0, stages: [] as string[] };
          addEventListener(
            "touchmove",
            (e) => {
              if (e.isTrusted) seen.touches++;
            },
            { passive: true },
          );
          addEventListener("click", () => seen.clicks++);
          const ball = document.getElementById("factory-marble")!;
          let previous = Number(ball.dataset.pathLength);
          new MutationObserver(() => {
            const distance = Number(ball.dataset.pathLength);
            seen.maxStep = Math.max(seen.maxStep, Math.abs(distance - previous));
            previous = distance;
            const stage = ball.dataset.stage!;
            if (stage !== seen.stages.at(-1)) seen.stages.push(stage);
          }).observe(ball, { attributeFilter: ["data-stage", "data-path-length"] });
          return seen;
        });
        const swipe = async (direction: number) => {
          const steps = fling ? 5 : 20;
          for (let i = 0; i <= steps; i++) {
            await input.send("Input.dispatchTouchEvent", {
              type: i ? "touchMove" : "touchStart",
              touchPoints: [
                { x: width / 2, y: height * (0.5 + direction * (0.36 - (0.72 * i) / steps)) },
              ],
            });
          }
          if (!fling) await page.waitForTimeout(100);
          await input.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
          await page.waitForTimeout(fling ? 450 : 100);
        };
        const remaining = () =>
          page.evaluate(() => document.documentElement.scrollHeight - innerHeight - scrollY);
        for (let i = 0; i < 14 && (await remaining()) > 1; i++) await swipe(1);
        expect(await remaining()).toBeLessThanOrEqual(1);
        await expect.poll(async () => (await pose(page)).position).toBe(7);
        await overviewFinished(page);
        expect(await remaining()).toBeLessThanOrEqual(1);
        const seen = await events.jsonValue();
        expect(seen.clicks).toBe(0);
        expect(seen.touches).toBeGreaterThan(0);
        if (!fling) {
          expect(seen.maxStep).toBeGreaterThan(0);
          expect(seen.maxStep).toBeLessThan(21 * Math.PI);
          expect(seen.stages).toEqual([
            "launch",
            "plan",
            "review",
            "verify",
            "compare",
            "gate",
            "finale",
          ]);
        }
        await expect(page.locator("footer")).toBeInViewport();
        const bottom = await clearMarble(page);
        await swipe(-1);
        await expect.poll(async () => (await pose(page)).position).toBeLessThan(7);
        expect((await clearMarble(page)).scroll).toBeLessThan(bottom.scroll);
      } finally {
        await page.close();
      }
    });
  }

  test("the illustrated gate opens progressively on approach and retraces the same angles", async ({
    browser,
  }) => {
    const page = await browser.newPage(samsung);
    try {
      await page.goto("/");
      const angle = async (fraction: number) => {
        await scrollChapter(page, 5, fraction);
        return page.locator("#gate-bar").evaluate(async (node) => {
          // scrollChapter can return while the last fraction of a degree
          // is still moving. Compare only settled transforms.
          let previous;
          do {
            previous = node.getAttribute("transform");
            await new Promise(requestAnimationFrame);
          } while (previous !== node.getAttribute("transform"));
          const m = (node as SVGGraphicsElement).getScreenCTM()!;
          return Math.abs((Math.atan2(m.b, m.a) * 180) / Math.PI);
        });
      };
      expect(await angle(0.13)).toBeCloseTo(0);
      const early = await angle(0.32);
      const late = await angle(0.45);
      expect(early).toBeGreaterThan(0);
      expect(late).toBeGreaterThan(early);
      expect(late).toBeLessThan(90);
      expect(await angle(0.62)).toBeCloseTo(90);
      await expect(page.locator('[data-overview="gate"]')).toHaveAttribute("data-reached", "true");
      expect(await angle(0.45)).toBe(late);
      expect(await angle(0.32)).toBe(early);
      expect(await angle(0.13)).toBeCloseTo(0);
      await expect(page.locator('[data-overview="gate"]')).toHaveAttribute("data-reached", "false");
      await expect(page.locator("#job-resume")).toContainText("Status: BLOCK");
    } finally {
      await page.close();
    }
  });

  test("the document bottom wins when the visual viewport shrinks independently", async ({
    browser,
  }) => {
    const page = await browser.newPage(samsung);
    try {
      await page.goto("/");
      await page.evaluate(() => document.fonts.ready);
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("Emulation.setPageScaleFactor", { pageScaleFactor: 1.15 });
      await expect
        .poll(() => page.evaluate(() => visualViewport!.height < innerHeight - 80))
        .toBe(true);
      await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
      await expect.poll(async () => (await pose(page)).position).toBe(7);
      await cdp.send("Emulation.setPageScaleFactor", { pageScaleFactor: 1 });
      await overviewFinished(page);
      await expect(page.locator('[data-overview][data-reached="true"]')).toHaveCount(1);
    } finally {
      await page.close();
    }
  });

  for (const reducedMotion of ["no-preference", "reduce"] as const) {
    test(`a taller viewport can reveal the last outcome without another scroll event with motion ${reducedMotion}`, async ({
      browser,
    }) => {
      const page = await browser.newPage({ ...samsung, reducedMotion });
      try {
        await page.goto("/");
        await page.evaluate(() => document.fonts.ready);
        const outcome = page.locator("#finale-progress");
        const end = await outcome.evaluate((node) =>
          Math.ceil(node.getBoundingClientRect().bottom + scrollY - innerHeight + 8),
        );
        await page.setViewportSize({ width: 412, height: 760 });
        await page.evaluate((y) => scrollTo(0, y), end);
        await expect.poll(async () => (await pose(page)).position).toBeGreaterThanOrEqual(6);
        expect((await pose(page)).position).toBeLessThan(7);
        expect(
          await outcome.evaluate((node) => node.getBoundingClientRect().bottom > innerHeight),
        ).toBe(true);
        await page.setViewportSize(samsung.viewport);
        await expect(outcome).toBeInViewport({ ratio: 1 });
        expect((await pose(page)).scroll).toBe(end);
        await expect.poll(async () => (await pose(page)).position).toBe(7);
        await overviewFinished(page);
        await expect(page.locator("#map-count")).toHaveText("1 / 7 viewed");
      } finally {
        await page.close();
      }
    });
  }

  test("a reverse gesture turns the marble while it is catching up with a fast scroll", async ({
    browser,
  }) => {
    const page = await browser.newPage(samsung);
    try {
      await page.goto("/");
      const start = await scrollChapter(page, 5, 0.06);
      const end = await chapterPosition(page, 5, 0.93);
      const motion = await page.locator("#factory-marble").evaluateHandle((ball) => {
        let last = scrollY;
        const samples: number[] = [];
        addEventListener("scroll", () => {
          if (scrollY < last && !samples.length) samples.push(Number(ball.dataset.position));
          last = scrollY;
        });
        new MutationObserver(() => {
          if (samples.length) samples.push(Number(ball.dataset.position));
        }).observe(ball, { attributeFilter: ["data-position"] });
        return samples;
      });
      await page.mouse.wheel(0, end - start.scroll);
      await page.waitForFunction((y) => scrollY >= y - 1, end);
      await page.mouse.wheel(0, -60);
      await expect.poll(async () => (await motion.jsonValue()).length).toBeGreaterThan(2);
      const samples = await motion.jsonValue();
      expect(Math.max(...samples)).toBe(samples[0]);
      expect(samples.at(-1)).toBeLessThan(samples[0]);
      await expect(page.locator("#job-resume")).toContainText("Status: BLOCK");
    } finally {
      await page.close();
    }
  });

  async function checkColdPreview(page: Page, hash: string, start: number) {
    // Hold the real font until the browser has positioned the fragment
    // with fallback metrics. The second anchor scroll needs no input.
    let hold!: (route: Route) => void;
    const font = new Promise<Route>((resolve) => (hold = resolve));
    await page.route(/ibm-plex-mono.*\.woff2$/, hold);
    await page.goto("/#" + hash, { waitUntil: "domcontentloaded" });
    const mono = await font;
    await expect(page.locator("#" + hash + ":target")).toBeInViewport();
    await expect.poll(async () => (await pose(page)).position).toBe(start);
    expect(await page.evaluate(() => document.fonts.status)).toBe("loading");
    await mono.continue();
    await page.waitForLoadState("load");
    const loaded = await page.evaluate(async () => {
      await document.fonts.ready;
      return [...document.fonts].some(
        (face) => face.family.includes("IBM Plex Mono") && face.status === "loaded",
      );
    });
    expect(loaded).toBe(true);
    await page.waitForTimeout(750);
    const preview = await clearMarble(page);
    expect(preview.position).toBe(start);
    const factory = page.locator("[data-factory]");
    await expect(factory).toHaveAttribute("data-run", "idle");
    await expect(factory).toHaveAttribute("data-verify", "idle");
    await expect(page.locator("#map-count")).toHaveText("0 / 7 viewed");

    await page.mouse.wheel(0, 8);
    await expect.poll(async () => (await pose(page)).position).toBeGreaterThan(start);
    await page.waitForTimeout(500);
    const forward = await clearMarble(page);
    expect(forward.scroll).toBeGreaterThan(preview.scroll);
    expect(forward.position).toBeGreaterThan(start);
    expect(forward.position).toBeLessThan(start + 0.1);
    await page.mouse.wheel(0, -16);
    await expect.poll(async () => (await pose(page)).position).toBeLessThan(start);
    await expect(factory).toHaveAttribute("data-verify", "idle");
    await expect(page.locator("#map-count")).toHaveText("0 / 7 viewed");
  }

  for (const [hash, start] of [
    ["job-verify", 3],
    ["inspect-anchor", 4],
  ] as const) {
    test(`cold #${hash} stays a preview through late IBM Plex Mono and a small first wheel`, async ({
      browser,
    }) => {
      const page = await browser.newPage(samsung);
      try {
        await checkColdPreview(page, hash, start);
      } finally {
        await page.close();
      }
    });
  }

  test("cold #inspect-anchor also stays idle on a 2x display", async ({
    playwright,
    launchOptions,
    baseURL,
  }) => {
    // At this host scale Chrome can re-anchor by two CSS pixels without
    // changing the height of any chapter. Keep the same emulated phone.
    const browser = await playwright.chromium.launch({
      ...launchOptions,
      args: [...(launchOptions.args ?? []), "--force-device-scale-factor=2"],
    });
    try {
      const page = await browser.newPage({ ...samsung, baseURL });
      await checkColdPreview(page, "inspect-anchor", 4);
    } finally {
      await browser.close();
    }
  });

  test("first reverse touch from Inspect rewinds without visiting either branch", async ({
    browser,
  }) => {
    const page = await browser.newPage(samsung);
    try {
      await page.goto("/");
      await page.locator('[data-job="inspect"]').tap();
      await expect(page.locator("#inspect-heading")).toBeFocused();
      const before = await clearMarble(page);
      expect(before.position).toBe(4);
      const input = await page.context().newCDPSession(page);
      // Move the finger down just past touch slop, then hold to avoid a fling.
      for (const y of [120, 128, 135, 143, 150, 158, 165]) {
        await input.send("Input.dispatchTouchEvent", {
          type: y === 120 ? "touchStart" : "touchMove",
          touchPoints: [{ x: 180, y }],
        });
      }
      await page.waitForTimeout(120);
      await input.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await page.waitForTimeout(600);
      const after = await clearMarble(page);
      expect(after.scroll).toBeLessThan(before.scroll);
      expect(after.position).toBeLessThan(4);
      expect(after.position).toBeGreaterThan(3.8);
      await expect(page.locator('[data-overview][data-reached="true"]')).toHaveCount(1);
      await expect(page.locator("[data-factory]")).toHaveAttribute("data-verify", "idle");
    } finally {
      await page.close();
    }
  });

  test("native scroll and arrow keys start at the preview, even after reflow", async ({ page }) => {
    await page.goto("/#inspect-anchor");
    await expect(page.locator("#factory-marble")).toHaveAttribute("data-stage", "compare");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(300);
    const preview = await clearMarble(page);
    expect(preview.position).toBe(4);
    // A native scrollbar need not deliver a wheel or touch event first.
    await page.evaluate(() => scrollBy(0, -20));
    await page.waitForTimeout(500);
    const back = await clearMarble(page);
    expect(back.scroll).toBeLessThan(preview.scroll);
    expect(back.position).toBeLessThan(4);
    expect(back.position).toBeGreaterThan(3.8);
    await page.keyboard.press("ArrowDown");
    await expect.poll(async () => (await pose(page)).position).toBeGreaterThan(4);
    await page.waitForTimeout(500);
    const forward = await clearMarble(page);
    await page.locator("#chapter-finale a.install").focus();
    const focused = await clearMarble(page);
    expect(focused.position).toBe(forward.position);
    expect(focused.scroll).toBeGreaterThan(forward.scroll);
    await page.evaluate(() => scrollBy(0, -10));
    await page.waitForTimeout(500);
    const reverse = await clearMarble(page);
    expect(reverse.position).toBeLessThan(forward.position);
    expect(reverse.position).toBeGreaterThan(forward.position - 0.1);
    await expect(page.locator("#map-count")).toHaveText("0 / 7 viewed");
    await expect(page.locator("[data-factory]")).toHaveAttribute("data-verify", "idle");
  });

  test("footer focus preserves a preview and scrolling back to the bottom shows Overview", async ({
    page,
  }) => {
    await page.goto("/#inspect-anchor");
    await page.locator("footer a").last().focus();
    const bottom = await clearMarble(page);
    expect(bottom.position).toBe(4);
    await page.mouse.wheel(0, -20);
    await expect.poll(async () => (await pose(page)).position).toBeLessThan(4);
    await page.mouse.wheel(0, 20);
    await expect.poll(async () => (await pose(page)).scroll).toBe(bottom.scroll);
    await page.waitForTimeout(500);
    await overviewFinished(page);
    await expect(page.locator("#map-count")).toHaveText("0 / 7 viewed");
  });

  test("reduced motion keeps the preview when focus scrolls and ArrowUp reverses", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/#job-verify");
    await expect(page.locator("#factory-marble")).toHaveAttribute("data-stage", "verify");
    await page.locator("#chapter-finale a.install").focus();
    await expect(page.locator("#chapter-finale a.install")).toBeInViewport();
    const focused = await clearMarble(page);
    expect(focused.position).toBe(3);
    await page.keyboard.press("ArrowUp");
    await expect.poll(async () => (await pose(page)).scroll).toBeLessThan(focused.scroll);
    await page.waitForTimeout(300);
    expect((await clearMarble(page)).position).toBe(3);
    await expect(page.locator("#map-count")).toHaveText("0 / 7 viewed");
    await page.keyboard.press("Home");
    await expect.poll(async () => (await pose(page)).position).toBe(0);
  });

  test("Verify follows a fast wheel without jumping out of the station holds", async ({
    browser,
  }) => {
    const page = await browser.newPage(samsung);
    try {
      await page.goto("/");
      const { scroll } = await scrollChapter(page, 3, 0.12);
      const end = await chapterPosition(page, 3, 0.98);
      const samples = await page.locator("#factory-marble").evaluateHandle((node) => {
        const factory = node.closest<HTMLElement>("[data-factory]")!;
        const result = { phases: [factory.dataset.verify!], largest: 0 };
        let last = Number(node.dataset.pathLength);
        const observer = new MutationObserver(() => {
          const distance = Number(node.dataset.pathLength);
          result.largest = Math.max(result.largest, distance - last);
          last = distance;
          const phase = factory.dataset.verify!;
          if (result.phases.at(-1) !== phase) result.phases.push(phase);
          if (Number(node.dataset.position) >= 3.95) observer.disconnect();
        });
        observer.observe(node, { attributeFilter: ["data-position"] });
        return result;
      });
      await page.mouse.wheel(0, end - scroll);
      await expect.poll(async () => (await pose(page)).position).toBeGreaterThan(3.95);
      const { phases, largest } = await samples.jsonValue();
      expect(phases).toEqual(["idle", "fail", "retry", "pass"]);
      // One diameter is 42 SVG units, regardless of the phone's pixel density.
      expect(largest).toBeLessThan(43);
    } finally {
      await page.close();
    }
  });

  for (const profile of [samsung, { viewport: { width: 1440, height: 900 } }]) {
    test(`scroll after completed Run follows the page in both directions at ${profile.viewport.width}`, async ({
      browser,
    }) => {
      const page = await browser.newPage({ ...profile, reducedMotion: "no-preference" });
      try {
        const errors: string[] = [];
        page.on("pageerror", (error) => errors.push(error.message));
        await page.goto("/");
        const launchEnd = await chapterPosition(page, 0, 1);
        const run = page.locator("#run-sample");
        if ("hasTouch" in profile) await run.tap();
        else await run.click();
        await overviewFinished(page);
        expect((await pose(page)).scroll).toBe(0);
        await expect(page.locator("#map-count")).toHaveText("7 / 7 viewed");

        // At 412px the old playback offset rounded this target above the last rail.
        await page.evaluate(() => scrollBy(0, 40));
        await expect.poll(async () => (await pose(page)).position).toBeCloseTo(40 / launchEnd, 2);
        const first = await clearMarble(page);
        expect(first.scroll).toBe(40);
        await expect(page.locator("[data-factory]")).toHaveAttribute("data-gate", "closed");
        await expect(page.locator("#map-count")).toHaveText("1 / 7 viewed");

        const input = "hasTouch" in profile ? await page.context().newCDPSession(page) : null;
        const touch = (type: "touchStart" | "touchMove" | "touchEnd", y?: number) =>
          input?.send("Input.dispatchTouchEvent", {
            type,
            touchPoints: y === undefined ? [] : [{ x: 180, y }],
          });
        if (input) {
          await touch("touchStart", 650);
          for (const y of [600, 540, 480]) await touch("touchMove", y);
        } else {
          await page.keyboard.press("ArrowDown");
          await page.keyboard.press("ArrowDown");
        }
        // Wait until the marble has passed the return point of the second key.
        await expect.poll(async () => (await pose(page)).position).toBeGreaterThan(100 / launchEnd);
        const forward = await clearMarble(page);
        expect(forward.scroll).toBeGreaterThan(first.scroll);
        if (input) {
          for (const y of [510, 550, 590]) await touch("touchMove", y);
        } else await page.keyboard.press("ArrowUp");
        await expect.poll(async () => (await pose(page)).position).toBeLessThan(forward.position);
        const reverse = await clearMarble(page);
        expect(reverse.scroll).toBeLessThan(forward.scroll);
        expect(reverse.position).toBeGreaterThan(0);
        if (input) await touch("touchEnd");
        await page.keyboard.press("Home");
        await expect.poll(async () => (await pose(page)).position).toBe(0);
        await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
        await overviewFinished(page);
        await expect(page.locator("#map-count")).toHaveText("1 / 7 viewed");
        expect(errors).toEqual([]);
      } finally {
        await page.close();
      }
    });

    for (const reducedMotion of ["no-preference", "reduce"] as const) {
      test(`PageDown reaches Overview and Tab keeps Replay in view at ${profile.viewport.width} with motion ${reducedMotion}`, async ({
        browser,
      }) => {
        const page = await browser.newPage({ ...profile, reducedMotion });
        try {
          await page.goto("/");
          await page.evaluate(() => document.fonts.ready);
          const run = page.locator("#run-sample");
          const arrivals = await observeKeyboardArrivals(page);
          for (let i = 0; i < 8; i++) {
            const y = await keyboardTurn(page, "PageDown");
            if (reducedMotion === "no-preference") await settleKeyboardPosition(page, y);
            if (
              await page.evaluate(
                () => scrollY + innerHeight >= document.documentElement.scrollHeight - 1,
              )
            )
              break;
          }
          await overviewFinished(page);
          const visits =
            reducedMotion === "reduce"
              ? [true, false, false, false, false, false, false]
              : observedKeyboardVisits(await arrivals.jsonValue());
          await arrivals.dispose();
          expect(
            await page
              .locator("[data-overview]")
              .evaluateAll((nodes) =>
                nodes.map((node) => node.getAttribute("data-reached") === "true"),
              ),
          ).toEqual(visits);
          const count = `${visits.filter(Boolean).length} / 7 viewed`;
          await expect(page.locator("#map-count")).toHaveText(count);
          expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
          const bottom = await pose(page);
          await page.keyboard.press("Tab");
          await expect(run).toBeFocused();
          expect((await clearMarble(page)).scroll).toBe(bottom.scroll);
          await page.keyboard.press("Tab");
          await expect(page.locator(".sample-hero summary")).toBeFocused();
          await expect.poll(async () => (await pose(page)).scroll).toBeLessThan(bottom.scroll);
          await page.keyboard.press("Shift+Tab");
          await expect(run).toBeFocused();
          await overviewFinished(page);
          await expect(page.locator("#map-count")).toHaveText(count);
          await page.keyboard.press("Enter");
          await expect(page.locator("[data-factory]")).toHaveAttribute("data-gate", "closed");
          await expect(run).toBeFocused();
          await expect(run).toHaveText(reducedMotion === "reduce" ? "Next step" : "Pause");
        } finally {
          await page.close();
        }
      });
    }
  }

  for (const profile of [samsung, { viewport: { width: 1440, height: 900 } }]) {
    test(`bounded native keyboard travel observes all seven stations at ${profile.viewport.width}`, async ({
      browser,
    }) => {
      const page = await browser.newPage({ ...profile, reducedMotion: "no-preference" });
      try {
        await page.goto("/");
        await page.evaluate(() => document.fonts.ready);
        const arrivals = await observeKeyboardArrivals(page);
        await boundedKeyboardFinish(page);
        expect(observedKeyboardVisits(await arrivals.jsonValue())).toEqual(Array(7).fill(true));
        await arrivals.dispose();
        await expect(page.locator("[data-overview][data-reached=true]")).toHaveCount(7);
        await expect(page.locator("#map-count")).toHaveText("7 / 7 viewed");
      } finally {
        await page.close();
      }
    });
  }

  test("a coalesced native PageDown does not award a skipped Plan or stop the endpoint", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    // Deliver a genuine native scroll after >1 chapter, but drop the
    // intermediate notifications. This reproduces the observed renderer
    // stall's coalescing deterministically without relying on CPU timing.
    await page.addInitScript(() => {
      addEventListener(
        "scroll",
        (event) => {
          const data = document.documentElement.dataset;
          if (!event.isTrusted || !data.coalesceUntil) return;
          if (scrollY < Number(data.coalesceUntil)) event.stopImmediatePropagation();
          else {
            data.coalescedFrom = document.getElementById("factory-marble")!.dataset.position;
            data.coalescedAt = String(scrollY);
            delete data.coalesceUntil;
          }
        },
        { capture: true, passive: true },
      );
    });
    await page.goto("/");
    await page.evaluate(() => document.fonts.ready);
    const arrivals = await observeKeyboardArrivals(page);
    const first = await keyboardTurn(page, "PageDown");
    const from = await settleKeyboardPosition(page, first);
    expect(from).toBeGreaterThan(1);
    expect(from).toBeLessThan(2);
    const target = from + 1.05;
    // Native PageDown distance varies by platform and can leave the gate
    // just short of its threshold. Deliberately put the threshold beyond
    // one viewport turn so this control also exercises that short case.
    const threshold = Math.max(
      await chapterPosition(page, Math.floor(target), target % 1),
      first + (await page.evaluate(() => innerHeight)) + 1,
    );
    expect(threshold).toBeLessThan(await chapterPosition(page, 2, 0.95));
    await page.evaluate((y) => {
      document.documentElement.dataset.coalesceUntil = String(y);
    }, threshold);
    let y = await keyboardTurn(page, "PageDown");
    expect(y).toBeLessThan(threshold);
    await expect(page.locator("html")).not.toHaveAttribute("data-coalesced-at", /.+/);
    // Finish the controlled movement with genuine bounded keyboard steps;
    // settle the marble only after the actual native event is delivered.
    for (let step = 0; y < threshold && step < 12; step++)
      y = await keyboardTurn(page, "ArrowDown");
    expect(y).toBeGreaterThanOrEqual(threshold);
    const to = await settleKeyboardPosition(page, y);
    expect(to - from).toBeGreaterThan(1);
    expect(to).toBeLessThan(3);
    const released = await page.locator("html").evaluate((node) => ({
      from: Number(node.dataset.coalescedFrom),
      at: Number(node.dataset.coalescedAt),
    }));
    expect(released.from).toBeCloseTo(from, 2);
    expect(released.at).toBeGreaterThanOrEqual(threshold);
    await expect(page.locator('[data-overview="plan"]')).toHaveAttribute("data-reached", "false");
    await boundedKeyboardFinish(page);
    expect(observedKeyboardVisits(await arrivals.jsonValue())).toEqual([
      true,
      false,
      true,
      true,
      true,
      true,
      true,
    ]);
    await arrivals.dispose();
    await expect(page.locator("#map-count")).toHaveText("6 / 7 viewed");
    await expect(page.locator('[data-overview="plan"]')).toHaveAttribute("data-state", "skipped");
  });

  test("a direct jump keeps focus and only credits the starting point", async ({ page }) => {
    for (const focused of [null, "#run-sample", "#copy-request"]) {
      await page.goto("/");
      if (focused) await page.locator(focused).focus();
      await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
      await overviewFinished(page);
      if (focused) await expect(page.locator(focused)).toBeFocused();
      if (focused !== "#run-sample") await page.keyboard.press("Tab");
      await expect(page.locator("#run-sample")).toBeFocused();
      await page.locator("#copy-request").focus();
      await expect(page.locator("#copy-request")).toBeInViewport();
      await page.waitForTimeout(500);
      await expect(page.locator("#map-count")).toHaveText("1 / 7 viewed");
      await overviewFinished(page);
      await page.keyboard.press("Tab");
      await expect(page.locator("#run-sample")).toBeFocused();
    }
  });

  for (const javaScriptEnabled of [true, false]) {
    test(`Inspect alias opens its evidence with JS ${javaScriptEnabled ? "on" : "off"}`, async ({
      browser,
    }) => {
      const page = await browser.newPage({ ...samsung, javaScriptEnabled });
      try {
        await page.goto("/#inspect-anchor");
        await expect(page.locator("#inspect-anchor:target #job-inspect")).toHaveCount(1);
        await expect(page.locator("#inspect-heading")).toBeInViewport({ ratio: 1 });
        const top = await page.locator("#inspect-heading").evaluate((heading) => {
          const box = heading.getBoundingClientRect();
          return document.elementFromPoint(box.x + 5, box.y + box.height / 2) === heading;
        });
        expect(top).toBe(true);
        await expect(page.locator("#job-inspect")).toContainText("attempted violation");
        if (javaScriptEnabled) {
          await expect(page.locator("#factory-marble")).toHaveAttribute("data-stage", "compare");
          await expect(page.locator('[data-overview="inspect"]')).toHaveAttribute(
            "data-reached",
            "false",
          );
        }
      } finally {
        await page.close();
      }
    });
  }

  test("fragment previews and reverse entry cannot manufacture Verify arrivals", async ({
    browser,
  }) => {
    const page = await browser.newPage(samsung);
    try {
      const factory = page.locator("[data-factory]");
      for (const [hash, stage] of [
        ["chapter-compare", "compare"],
        ["job-verify", "verify"],
        ["chapter-compare", "compare"],
      ]) {
        await page.goto("/#" + hash);
        await expect(factory).toHaveAttribute("data-stage", stage);
        await expect(page.locator("#" + hash + ":target")).toBeInViewport();
        await page.waitForTimeout(500);
        await expect(factory).not.toHaveAttribute("data-verify", /retry|pass/);
        await expect(page.locator("#verify-status")).not.toContainText("Retry passed.");
        await expect(page.locator('[data-overview="verify"]')).toHaveAttribute(
          "data-reached",
          "false",
        );
      }

      // Rewind into the second half of a check that never started.
      await page.goto("/#chapter-gate");
      await expect(factory).toHaveAttribute("data-stage", "gate");
      await scrollChapter(page, 3, 0.97);
      await expect(page.locator('[data-overview="verify"]')).toHaveAttribute(
        "data-state",
        "skipped",
      );
      await expect(factory).not.toHaveAttribute("data-verify", "pass");
      for (const start of [0.61, 0.3]) {
        await scrollChapter(page, 3, start);
        await expect(page.locator('[data-overview="verify"]')).toHaveAttribute(
          "data-state",
          "pending",
        );
        await scrollChapter(page, 3, 0.97);
        await expect(factory).toHaveAttribute("data-verify", "canceled");
        await expect(page.locator('[data-station="pass"][data-lit]')).toHaveCount(0);
        await expect(page.locator('[data-overview="verify"]')).toHaveAttribute(
          "data-state",
          "skipped",
        );
      }
      await scrollChapter(page, 3, 0.1);
      await scrollChapter(page, 3, 0.97);
      await expect(factory).toHaveAttribute("data-verify", "pass");
      await expect(page.locator('[data-overview="verify"]')).toHaveAttribute(
        "data-reached",
        "true",
      );
    } finally {
      await page.close();
    }
  });

  test("Compare and Inspect need two visits, in the readout and the map", async ({ browser }) => {
    const page = await browser.newPage(samsung);
    try {
      const status = page.locator("#factory-status");
      for (const hash of ["chapter-gate", "job-compare", "job-inspect"]) {
        await page.goto("/#" + hash);
        await expect(page.locator("#" + hash + ":target")).toBeInViewport();
        await page.waitForTimeout(500);
        await expect(status).not.toHaveText("Both branches visited.");
      }
      const visited = async (name: string, value: boolean) => {
        for (const attr of ["data-overview", "data-map-stop"])
          await expect(page.locator(`[${attr}="${name}"]`)).toHaveAttribute(
            "data-reached",
            String(value),
          );
      };
      await page.goto("/#chapter-gate");
      await expect(page.locator("[data-factory]")).toHaveAttribute("data-stage", "gate");
      await scrollChapter(page, 4, 0.8);
      await expect(page.locator('[data-overview="inspect"]')).toHaveAttribute(
        "data-state",
        "skipped",
      );
      await scrollChapter(page, 4, 0.6);
      await expect(page.locator('[data-overview="inspect"]')).toHaveAttribute(
        "data-state",
        "pending",
      );
      await expect(page.locator('[data-overview="compare"]')).toHaveAttribute(
        "data-state",
        "skipped",
      );
      await scrollChapter(page, 4, 0.8);
      await visited("compare", false);
      await visited("inspect", true);
      await expect(status).toHaveText("Inspect only.");
      await scrollChapter(page, 4, 0.25);
      await expect(page.locator('[data-overview="compare"]')).toHaveAttribute(
        "data-state",
        "pending",
      );
      await visited("inspect", false);
      await scrollChapter(page, 4, 0.5);
      await visited("compare", true);
      await expect(status).not.toHaveText("Both branches visited.");
      await scrollChapter(page, 4, 0.8);
      await visited("inspect", true);
      await expect(status).toHaveText("Both branches visited.");
    } finally {
      await page.close();
    }
  });

  test("direct pointer Continue keeps the local destination through incidental focus scroll", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await scrollChapter(page, 3, 0.28);
    const clickCenter = async (selector: string) => {
      const rect = (await page.locator(selector).boundingBox())!;
      await page.mouse.click(rect.x + rect.width / 2, rect.y + rect.height / 2);
    };
    await clickCenter("#run-verify");
    const factory = page.locator("[data-factory]");
    await expect(factory).toHaveAttribute("data-verify", "fail");
    await clickCenter("#run-sample");
    await expect(factory).toHaveAttribute("data-run", "paused");
    const paused = await clearMarble(page);
    await page.mouse.wheel(250, 0);
    await page.waitForTimeout(250);
    await page.locator("#chapter-finale a.install").focus();
    await page.locator("#run-sample").scrollIntoViewIfNeeded();
    await page.waitForTimeout(450);
    expect((await clearMarble(page)).scroll).not.toBe(paused.scroll);
    expect((await pose(page)).position).toBe(paused.position);
    // At a scroll limit the wheel cannot move the page. Wait for delivery
    // there, since mouse.wheel itself returns before the browser handles it.
    await page.evaluate(async () => {
      scrollTo(0, document.documentElement.scrollHeight);
      await new Promise(requestAnimationFrame);
      addEventListener(
        "wheel",
        (event) => {
          const root = document.documentElement;
          root.dataset.atLimit = String(
            event.isTrusted && scrollY + innerHeight === root.scrollHeight,
          );
        },
        { once: true, passive: true },
      );
    });
    await page.mouse.wheel(0, 400);
    await expect(page.locator("html")).toHaveAttribute("data-at-limit", "true");
    await page.locator("#copy-request").scrollIntoViewIfNeeded();
    await expect.poll(async () => (await pose(page)).scroll).toBeLessThan(paused.scroll);
    expect((await pose(page)).position).toBe(paused.position);
    await expect(page.locator("#run-sample")).toHaveText("Continue");
    await clickCenter("#run-sample");
    await expect(factory).toHaveAttribute("data-run", "idle", { timeout: 7000 });
    expect((await clearMarble(page)).position).toBe(4);
    await expect(factory).toHaveAttribute("data-verify", "pass");
  });

  for (const reducedMotion of ["no-preference", "reduce"] as const) {
    test(`keyboard local check preserves progress with motion ${reducedMotion}`, async ({
      browser,
    }) => {
      const page = await browser.newPage({ ...samsung, reducedMotion });
      try {
        await page.goto("/#chapter-verify");
        const factory = page.locator("[data-factory]");
        const check = page.locator("#run-verify");
        const run = page.locator("#run-sample");
        await check.focus();
        const y = await page.evaluate(() => scrollY);
        await page.keyboard.press("Enter");
        await expect(run).toBeFocused();
        await expect(factory).toHaveAttribute("data-verify", "fail");
        expect((await clearMarble(page)).scroll).toBe(y);
        if (reducedMotion === "reduce") {
          await expect(run).toHaveText("Next step");
          await page.waitForTimeout(350);
          expect((await pose(page)).position).toBe(3.17);
          // Both the local and the sticky control advance the same sequence.
          for (const [control, position] of [
            [check, 3.51],
            [run, 3.91],
            [check, 4],
          ] as const) {
            await control.focus();
            await page.keyboard.press("Space");
            await expect.poll(async () => (await pose(page)).position).toBe(position);
            await expect(run).toBeFocused();
          }
        } else {
          await expect(run).toHaveText("Pause");
          await page.keyboard.press("Space");
          await expect(run).toHaveText("Continue");
          const paused = await pose(page);
          await page.keyboard.press("Tab");
          await page.keyboard.press("Shift+Tab");
          await expect(run).toBeFocused();
          expect((await pose(page)).position).toBe(paused.position);
          await page.keyboard.press("Enter");
        }
        await expect(factory).toHaveAttribute("data-run", "idle", { timeout: 7000 });
        await expect(factory).toHaveAttribute("data-verify", "pass");
        expect((await clearMarble(page)).position).toBe(4);
        await expect(page.locator("#job-verify")).toContainText("Status: INCOMPLETE");
      } finally {
        await page.close();
      }
    });
  }

  for (const gesture of ["wheel", "touch"] as const) {
    test(`trusted ${gesture} takes over a paused check, Continue and the moving gate`, async ({
      browser,
    }) => {
      const page = await browser.newPage(samsung);
      try {
        const factory = page.locator("[data-factory]");
        const input = await page.context().newCDPSession(page);
        const gestureUp = async () => {
          if (gesture === "wheel") {
            await page.mouse.wheel(0, -570);
            return;
          }
          // Chrome performs the pan and emits trusted touchmove and scroll
          // events. dispatchEvent on the DOM would not exercise this path.
          const touch = (type: "touchStart" | "touchMove" | "touchEnd", y?: number) =>
            input.send("Input.dispatchTouchEvent", {
              type,
              touchPoints: y === undefined ? [] : [{ x: 180, y }],
            });
          await touch("touchStart", 170);
          for (const y of [230, 370, 550, 690, 745, 750]) await touch("touchMove", y);
          await touch("touchEnd");
        };
        for (const resume of [false, true]) {
          await page.goto("/");
          await scrollChapter(page, 3, 0.3);
          await page.locator("#run-verify").tap();
          await expect(factory).toHaveAttribute("data-verify", "fail");
          await page.locator("#run-sample").tap();
          await expect(factory).toHaveAttribute("data-run", "paused");
          const y = (await pose(page)).scroll;
          if (resume) {
            await page.evaluate(() => scrollBy(0, 40));
            await page.getByRole("button", { name: "Continue" }).tap();
            await expect(factory).toHaveAttribute("data-run", "playing");
          }
          await gestureUp();
          await expect(factory).toHaveAttribute("data-run", "scroll");
          await expect.poll(async () => (await pose(page)).scroll).toBeLessThan(y - 250);
          await expect.poll(async () => (await pose(page)).position).toBeLessThan(3);
        }
        // Start a fresh page so inertia from the preceding swipe cannot
        // reposition the document while we set up this independent reversal.
        await page.goto("/");
        const atGate = await scrollChapter(page, 5, 0.41);
        await expect(factory).toHaveAttribute("data-gate", "partial");
        await gestureUp();
        await expect(factory).toHaveAttribute("data-run", "scroll");
        await expect.poll(async () => (await pose(page)).scroll).toBeLessThan(atGate.scroll - 250);
        await expect.poll(async () => (await pose(page)).position).toBeLessThan(5.2);
        await expect(factory).toHaveAttribute("data-gate", "closed");
        await expect(page.locator('[data-overview="gate"]')).toHaveAttribute(
          "data-reached",
          "false",
        );
        await expect(page.locator("#job-resume")).toContainText("Status: BLOCK");
      } finally {
        await page.close();
      }
    });
  }

  test("crossfades settle to one readable scene either side of each shared port", async ({
    page,
  }) => {
    await page.setViewportSize(samsung.viewport);
    await page.goto("/");
    const opacities = () =>
      page
        .locator("[data-track-stage]")
        .evaluateAll((scenes) => scenes.map((scene) => Number(getComputedStyle(scene).opacity)));
    for (const port of [1, 2, 3, 4, 5, 6]) {
      for (const [i, fraction] of [
        [port - 1, 0.991],
        [port, 0.009],
      ] as const) {
        await scrollChapter(page, i, fraction);
        const expected = factoryChapters.map((_, j) => Number(i === j));
        await expect.poll(opacities).toEqual(expected);
      }
    }
    await scrollChapter(page, 3, 0.991);
    await page.waitForTimeout(300);
    expect(await opacities()).toEqual([0, 0, 0, 1, 0, 0, 0]);
  });

  test("Plan signals follow both ports and the marble rolls by signed rail distance", async ({
    browser,
  }) => {
    const page = await browser.newPage(samsung);
    try {
      await page.goto("/");
      const sample = async (chapter: number, fraction: number) => {
        await scrollChapter(page, chapter, fraction);
        return page.evaluate(() => {
          const marble = document.querySelector<SVGCircleElement>("#factory-marble")!;
          const { x, width } = marble.getBoundingClientRect();
          const stations = ["split", "join"].map((id) => {
            const rect = document.querySelector(`[data-station="${id}"]`)!.getBoundingClientRect();
            return rect.x + rect.width / 2;
          });
          const spin = document.querySelector("#spin")!.getAttribute("transform")!;
          return {
            x: x + width / 2,
            distance: Number(marble.dataset.pathLength),
            roll: (Number(spin.slice(7, -1)) * Math.PI * marble.r.baseVal.value) / 180,
            stations,
            flow: [...document.querySelectorAll(".signal")].map(
              (node) => 1 - Number(node.getAttribute("stroke-dashoffset")),
            ),
          };
        });
      };
      const a = await sample(0, 0.06);
      const b = await sample(0, 0.78);
      expect(b.roll - a.roll).toBeCloseTo(b.distance - a.distance, 1);
      const plan = [];
      for (const f of [0.14, 0.2, 0.37, 0.69, 0.81, 0.87, 0.2, 0.14]) {
        const pose = await sample(1, f);
        const [split, join] = pose.stations;
        const expected = Math.min(1, Math.max(0, (split - pose.x) / (split - join)));
        expect(pose.flow).toHaveLength(4);
        for (const value of pose.flow) expect(value).toBeCloseTo(expected, 3);
        plan.push(pose);
      }
      expect(plan[0].flow[0]).toBe(0);
      expect(plan[5].flow[0]).toBe(1);
      expect(plan[7].flow[0]).toBe(0);
      for (let i = 1; i < plan.length; i++) {
        const [prev, cur] = [plan[i - 1], plan[i]];
        expect(cur.roll - prev.roll).toBeCloseTo(prev.distance - cur.distance, 1);
      }
    } finally {
      await page.close();
    }
  });

  test("the finale connects all seven miniatures without inventing skipped progress", async ({
    browser,
  }) => {
    const page = await browser.newPage(samsung);
    try {
      await page.goto("/#chapter-finale");
      await expect(page.locator("[data-factory]")).toHaveAttribute("data-stage", "finale");
      await expect(page.locator("#chapter-finale:target")).toBeInViewport();
      await expect(page.locator("#factory-marble")).toHaveAttribute("data-position", "6.00000");
      await page.keyboard.press("End");
      await overviewFinished(page);
      const measured = await page.evaluate(() => {
        const rails = [...document.querySelectorAll<SVGPathElement>("[data-map-rail]")];
        const guide = document.querySelector<SVGPathElement>("#rail-finale")!;
        const box = document.querySelector("#factory-track")!.getBoundingClientRect();
        const labels = [...document.querySelectorAll('[data-track-stage="finale"] text')].map(
          (node) => node.getBoundingClientRect(),
        );
        let offset = 0;
        const errors = [];
        for (const rail of rails) {
          const length = rail.getTotalLength();
          for (let i = 0; i <= 20; i++) {
            const at = (length * i) / 20;
            const a = rail.getPointAtLength(at);
            const b = guide.getPointAtLength(offset + at);
            errors.push(Math.hypot(a.x - b.x, a.y - b.y));
          }
          offset += length;
        }
        return {
          order: rails.map((rail) => rail.dataset.mapRail),
          error: Math.max(...errors),
          coverage: offset / guide.getTotalLength(),
          readable: labels.every(
            (r) =>
              r.width > 0 &&
              r.height >= 13 &&
              r.top >= box.top &&
              r.bottom <= box.bottom &&
              r.left >= box.left &&
              r.right <= box.right &&
              !labels.some(
                (q) =>
                  q !== r &&
                  q.left < r.right &&
                  q.right > r.left &&
                  q.top < r.bottom &&
                  q.bottom > r.top,
              ),
          ),
        };
      });
      expect(measured.order).toEqual([
        "launch",
        "plan",
        "review",
        "verify",
        "compare",
        "inspect",
        "gate",
      ]);
      expect(measured.error).toBeLessThan(0.5);
      expect(measured.coverage).toBeGreaterThan(0.75);
      expect(measured.readable).toBe(true);
      await expect(page.locator("#map-count")).toHaveText("0 / 7 viewed");
      for (const name of measured.order) {
        for (const key of ["data-map-stop", "data-map-rail", "data-overview"]) {
          await expect(page.locator(`[${key}="${name}"]`)).toHaveAttribute("data-reached", "false");
        }
      }
      await scrollChapter(page, 4, 0.8);
      await expect(page.locator('[data-map-stop="compare"]')).toHaveAttribute(
        "data-reached",
        "false",
      );
      await expect(page.locator('[data-map-stop="inspect"]')).toHaveAttribute(
        "data-reached",
        "false",
      );
      await page.locator("#replay-sample").click();
      await expect(page.locator("#map-count")).toHaveText("1 / 7 viewed");
      await expect(page.locator('[data-map-rail][data-reached="true"]')).toHaveCount(1);
      await expect(page.locator("[data-factory]")).toHaveAttribute("data-gate", "closed");
    } finally {
      await page.close();
    }
  });

  test("reduced motion also advances four local pointer presses without a reset", async ({
    browser,
  }) => {
    const page = await browser.newPage({ ...samsung, reducedMotion: "reduce" });
    try {
      await page.goto("/#chapter-verify");
      const button = page.locator("#run-verify");
      const top = await page.evaluate(() => scrollY);
      for (const [phase, at] of [
        ["fail", 3.17],
        ["retry", 3.51],
        ["pass", 3.91],
        ["pass", 4],
      ] as const) {
        await button.tap();
        await expect.poll(async () => (await pose(page)).position).toBe(at);
        await expect(page.locator("[data-factory]")).toHaveAttribute("data-verify", phase);
        await expect(page.locator("#run-sample")).toBeFocused();
        await page.waitForTimeout(140);
        const sample = await clearMarble(page);
        expect(sample.position).toBe(at);
        expect(sample.scroll).toBe(top);
      }
      await expect(button).toHaveText("Run the check loop");
      await expect(page.locator("#factory-status")).toContainText("Retry passed.");
    } finally {
      await page.close();
    }
  });

  test("a job aligned for reading keeps its own diagram on tall screens", async ({ browser }) => {
    for (const viewport of [
      samsung.viewport,
      { width: 768, height: 1024 },
      { width: 1440, height: 1200 },
    ]) {
      const page = await browser.newPage({ viewport });
      try {
        await page.goto("/");
        await page.evaluate(() => document.fonts.ready);
        for (const job of ["plan", "review", "verify", "compare", "inspect", "resume"]) {
          const panel = page.locator("#job-" + job);
          await panel.evaluate((node) => node.scrollIntoView({ block: "start" }));
          const heading = panel.getByRole("heading");
          await expect(heading).toBeInViewport({ ratio: 1 });
          // A fast read here can still see the previous diagram mid-scroll.
          await page.waitForTimeout(750);
          const visible = await heading.evaluate((node) => {
            const box = node.getBoundingClientRect();
            return document.elementFromPoint(box.x + 5, box.y + box.height / 2) === node;
          });
          expect(visible, job).toBe(true);
          const stage = job === "inspect" ? "compare" : job === "resume" ? "gate" : job;
          expect((await clearMarble(page)).stage, job + " at " + viewport.width).toBe(stage);
        }
      } finally {
        await page.close();
      }
    }
  });

  test("portrait chapters leave the heading and controls below a compact dock", async ({
    browser,
  }) => {
    for (const viewport of [
      { width: 320, height: 720 },
      { width: 390, height: 844 },
      samsung.viewport,
    ]) {
      const page = await browser.newPage({ ...samsung, viewport });
      try {
        await page.goto("/");
        await page.evaluate(() => document.fonts.ready);
        const bands = new Set<string>();
        const cases = new Set<string>();
        for (const { id, stage } of factoryChapters.slice(1, -1)) {
          await page.locator("#" + id).evaluate((node) => node.scrollIntoView({ block: "start" }));
          await expect(page.locator("[data-factory]")).toHaveAttribute("data-stage", stage);
          const layout = await page.locator("#" + id).evaluate((node) => {
            const heading = node.querySelector("h2")!.getBoundingClientRect();
            const panel = document.querySelector(".console")!;
            const dock = panel.getBoundingClientRect();
            const buttons = [...panel.querySelectorAll("button:not([hidden])")];
            return {
              heading: heading.top >= dock.bottom && heading.bottom < innerHeight,
              fraction: dock.height / innerHeight,
              hasControls:
                buttons.length === 1 &&
                buttons.every((btn) => {
                  const b = btn.getBoundingClientRect();
                  return (
                    b.height >= 44 &&
                    b.width >= 44 &&
                    document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2) === btn
                  );
                }),
              band: getComputedStyle(node).backgroundColor,
              surface: getComputedStyle(panel).backgroundColor,
            };
          });
          expect(layout.heading, id).toBe(true);
          expect(layout.hasControls, id).toBe(true);
          expect(layout.fraction, id).toBeLessThan(0.37);
          if (viewport.width >= 390) expect(layout.fraction, id).toBeLessThan(0.35);
          bands.add(layout.band);
          cases.add(layout.surface);
          await documentFits(page);
        }
        expect(bands.size).toBe(5);
        expect(cases.size).toBe(5);
      } finally {
        await page.close();
      }
    }
  });

  test("landscape keeps the first run and docked controls fully reachable", async ({ browser }) => {
    const page = await browser.newPage({ ...samsung, viewport: { width: 915, height: 412 } });
    try {
      await page.goto("/");
      await page.evaluate(() => document.fonts.ready);
      await expect(page.locator("#run-sample")).toBeInViewport({ ratio: 1 });
      await expect(page.locator("#chapter-launch a.install")).toBeInViewport({ ratio: 1 });
      await scrollChapter(page, 3, 0.3);
      await expect(page.locator("#run-sample")).toBeInViewport({ ratio: 1 });
      await expect(page.locator("#run-verify")).toBeInViewport({ ratio: 1 });
      await documentFits(page);
    } finally {
      await page.close();
    }
  });

  test("all document IDs are unique and #contact targets the footer", async ({ page }) => {
    await page.goto("/#contact");
    const ids = await page.locator("[id]").evaluateAll((nodes) => nodes.map((node) => node.id));
    expect(new Set(ids).size).toBe(ids.length);
    await expect(page.locator("footer#contact:target")).toBeInViewport();
    await overviewFinished(page);
    await expect(page.locator("#map-count")).toHaveText("0 / 7 viewed");
  });

  test("Back from the footer restores the launch diagram and Forward returns to Overview", async ({
    page,
  }) => {
    await page.setViewportSize(samsung.viewport);
    await page.goto("/");
    await page.goto("/#contact");
    await overviewFinished(page);
    await page.goBack();
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
    await expect(page.locator("#factory-marble")).toHaveAttribute("data-position", "0.00000");
    await expect(page.locator("#run-sample")).toHaveText("Run walkthrough");
    await page.goForward();
    await overviewFinished(page);
    await expect(page.locator("#map-count")).toHaveText("1 / 7 viewed");
  });

  test("tall screens leave room to scroll out of the final two previews", async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 1366 });
    for (const [hash, position] of [
      ["job-resume", 5],
      ["chapter-finale", 6],
    ] as const) {
      await page.goto("/#" + hash);
      await page.evaluate(() => document.fonts.ready);
      await expect(page.locator("#" + hash + ":target")).toBeInViewport();
      expect((await clearMarble(page)).position).toBe(position);
      expect(
        await page.evaluate(() => document.documentElement.scrollHeight - innerHeight - scrollY),
      ).toBeGreaterThan(1);
      // The marble can reach its semantic endpoint before the browser's
      // native End animation finishes moving through the passive footer.
      // Do not navigate to the next fragment on that intermediate state.
      const nativeEnd = await page.evaluateHandle(() => {
        let ended = false;
        const finish = () => {
          const root = document.documentElement;
          if (root.scrollHeight - root.clientHeight - scrollY <= 1) ended = true;
        };
        document.addEventListener("scrollend", finish, { passive: true });
        return {
          complete: () => !("onscrollend" in document) || ended,
          dispose: () => document.removeEventListener("scrollend", finish),
        };
      });
      try {
        await page.keyboard.press("End");
        await overviewFinished(page);
        await expect
          .poll(() =>
            page.evaluate(() => {
              const root = document.documentElement;
              return root.scrollHeight - root.clientHeight - scrollY;
            }),
          )
          .toBeLessThanOrEqual(1);
        await expect.poll(() => nativeEnd.evaluate((end) => end.complete())).toBe(true);
      } finally {
        await nativeEnd.evaluate((end) => end.dispose());
        await nativeEnd.dispose();
      }
      await expect(page.locator('[data-overview="verify"]')).toHaveAttribute(
        "data-reached",
        "false",
      );
    }
  });

  test("a real shortcut activation keeps its preview while the previous native key settles", async ({
    browser,
    browserName,
  }) => {
    // Chromium mobile emulation accepts real keyboard input. WebKit's
    // touch-only emulation need not produce a document key scroll.
    for (const profile of [
      { viewport: { width: 1024, height: 1366 } },
      ...(browserName === "chromium" ? [samsung] : []),
      { viewport: { width: 1024, height: 1366 }, reducedMotion: "reduce" as const },
    ]) {
      const page = await browser.newPage(profile);
      try {
        for (const key of ["End", "PageDown"]) {
          await page.goto("/#request-text");
          await page.evaluate(() => document.fonts.ready);
          const button = page.getByRole("button", { name: "Compare", exact: true });
          await button.focus();
          await expect(button).toBeFocused();
          const top = await page.evaluate(() => scrollY);
          const click = await button.evaluateHandle((button) => {
            const sample = { trusted: false, position: "", credits: -1 };
            button.addEventListener(
              "click",
              (event) => {
                sample.trusted = event.isTrusted && !event.defaultPrevented;
                sample.position = document.getElementById("factory-marble")!.dataset.position!;
                sample.credits = document.querySelectorAll(
                  '[data-overview][data-reached="true"]',
                ).length;
              },
              { once: true },
            );
            return sample;
          });
          await page.keyboard.press(key);
          // Observe actual native movement, not an arbitrary time delay or
          // a synthetic scroll. Enter activates the still-focused button.
          await page.waitForFunction((y) => scrollY > y, top);
          await page.keyboard.press("Enter");
          const activated = await click.jsonValue();
          await click.dispose();
          expect(activated.trusted).toBe(true);
          expect(activated.position).toBe("4.00000");
          const samples = await previewFrames(page, "job-compare");
          expect(
            samples.every(
              (sample) =>
                sample.position === 4 && sample.error <= 1 && sample.credits === activated.credits,
            ),
            JSON.stringify(samples),
          ).toBe(true);
          await expect(button).toHaveAttribute("aria-pressed", "true");
          await expect(page.locator("#job-compare-heading")).toBeFocused();
          await expect(page.locator('[data-overview="verify"]')).toHaveAttribute(
            "data-reached",
            "false",
          );
          expect((await clearMarble(page)).position).toBe(4);
        }
      } finally {
        await page.close();
      }
    }
  });

  test("a fragment opened during a native End retains the requested preview", async ({
    browser,
    browserName,
  }) => {
    for (const profile of [
      { viewport: { width: 1024, height: 1366 } },
      ...(browserName === "chromium" ? [samsung] : []),
      { viewport: { width: 1024, height: 1366 }, reducedMotion: "reduce" as const },
    ]) {
      const page = await browser.newPage(profile);
      try {
        for (const [hash, position] of [
          ["job-resume", 5],
          ["chapter-launch", 0],
        ] as const) {
          await page.goto("/#" + hash);
          await page.evaluate(() => document.fonts.ready);
          await expect(page.locator("#factory-marble")).toHaveAttribute(
            "data-position",
            position.toFixed(5),
          );
          // This is a deliberately overlapping native navigation stress case,
          // not a simulated pointer gesture: End and its scroll are genuine.
          const trace = await page.evaluateHandle(() => {
            const sample = { first: "", credits: -1, navigated: false };
            const marble = document.getElementById("factory-marble")!;
            addEventListener(
              "keydown",
              (event) => {
                if (!event.isTrusted || event.key !== "End") return;
                addEventListener(
                  "scroll",
                  () => {
                    sample.credits = document.querySelectorAll(
                      '[data-overview][data-reached="true"]',
                    ).length;
                    const watch = new MutationObserver(() => {
                      sample.first ||= marble.dataset.position!;
                      watch.disconnect();
                    });
                    watch.observe(marble, { attributes: true, attributeFilter: ["data-position"] });
                    location.hash = "chapter-finale";
                    sample.navigated = true;
                  },
                  { once: true },
                );
              },
              { once: true },
            );
            return sample;
          });
          await page.keyboard.press("End");
          await page.waitForFunction(
            () =>
              location.hash === "#chapter-finale" &&
              document.getElementById("factory-marble")!.dataset.position === "6.00000",
          );
          const opened = await trace.jsonValue();
          await trace.dispose();
          expect(opened.navigated).toBe(true);
          expect(opened.first).toBe("6.00000");
          const frames = await previewFrames(page, "chapter-finale");
          expect(
            frames.every(
              (f) => f.position === 6 && f.room > 1 && f.error <= 1 && f.credits === opened.credits,
            ),
            JSON.stringify(frames),
          ).toBe(true);
          await expect(page.locator('[data-overview="verify"]')).toHaveAttribute(
            "data-reached",
            "false",
          );
          expect((await clearMarble(page)).position).toBe(6);
        }
      } finally {
        await page.close();
      }
    }
  });

  test("a new fragment preview wins a late End tail that was already unaligned", async ({
    browser,
    browserName,
  }) => {
    for (const profile of [
      { viewport: { width: 1024, height: 1366 } },
      ...(browserName === "chromium" ? [samsung] : []),
      { viewport: { width: 1024, height: 1366 }, reducedMotion: "reduce" as const },
    ]) {
      const page = await browser.newPage(profile);
      try {
        for (const [hash, position] of [
          ["job-resume", 5],
          ["chapter-launch", 0],
        ] as const) {
          await page.goto("/#" + hash);
          await page.evaluate(() => document.fonts.ready);
          await expect(page.locator("#factory-marble")).toHaveAttribute(
            "data-position",
            position.toFixed(5),
          );
          // Keep the genuine End/first-scroll stimulus of the existing test.
          // Deliberately order actual document scroll commands to reproduce a
          // late tail that has displaced the requested anchor before the
          // controller observes it. This is a controlled interleaving, not
          // a claim to have reproduced the native browser timing.
          const trace = await page.evaluateHandle(() => {
            const sample = { first: "", credits: -1 };
            const marble = document.getElementById("factory-marble")!;
            const root = document.documentElement;
            addEventListener(
              "keydown",
              (event) => {
                if (!event.isTrusted || event.key !== "End") return;
                addEventListener(
                  "scroll",
                  () => {
                    sample.credits = document.querySelectorAll(
                      '[data-overview][data-reached="true"]',
                    ).length;
                    const watch = new MutationObserver(() => {
                      sample.first ||= marble.dataset.position!;
                      watch.disconnect();
                    });
                    watch.observe(marble, { attributes: true, attributeFilter: ["data-position"] });
                    location.hash = "chapter-finale";
                    const bottom = root.scrollHeight - root.clientHeight;
                    window.scrollTo({ top: bottom - 8, behavior: "instant" });
                    requestAnimationFrame(() =>
                      window.scrollTo({ top: bottom, behavior: "instant" }),
                    );
                  },
                  { once: true },
                );
              },
              { once: true },
            );
            return sample;
          });
          await page.keyboard.press("End");
          await page.waitForFunction(
            () =>
              location.hash === "#chapter-finale" &&
              document.getElementById("factory-marble")!.dataset.position === "6.00000",
          );
          const opened = await trace.jsonValue();
          await trace.dispose();
          expect(opened.first).toBe("6.00000");
          const frames = await previewFrames(page, "chapter-finale");
          expect(
            frames.every(
              (f) => f.position === 6 && f.room > 1 && f.error <= 1 && f.credits === opened.credits,
            ),
            JSON.stringify(frames),
          ).toBe(true);
          // A subsequent genuine gesture still owns the document.
          await page.keyboard.press("End");
          await overviewFinished(page);
          await expect(page.locator('[data-overview="verify"]')).toHaveAttribute(
            "data-reached",
            "false",
          );
        }
      } finally {
        await page.close();
      }
    }
  });

  test("history traversal preserves the reader's saved offset, even after recent input", async ({
    browser,
  }) => {
    for (const fallback of [false, true]) {
      const page = await browser.newPage({
        viewport: { width: 1024, height: 1366 },
        reducedMotion: "reduce",
      });
      try {
        if (fallback) {
          // A host without Navigation API evidence keeps native behavior.
          await page.addInitScript(() =>
            Object.defineProperty(window, "navigation", { value: undefined }),
          );
        }
        await page.goto("/#job-resume");
        await page.evaluate(() => document.fonts.ready);
        await expect(page.locator("#factory-marble")).toHaveAttribute("data-position", "5.00000");
        const anchor = await page.evaluate(() => scrollY);
        await page.mouse.wheel(0, 48);
        await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(anchor);
        // Wait for the real reader movement to settle before leaving it.
        await previewFrames(page, "job-resume");
        const saved = await page.evaluate(() => scrollY);
        expect(saved - anchor).toBeGreaterThan(1);
        await page.evaluate(() => (location.hash = "chapter-plan"));
        await expect(page.locator("#factory-marble")).toHaveAttribute("data-position", "1.00000");
        // Browser-native Back can align a fragment or restore a saved reader
        // offset. Model the latter arriving late with a real document scroll
        // after genuine traversal, without assuming Chrome's native choice.
        const restore = await page.evaluateHandle((offset) => {
          const result = { restored: false, wheel: false };
          addEventListener(
            "wheel",
            (event) => {
              result.wheel = event.isTrusted;
            },
            { once: true, passive: true },
          );
          addEventListener(
            "hashchange",
            () => {
              if (location.hash !== "#job-resume") return;
              requestAnimationFrame(() => {
                window.scrollTo({ top: offset, behavior: "instant" });
                result.restored = true;
              });
            },
            { once: true },
          );
          return result;
        }, saved);
        if (fallback) {
          // No explicit navigation-kind evidence: keep the settled legacy path.
          await previewFrames(page, "chapter-plan");
        } else {
          await page.mouse.wheel(0, 24);
          await page.waitForFunction((result) => result.wheel, restore);
        }
        await page.goBack();
        await expect(page).toHaveURL(/#job-resume$/);
        await page.waitForFunction((result) => result.restored, restore);
        await restore.dispose();
        const offsets = await page.evaluate(async () => {
          const frames = [];
          const deadline = performance.now() + 650;
          do {
            await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
            frames.push(scrollY);
          } while (performance.now() < deadline || frames.length < 3);
          return frames;
        });
        expect(
          offsets.every((y) => Math.abs(y - saved) < 2),
          JSON.stringify(offsets),
        ).toBe(true);
      } finally {
        await page.close();
      }
    }
  });

  for (const profile of [
    samsung,
    { viewport: { width: 390, height: 844 } },
    { viewport: { width: 1440, height: 900 } },
  ]) {
    const width = profile.viewport.width;
    test(`Run moves immediately in place and crosses the stage at ${width}`, async ({
      browser,
    }) => {
      const page = await browser.newPage({ ...profile, reducedMotion: "no-preference" });
      try {
        await page.goto("/");
        await page.evaluate(() => document.fonts.ready);
        const first = await clearMarble(page);
        expect(first.position).toBe(0);
        await expect(page.locator("#run-sample")).toBeInViewport({ ratio: 1 });
        await page.locator("#run-sample").click();
        await expect
          .poll(async () => (await pose(page)).x - first.x, { timeout: 600, intervals: [30] })
          .toBeGreaterThan(12);
        const moving = await clearMarble(page);
        expect(moving.scroll).toBe(first.scroll);
        await expect
          .poll(async () => (await pose(page)).x - first.x, { timeout: 2400, intervals: [40] })
          .toBeGreaterThan(first.width * 0.61);
        const right = await clearMarble(page);
        expect(right.scroll).toBe(first.scroll);
        expect(right.distance).toBeGreaterThan(moving.distance);
        await page.locator("#run-sample").click();
        const paused = await pose(page);
        await page.waitForTimeout(250);
        expect((await pose(page)).distance).toBe(paused.distance);
        await page.locator("#run-sample").click();
        await expect.poll(async () => (await pose(page)).distance).toBeGreaterThan(paused.distance);
        const left = await scrollChapter(page, 0, 0.18);
        expect(left.x).toBeLessThan(right.x);
        await page.waitForTimeout(600);
        expect((await pose(page)).position).toBeCloseTo(0.18, 1);
        await expect(page.locator("[data-factory]")).toHaveAttribute("data-verify", "idle");
      } finally {
        await page.close();
      }
    });

    test(`natural scroll scrubs across Plan and back without a Run click at ${width}`, async ({
      browser,
    }) => {
      const page = await browser.newPage(profile);
      try {
        await page.goto("/");
        const samples = [];
        for (const f of [0.15, 0.3, 0.45, 0.6, 0.75, 0.9])
          samples.push(await scrollChapter(page, 0, f));
        for (const [i, sample] of samples.entries())
          if (i) expect(sample.distance).toBeGreaterThan(samples[i - 1].distance);
        const a = await scrollChapter(page, 1, 0.08);
        await scrollChapter(page, 1, 0.67);
        await expect(page.locator("[data-plan-branch][data-lit]")).toHaveCount(4);
        const b = await scrollChapter(page, 1, 0.92);
        expect(a.x - b.x).toBeGreaterThan(a.width * 0.57);
        const back = await scrollChapter(page, 1, 0.08);
        expect(Math.abs(back.x - a.x)).toBeLessThan(4);
        await expect(page.locator("[data-plan-branch][data-lit]")).toHaveCount(0);
        await expect(page.locator("#chapter-plan")).toContainText(
          "evidence, checks, saved results and trace",
        );
        await expect(page.locator('[data-overview="plan"]')).toHaveAttribute(
          "data-reached",
          "false",
        );
        await scrollChapter(page, 1, 0.72);
        await scrollChapter(page, 2, 0.19);
        await scrollChapter(page, 2, 0.75);
        for (const [at, verify] of [
          [0.1, "idle"],
          [0.25, "fail"],
          [0.65, "retry"],
          [0.96, "pass"],
        ] as const) {
          await scrollChapter(page, 3, at);
          await expect(page.locator("[data-factory]")).toHaveAttribute("data-verify", verify);
        }
        await scrollChapter(page, 4, 0.5);
        await expect(page.locator('[data-overview="compare"]')).toHaveAttribute(
          "data-reached",
          "true",
        );
        await expect(page.locator('[data-overview="inspect"]')).toHaveAttribute(
          "data-reached",
          "false",
        );
        await scrollChapter(page, 4, 0.87);
        await expect(page.locator('[data-overview="inspect"]')).toHaveAttribute(
          "data-reached",
          "true",
        );
        await scrollChapter(page, 5, 0.3);
        await scrollChapter(page, 5, 0.7);
        await scrollChapter(page, 6, 0.2);
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        await overviewFinished(page);
        await expect(page.locator('[data-overview][data-reached="true"]')).toHaveCount(7);
      } finally {
        await page.close();
      }
    });
  }

  for (const viewport of factoryWidths) {
    test(`geometry and shared track stay joined at ${viewport.name}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.goto("/");
      await documentFits(page);
      await clearMarble(page);
      await expect(page.getByText("Interactive walkthrough", { exact: true })).toBeVisible();
      await expect(page.getByRole("button", { name: "Run walkthrough" })).toBeVisible();
      for (const { id, heading } of factoryChapters) {
        await expect(page.locator("#" + id).getByRole("heading", { name: heading })).toBeVisible();
      }
      const result = await page.evaluate(() => {
        const legs = [...document.querySelectorAll<SVGPathElement>(".guide path")];
        const start = (path: SVGPathElement) => path.getPointAtLength(0);
        const end = (path: SVGPathElement) => path.getPointAtLength(path.getTotalLength());
        const gap = (a: DOMPoint, b: DOMPoint) => Math.hypot(a.x - b.x, a.y - b.y);
        const branches = [
          ...document.querySelectorAll<SVGPathElement>("[data-plan-branch] path:first-child"),
        ];
        const plan = document.querySelector<SVGPathElement>("#rail-plan")!;
        const mainPoints = Array.from({ length: 501 }, (_, i) =>
          plan.getPointAtLength((plan.getTotalLength() * i) / 500),
        );
        const branchGap = (p: DOMPoint) => Math.min(...mainPoints.map((q) => gap(p, q)));
        const span = branches.map((b) => b.getPointAtLength(b.getTotalLength() / 2).y);
        const route = (name: string) => document.querySelector<SVGPathElement>("#rail-" + name)!;
        const bounds = [...document.querySelectorAll<SVGGraphicsElement>("[data-track-stage]")].map(
          (s) => s.getBBox(),
        );
        const verify = document.querySelector("#job-verify")!.getBoundingClientRect();
        const a = document.querySelector("#job-compare")!.getBoundingClientRect();
        const b = document.querySelector("#job-inspect")!.getBoundingClientRect();
        return {
          count: legs.length,
          length: legs.reduce((s, p) => s + p.getTotalLength(), 0),
          maxGap: Math.max(...legs.slice(1).map((p, i) => gap(start(p), end(legs[i])))),
          inBounds: bounds.every(
            (b) => b.x >= 0 && b.y >= 0 && b.x + b.width <= 520 && b.y + b.height <= 300,
          ),
          legsPainted: legs.every(
            (p) => getComputedStyle(p).fill === "none" && getComputedStyle(p).stroke !== "none",
          ),
          branches: branches.length,
          branchGap: Math.max(...branches.flatMap((b) => [branchGap(start(b)), branchGap(end(b))])),
          spread: Math.max(...span) - Math.min(...span),
          splitGap: gap(start(route("inspect")), end(route("compare"))),
          joinGap: gap(end(route("inspect")), start(route("joined"))),
          checkLoop: route("retry").getBBox().height,
          verifyWidth: verify.width,
          overlap: a.bottom > b.top,
          launch: document.querySelector("#chapter-launch")!.getBoundingClientRect().height,
          finale: document.querySelector("#chapter-finale")!.getBoundingClientRect().height,
        };
      });
      expect(result.count).toBe(13);
      expect(result.maxGap).toBeLessThan(0.1);
      expect(result.length).toBeGreaterThan(3500);
      expect(result.legsPainted).toBe(true);
      expect(result.inBounds).toBe(true);
      expect(result.branches).toBe(4);
      expect(result.branchGap).toBeLessThan(1);
      expect(result.spread).toBeGreaterThan(200);
      expect(result.splitGap + result.joinGap).toBeLessThan(0.1);
      expect(result.checkLoop).toBeGreaterThan(150);
      expect(result.verifyWidth).toBeGreaterThanOrEqual(180);
      expect(result.overlap).toBe(false);
      expect(result.launch).toBeLessThan(420);
      expect(result.finale).toBeLessThan(1050);
      await scrollChapter(page, 1, 0.6);
      const review = page.locator('[data-plan-branch="review"] text');
      await expect(review).toHaveText("Review evidence");
      expect(
        await review.evaluate(
          (node) =>
            node.getBoundingClientRect().width <=
            node.parentElement!.querySelector("rect")!.getBoundingClientRect().width,
        ),
      ).toBe(true);
      await scrollChapter(page, 3, 0.6);
      await scrollChapter(page, 4, 0.48);
      await scrollChapter(page, 5, 0.3);
      await documentFits(page);
    });
  }

  test("a shortcut focuses its example without fabricating a check", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await page.locator('[data-job="verify"]').click();
    await expect(page.locator("#job-verify-heading")).toBeFocused();
    await expect(page.locator("#job-verify-heading")).toBeInViewport();
    await page.waitForTimeout(600);
    expect((await clearMarble(page)).position).toBe(3);
    await expect(page.locator("#verify-status")).toHaveText("Verify idle.");
    await expect(page.locator('[data-overview="review"]')).toHaveAttribute("data-reached", "false");
  });

  test("Continue stops the check loop at the same exit as uninterrupted playback", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await scrollChapter(page, 3, 0.12);
    const factory = page.locator("[data-factory]");
    const runLoop = async (pause: boolean) => {
      await page.locator("#run-verify").click();
      await expect(factory).toHaveAttribute("data-run", "playing");
      if (pause) await pauseAndContinueAtFail(page);
      await expect(factory).toHaveAttribute("data-run", "idle", { timeout: 7000 });
      await expect(factory).toHaveAttribute("data-verify", "pass");
      for (const key of ["compare", "inspect", "gate"]) {
        await expect(page.locator(`[data-overview="${key}"]`)).toHaveAttribute(
          "data-state",
          "pending",
        );
      }
      return (await clearMarble(page)).position;
    };
    const uninterrupted = await runLoop(false);
    expect(uninterrupted).toBe(4);
    expect(await runLoop(true)).toBe(uninterrupted);
  });

  test("a paused walkthrough continues through the barrier and closes it on rewind", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await scrollChapter(page, 0, 0.18);
    await page.locator("#run-sample").click();
    await pauseAndContinueAtFail(page);
    await page.waitForFunction(
      () => document.querySelector<HTMLElement>("[data-factory]")?.dataset.gate === "partial",
      null,
      { timeout: 10000 },
    );
    await overviewFinished(page);
    await expect(page.locator('[data-overview][data-reached="true"]')).toHaveCount(7);
    await rewindFromOverview(page);
    await page.locator("#replay-sample").click();
    await expect(page.locator("[data-factory]")).toHaveAttribute("data-gate", "closed");
    await expect(page.locator('[data-overview="gate"]')).toHaveAttribute("data-state", "pending");
  });

  test("keyboard can launch, retry and replay without an extra release action", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await page.locator("#run-sample").focus();
    await page.keyboard.press("Enter");
    for (const [status, arrival] of [
      ["fail", 3.17],
      ["retry", 3.51],
      ["pass", 3.91],
    ] as const) {
      await page.waitForFunction(
        (phase) => document.querySelector<HTMLElement>("[data-factory]")?.dataset.verify === phase,
        status,
        { timeout: 9000 },
      );
      const sample = await clearMarble(page);
      expect(sample.position).toBe(arrival);
      const stop = await page.locator(`[data-station="${status}"]`).boundingBox();
      expect(Math.abs(stop!.x + stop!.width / 2 - sample.x)).toBeLessThan(1);
      expect(Math.abs(stop!.y + stop!.height / 2 - sample.y)).toBeLessThan(1);
    }
    await expect(page.locator("[data-factory]")).toHaveAttribute("data-stage", "gate", {
      timeout: 7500,
    });
    await expect(page.locator("#run-sample")).toBeFocused();
    await expect(page.locator("#run-sample")).toHaveText("Pause");
    await overviewFinished(page);
    await expect(page.locator("#run-sample")).toBeFocused();
    await expect(page.locator('[data-overview][data-reached="true"]')).toHaveCount(7);
    await expect(page.locator('[data-map-stop][data-reached="true"]')).toHaveCount(7);
    await expect(page.locator("#map-count")).toHaveText("7 / 7 viewed");
    await page.keyboard.press("Enter");
    await expect(page.locator("#factory-marble")).toHaveAttribute("data-stage", "launch");
    await expect(page.locator("[data-factory]")).toHaveAttribute("data-verify", "idle");
    await expect(page.locator("[data-factory]")).toHaveAttribute("data-gate", "closed");
    await expect(page.locator('[data-overview][data-reached="true"]')).toHaveCount(1);
    await expect(page.locator("#factory-status")).toHaveText("Rolling to Plan.");
  });

  for (const phase of ["fail", "retry"]) {
    test(`interrupting ${phase} cancels pending arrivals and rechecking resets downstream`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto("/");
      await scrollChapter(page, 3, 0.12);
      await page.locator("#run-verify").click();
      await expect(page.locator("[data-factory]")).toHaveAttribute("data-verify", phase);
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await overviewFinished(page);
      await expect(page.locator("[data-factory]")).toHaveAttribute("data-verify", "canceled");
      await expect(page.locator('[data-overview="verify"]')).toHaveAttribute(
        "data-state",
        "skipped",
      );
      await expect(page.locator('[data-overview="verify"] span')).toHaveText("Skipped");
      await scrollChapter(page, 3, 0.12);
      await page.locator("#run-verify").focus();
      await page.keyboard.press("Enter");
      await expect(page.locator("[data-factory]")).toHaveAttribute("data-gate", "closed");
      await expect(page.locator('[data-overview="gate"]')).toHaveAttribute("data-state", "pending");
      await expect(page.locator("[data-factory]")).toHaveAttribute("data-verify", "idle");
      await expect(page.locator("#verify-status")).toContainText("Retry passed.", {
        timeout: 6000,
      });
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await overviewFinished(page);
      await expect(page.locator('[data-overview="verify"]')).toHaveAttribute(
        "data-reached",
        "true",
      );
      await page.locator("#replay-sample").click();
      await expect(page.locator("#run-sample")).toBeFocused();
      await expect(page.locator("[data-factory]")).toHaveAttribute("data-verify", "idle");
      await expect(page.locator('[data-overview="verify"]')).toHaveAttribute(
        "data-reached",
        "false",
      );
      await expect(page.locator("[data-factory]")).toHaveAttribute("data-gate", "closed");
      await expect(page.locator("#factory-marble")).toHaveAttribute("data-stage", "launch");
    });
  }

  test("rapid check restart, motion preference and scroll interrupt the same run", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await scrollChapter(page, 3, 0.12);
    await page.locator("#run-verify").click();
    await expect(page.locator("[data-factory]")).toHaveAttribute("data-verify", "fail");
    await page.locator("#run-verify").click();
    await expect(page.locator("[data-factory]")).toHaveAttribute("data-verify", "idle");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(page.locator("#run-sample")).toHaveText("Next step");
    const frozen = await clearMarble(page);
    await page.waitForTimeout(650);
    expect((await clearMarble(page)).distance).toBe(frozen.distance);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await expect(page.locator("#run-sample")).toHaveText("Continue");
    await page.locator("#run-sample").click();
    await expect.poll(async () => (await pose(page)).distance).toBeGreaterThan(frozen.distance);
    await scrollChapter(page, 1, 0.4);
    await page.waitForTimeout(700);
    await expect(page.locator("[data-factory]")).toHaveAttribute("data-verify", "idle");
    await expect(page.locator("[data-factory]")).toHaveAttribute("data-gate", "closed");
    await expect(page.locator("#factory-marble")).toHaveAttribute("data-stage", "plan");
    await expect(page.locator('[data-overview="verify"]')).toHaveAttribute("data-reached", "false");
  });

  test("jumping to the end and resizing keeps Overview without awarding skipped stages", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await overviewFinished(page);
    for (const height of [740, 915, 800]) {
      await page.setViewportSize({ width: 412, height });
      await overviewFinished(page);
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await overviewFinished(page);
    for (const key of ["plan", "review", "verify", "compare", "inspect", "gate"]) {
      await expect(page.locator(`[data-overview="${key}"]`)).toHaveAttribute(
        "data-reached",
        "false",
      );
    }
    await rewindFromOverview(page);
    await expect(page.locator('[data-overview][data-state="skipped"]')).toHaveCount(6);
    await page.locator("#replay-sample").click();
    await page.setViewportSize({ width: 390, height: 844 });
    await clearMarble(page);
    await expect(page.locator("[data-factory]")).toHaveAttribute("data-gate", "closed");
  });

  test("reduced motion presents static diagrams and explicit single steps through the loop and gate", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await page.evaluate(() => window.scrollTo(0, 100));
    await page.waitForTimeout(250);
    expect((await pose(page)).position).toBe(0);
    for (const step of [1, 2, 3, 3.17, 3.51, 3.91, 4, 4.4, 4.71, 5, 5.55, 6, 7]) {
      await page.locator("#run-sample").click();
      await page.waitForTimeout(80);
      expect((await clearMarble(page)).position).toBe(step);
    }
    await overviewFinished(page);
    await expect(page.locator("#map-count")).toHaveText("7 / 7 viewed");
    await rewindFromOverview(page);
    await expect(page.locator("#job-verify")).toContainText("Status: INCOMPLETE");
    await expect(page.locator("#job-resume")).toContainText("Status: BLOCK");
    await page.locator("#replay-sample").click();
    await expect(page.locator("[data-factory]")).toHaveAttribute("data-verify", "idle");
    await expect(page.locator("[data-factory]")).toHaveAttribute("data-gate", "closed");
    await documentFits(page);
  });

  for (const width of [390, 1440]) {
    test(`shared navigation and fonts persist across catalog tabs at ${width}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/");
      const shell = () =>
        page.evaluate(() => {
          const nav = document.querySelector("nav")!;
          const brand = nav.querySelector(".brand")!;
          const style = getComputedStyle(nav);
          return [
            nav.getBoundingClientRect().height,
            style.fontFamily,
            style.borderColor,
            getComputedStyle(brand).fontWeight,
            getComputedStyle(document.body).backgroundColor,
            getComputedStyle(document.querySelector("h1")!).fontFamily,
            getComputedStyle(nav.querySelector('a[href="/plugin"]')!).borderRadius,
          ];
        });
      await page.evaluate(() => document.fonts.ready);
      const before = await shell();
      for (const path of ["/skills", "/guide", "/path", "/docs", "/plugin", "/"]) {
        await page.locator(`nav[aria-label="Main"] a[href="${path}"]`).click();
        await expect(page.locator('nav [aria-current="page"]')).toHaveAttribute("href", path);
        await page.evaluate(() => document.fonts.ready);
        expect(await shell()).toEqual(before);
        await noNavOverlap(page);
        await documentFits(page);
      }
    });
  }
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
          const chapter = node.closest(".instrument, .chapter") ?? document.body;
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
            getComputedStyle(node.closest(".instrument, .chapter") ?? document.body)
              .backgroundColor,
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
});

test("Factory model-free intent controls use real desktop and mobile gestures", () => {
  execFileSync(process.execPath, ["--test", "examples/factory-intent-controls/browser.test.mjs"], {
    stdio: "inherit",
    timeout: 90_000,
  });
});
