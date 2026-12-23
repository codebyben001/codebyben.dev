import { createHash } from "node:crypto";
import { chmodSync, copyFileSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { expect, test, type Page } from "@playwright/test";

const repoRoot = process.cwd();
const viewerSource = join(repoRoot, "product", "codebyben", "assets", "review.html");
const viewports = [
  { name: "narrow", width: 360, height: 800 },
  { name: "desktop", width: 1280, height: 800 },
] as const;

type ReviewRecord = {
  version: 1;
  job: "review";
  source: "supplied";
  scope: string;
  revision: string;
  outcome: "REPORTED" | "INCOMPLETE" | "BLOCK";
  summary: string;
  evidence: {
    id: string;
    kind: "observed" | "inferred" | "proposed";
    locator: string;
    observation: string;
  }[];
  gaps: string[];
  next: string;
  details: {
    base: string;
    head: string;
    files: {
      path: string;
      status: string;
      hunks: { id: string; header: string; lines: string[] }[];
    }[];
    findings: {
      id: string;
      hunk: string;
      severity: "high" | "medium" | "low";
      claim: string;
      impact: string;
      test: string;
      control: string;
      evidenceIds: string[];
    }[];
    flow: { from: string; to: string; hunk: string; kind: "observed" | "inferred" }[];
  };
};

function firstReview(): ReviewRecord {
  return {
    version: 1,
    job: "review",
    source: "supplied",
    scope: "required-email.diff",
    revision: "bbb222",
    outcome: "REPORTED",
    summary: "Making email required rejects a previously accepted caller input.",
    evidence: [
      {
        id: "e1",
        kind: "observed",
        locator: "src/user.ts",
        observation: "The email field is now required.",
      },
      {
        id: "e2",
        kind: "proposed",
        locator: "src/create-user.test.ts",
        observation: "Add a missing-field test and a valid-field test.",
      },
    ],
    gaps: [],
    next: "A person reviews the findings.",
    details: {
      base: "aaa111",
      head: "bbb222",
      files: [
        {
          path: "src/user.ts",
          status: " M",
          hunks: [
            {
              id: "h1",
              header: "@@ -1,4 +1,4 @@",
              lines: [
                " export type User = {",
                "   name: string;",
                "-  email?: string;",
                "+  email: string;",
                " };",
                "+export const long = '" + "x".repeat(180) + "';",
              ],
            },
          ],
        },
      ],
      findings: [
        {
          id: "f1",
          hunk: "h1",
          severity: "high",
          claim: "email became required",
          impact: 'createUser({ name: "Ada" }) in src/create-user.ts now fails.',
          test: "Add a missing-field test and a valid-field test.",
          control: "Keep optional email accepted.",
          evidenceIds: ["e1", "e2"],
        },
      ],
      flow: [
        {
          from: "src/create-user.ts",
          to: "src/user.ts",
          hunk: "h1",
          kind: "inferred",
        },
      ],
    },
  };
}

function secondReview(): ReviewRecord {
  return {
    version: 1,
    job: "review",
    source: "supplied",
    scope: "format.diff",
    revision: "ccc333",
    outcome: "REPORTED",
    summary: "The formatting-only change does not invent a defect.",
    evidence: [
      {
        id: "e1",
        kind: "observed",
        locator: "src/user.ts",
        observation: "Only spacing changed.",
      },
    ],
    gaps: ["Formatting-only coverage."],
    next: "A person reviews the findings.",
    details: {
      base: "unknown",
      head: "ccc333",
      files: [
        {
          path: "src/user.ts",
          status: " M",
          hunks: [
            {
              id: "h1",
              header: "@@ -1,4 +1,4 @@",
              lines: [
                " export type User = {",
                "-  name: string;",
                "+  name:  string;",
                "   email?: string;",
                " };",
              ],
            },
          ],
        },
      ],
      findings: [],
      flow: [],
    },
  };
}

function workspace() {
  const dir = mkdtempSync(join(tmpdir(), "codebyben-local-review-"));
  const html = join(dir, "review.html");
  copyFileSync(viewerSource, html);
  return { dir, html, url: pathToFileURL(html).href };
}

function writeJson(dir: string, name: string, value: unknown) {
  const path = join(dir, name);
  writeFileSync(path, JSON.stringify(value, null, 2));
  return path;
}

async function openViewer(page: Page, url: string) {
  const requests: string[] = [];
  page.on("request", (request) => {
    const target = request.url();
    if (/^https?:/i.test(target)) requests.push(target);
  });
  await page.addInitScript(() => {
    (window as Window & { __fromData?: boolean }).__fromData = false;
  });
  await page.goto(url);
  return requests;
}

async function chooseFile(page: Page, path: string) {
  await page.locator("#picker").setInputFiles(path);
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

test.describe("local review viewer", () => {
  for (const viewport of viewports) {
    test(`${viewport.name} file URL review flow`, async ({ page }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      const space = workspace();
      const first = writeJson(space.dir, "review.json", firstReview());
      const second = writeJson(space.dir, "review-b.json", secondReview());
      const requests = await openViewer(page, space.url);

      await expect(page.getByText("Choose review.json").first()).toBeVisible();
      await expect(page.locator("#blank")).toBeVisible();
      await expect(page.getByText("email became required")).toHaveCount(0);
      await expect(page.locator("#summary")).toBeHidden();

      await chooseFile(page, first);
      await expect(page.getByText("Making email required")).toBeVisible();
      await expect(page.getByText("Scope:")).toBeVisible();
      await expect(page.getByText("aaa111 → bbb222")).toBeVisible();
      await expect(page.getByText("REPORTED")).toBeVisible();
      await expect(page.getByText("src/user.ts (1)")).toBeVisible();
      await expect(page.getByText("Addition").first()).toBeVisible();
      await expect(page.getByText("Deletion").first()).toBeVisible();
      await expect(page.getByText("email became required")).toBeVisible();
      await expect(page.getByText("Add a missing-field test").first()).toBeVisible();

      await page.getByRole("button", { name: /f1 high/ }).click();
      await expect(page.locator("#hunk")).toContainText("email: string");
      await page.getByRole("button", { name: "Flow" }).click();
      await expect(page.getByText(/Inferred:/)).toBeVisible();
      await page.getByRole("button", { name: "Review", exact: true }).click();

      if (viewport.width <= 760) {
        await page.getByRole("button", { name: "src/user.ts (1)" }).click();
        await expect(page.locator("#back")).toBeVisible();
        await page.locator("#back").click();
      }

      await page.locator("#note").fill("Keep a missing-field test.");
      const downloadPromise = page.waitForEvent("download");
      await page.getByRole("button", { name: "Export notes" }).click();
      const download = await downloadPromise;
      expect(download.suggestedFilename()).toBe("notes.json");
      const exportedPath = join(space.dir, "notes.json");
      await download.saveAs(exportedPath);
      const exported = JSON.parse(readFileSync(exportedPath, "utf8")) as {
        version: number;
        scope: string;
        base: string;
        head: string;
        notes: { path: string; hunk: string; header: string; text: string }[];
      };
      expect(exported).toMatchObject({
        version: 1,
        scope: "required-email.diff",
        base: "aaa111",
        head: "bbb222",
      });
      expect(exported.notes[0]?.text).toBe("Keep a missing-field test.");
      expect(JSON.stringify(exported)).not.toMatch(/<script|onerror=/i);

      page.once("dialog", (dialog) => dialog.accept());
      await chooseFile(page, second);
      await expect(page.getByText("formatting-only change")).toBeVisible();
      await expect(page.getByText("email became required")).toHaveCount(0);
      await expect(page.getByText("ccc333")).toBeVisible();

      await page.keyboard.press("Tab");
      const reached = await page.evaluate(() => {
        const active = document.activeElement;
        return Boolean(active && active !== document.body);
      });
      expect(reached).toBe(true);
      await expect(page.locator("#picker")).toBeVisible();
      await page.locator("#picker").focus();
      await expect(page.locator("#picker")).toBeFocused();

      await documentFits(page);
      expect(requests).toEqual([]);
      expect(
        await page.evaluate(() => (window as Window & { __fromData?: boolean }).__fromData),
      ).toBe(false);
      expect(await page.locator("script").count()).toBe(1);
    });
  }

  test("rejects invalid reviews and keeps the last valid display", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const space = workspace();
    const valid = writeJson(space.dir, "review.json", firstReview());
    const requests = await openViewer(page, space.url);
    await chooseFile(page, valid);
    await expect(page.getByText("email became required")).toBeVisible();

    const broken = firstReview();
    broken.details.findings[0].hunk = "h9";
    await chooseFile(page, writeJson(space.dir, "broken.json", broken));
    await expect(page.locator("#error")).toContainText("Broken links.");
    await expect(page.getByText("email became required")).toBeVisible();

    const duplicate = firstReview();
    duplicate.details.files[0].hunks.push({
      id: "h1",
      header: "@@ -8,1 +8,1 @@",
      lines: ["-old", "+new"],
    });
    await chooseFile(page, writeJson(space.dir, "duplicate.json", duplicate));
    await expect(page.locator("#error")).toContainText("Duplicate ids.");
    await expect(page.getByText("email became required")).toBeVisible();

    const unknown = { ...firstReview(), version: 2 };
    await chooseFile(page, writeJson(space.dir, "unknown.json", unknown));
    await expect(page.locator("#error")).toContainText("Unknown schema.");
    await expect(page.getByText("email became required")).toBeVisible();

    const hostile = firstReview();
    hostile.details.findings[0].claim =
      '<img src=x onerror="window.__fromData=true"><script>window.__fromData=true</script>';
    hostile.summary = "<script>window.__fromData=true</script>";
    await chooseFile(page, writeJson(space.dir, "hostile.json", hostile));
    await expect(page.locator("#status")).toHaveText("<script>window.__fromData=true</script>");
    await expect(page.locator("img")).toHaveCount(0);
    expect(
      await page.evaluate(() => (window as Window & { __fromData?: boolean }).__fromData),
    ).toBe(false);

    const oversize = join(space.dir, "oversize.json");
    writeFileSync(oversize, "x".repeat(5 * 1024 * 1024 + 1));
    await chooseFile(page, oversize);
    await expect(page.locator("#error")).toContainText("5 MiB");
    await expect(page.locator("#status")).toHaveText("<script>window.__fromData=true</script>");

    const locked = writeJson(space.dir, "locked.json", secondReview());
    chmodSync(locked, 0);
    try {
      await chooseFile(page, locked);
      await expect(page.locator("#error")).toContainText(/could not be read|Unknown schema|File/i);
    } catch {
      await page.evaluate(() => {
        const input = document.getElementById("picker") as HTMLInputElement;
        const file = new File(["{}"], "locked.json", { type: "application/json" });
        Object.defineProperty(file, "text", {
          value: () => Promise.reject(new DOMException("denied", "NotReadableError")),
        });
        const transfer = new DataTransfer();
        transfer.items.add(file);
        input.files = transfer.files;
        input.dispatchEvent(new Event("change"));
      });
      await expect(page.locator("#error")).toContainText("File could not be read.");
    }
    chmodSync(locked, 0o644);

    expect(requests).toEqual([]);
    await documentFits(page);
  });

  test("copied viewer matches the installed asset", async () => {
    const source = readFileSync(viewerSource);
    const space = workspace();
    const copied = readFileSync(space.html);
    expect(createHash("sha256").update(copied).digest("hex")).toBe(
      createHash("sha256").update(source).digest("hex"),
    );
    const html = source.toString("utf8");
    expect(html.includes("Choose review.json")).toBe(true);
    expect(html.includes("innerHTML")).toBe(false);
    expect(/\bapprove\b/i.test(html)).toBe(false);
  });

  test("new breaking diff renders in the local viewer and text fallback", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const source = join(
      repoRoot,
      "tests",
      "product",
      "workspaces",
      "review-breaking",
      "review.json",
    );
    const space = workspace();
    const copied = join(space.dir, "review.json");
    copyFileSync(source, copied);
    const requests = await openViewer(page, space.url);
    await chooseFile(page, copied);
    await expect(page.locator("#status")).toContainText("optional field phone required");
    await expect(page.getByRole("button", { name: /f1 high/ })).toBeVisible();
    await expect(page.getByText("src/create-profile.ts").first()).toBeVisible();
    await expect(page.getByText("REPORTED")).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    expect(requests).toEqual([]);
    await documentFits(page);

    const text = readFileSync(source, "utf8");
    expect(text).toContain("phone");
    expect(text).toContain("src/create-profile.ts");
    expect(text).toContain("A person reviews the findings.");
    expect(text).toContain('"gaps": []');
  });
});
