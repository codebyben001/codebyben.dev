import { execFileSync } from "node:child_process";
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
    theme?: "system" | "light" | "dark";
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
              header: "@@ -1,4 +1,5 @@",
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

function labeledReview(header: string, summary: string, theme?: "light" | "dark"): ReviewRecord {
  const record: ReviewRecord = {
    version: 1,
    job: "review",
    source: "supplied",
    scope: "same-labels.diff",
    revision: "aaa111",
    outcome: "REPORTED",
    summary,
    evidence: [
      {
        id: "e1",
        kind: "observed",
        locator: "a.ts",
        observation: "The same labels point at a different hunk header.",
      },
    ],
    gaps: [],
    next: "A person reviews the findings.",
    details: {
      base: "aaa111",
      head: "aaa111",
      files: [
        {
          path: "a.ts",
          status: " M",
          hunks: [
            {
              id: "h1",
              header,
              lines: ["-old", "+new"],
            },
          ],
        },
      ],
      findings: [],
      flow: [],
    },
  };
  if (theme) record.details.theme = theme;
  return record;
}

function emptyReview(): ReviewRecord {
  return {
    version: 1,
    job: "review",
    source: "supplied",
    scope: "empty.diff",
    revision: "ddd444",
    outcome: "INCOMPLETE",
    summary: "The empty review has no files.",
    evidence: [],
    gaps: ["No files were supplied."],
    next: "Paste a unified diff or select the change.",
    details: {
      base: "unknown",
      head: "ddd444",
      files: [],
      findings: [],
      flow: [],
    },
  };
}

function laterHunkReview(): ReviewRecord {
  return {
    version: 1,
    job: "review",
    source: "supplied",
    scope: "later-hunk.diff",
    revision: "eee555",
    outcome: "REPORTED",
    summary: "The later hunk stays reachable from the file list.",
    evidence: [
      {
        id: "e1",
        kind: "observed",
        locator: "a.ts",
        observation: "Two hunks were supplied.",
      },
    ],
    gaps: [],
    next: "A person reviews the findings.",
    details: {
      base: "ddd444",
      head: "eee555",
      files: [
        {
          path: "a.ts",
          status: " M",
          hunks: [
            {
              id: "h1",
              header: "@@ -1,1 +1,1 @@",
              lines: ["-first", "+one"],
            },
            {
              id: "h2",
              header: "@@ -40,1 +40,1 @@",
              lines: ["-later", "+two"],
            },
          ],
        },
      ],
      findings: [
        {
          id: "f1",
          hunk: "h1",
          severity: "low",
          claim: "The first hunk changed.",
          impact: "Only the first hunk has a finding.",
          test: "Keep the later hunk reachable.",
          control: "Leave the later hunk unchanged.",
          evidenceIds: ["e1"],
        },
      ],
      flow: [
        {
          from: "a.ts",
          to: "a.ts",
          hunk: "h1",
          kind: "observed",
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

      await chooseFile(page, second);
      await expect(page.getByRole("button", { name: "Discard" })).toBeVisible();
      await page.getByRole("button", { name: "Discard" }).click();
      await expect(page.getByText("formatting-only change")).toBeVisible();
      await expect(page.locator("#note")).toHaveValue("");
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

    const sourced = firstReview();
    (sourced.evidence[0] as { sourceId?: string }).sourceId = "run-review";
    sourced.summary = "Schema-compatible sourceId stays accepted.";
    await chooseFile(page, writeJson(space.dir, "source-id.json", sourced));
    await expect(page.getByText("Schema-compatible sourceId stays accepted.")).toBeVisible();

    const blankSource = firstReview();
    (blankSource.evidence[0] as { sourceId?: string }).sourceId = "   ";
    blankSource.summary = "Whitespace-only sourceId must fail closed.";
    await chooseFile(page, writeJson(space.dir, "blank-source-id.json", blankSource));
    await expect(page.locator("#error")).toContainText("Unknown schema.");
    await expect(page.getByText("Schema-compatible sourceId stays accepted.")).toBeVisible();

    const extraEvidence = firstReview();
    (extraEvidence.evidence[0] as { extra?: boolean }).extra = true;
    extraEvidence.summary = "Unknown evidence keys must fail closed.";
    await chooseFile(page, writeJson(space.dir, "extra-evidence.json", extraEvidence));
    await expect(page.locator("#error")).toContainText("Unknown schema.");
    await expect(page.getByText("Schema-compatible sourceId stays accepted.")).toBeVisible();

    const crlfLine = firstReview();
    crlfLine.details.files[0].hunks[0].lines[0] = `${crlfLine.details.files[0].hunks[0].lines[0]}\n+injected`;
    crlfLine.summary = "CRLF hunk lines must fail closed.";
    await chooseFile(page, writeJson(space.dir, "crlf-line.json", crlfLine));
    await expect(page.locator("#error")).toContainText("Unknown schema.");
    await expect(page.getByText("Schema-compatible sourceId stays accepted.")).toBeVisible();

    const crlfHeader = firstReview();
    crlfHeader.details.files[0].hunks[0].header = `${crlfHeader.details.files[0].hunks[0].header}\r`;
    crlfHeader.summary = "CRLF hunk headers must fail closed.";
    await chooseFile(page, writeJson(space.dir, "crlf-header.json", crlfHeader));
    await expect(page.locator("#error")).toContainText(/Unknown schema|Malformed ranges/);
    await expect(page.getByText("Schema-compatible sourceId stays accepted.")).toBeVisible();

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

  for (const viewport of viewports) {
    test(`${viewport.name} isolates notes, hunks, and extracted ZIP loads`, async ({ page }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      const exportRoot = mkdtempSync(join(tmpdir(), "codebyben-export-"));
      const exported = join(exportRoot, "out");
      execFileSync(process.execPath, [
        join(repoRoot, "scripts", "export-skill.mjs"),
        "--out",
        exported,
      ]);
      const unzipped = mkdtempSync(join(tmpdir(), "codebyben-unzip-"));
      execFileSync("unzip", ["-q", join(exported, "codebyben.zip"), "-d", unzipped]);
      const html = join(unzipped, "codebyben", "assets", "review.html");
      const space = {
        dir: unzipped,
        html,
        url: pathToFileURL(html).href,
      };
      const first = writeJson(
        space.dir,
        "first.json",
        labeledReview("@@ -1,1 +1,1 @@", "The first labeled review is open.", "light"),
      );
      const second = writeJson(
        space.dir,
        "second.json",
        labeledReview("@@ -90 +90 @@", "The second labeled review uses a new header.", "dark"),
      );
      const empty = writeJson(space.dir, "empty.json", emptyReview());
      const later = writeJson(space.dir, "later.json", laterHunkReview());
      const requests = await openViewer(page, space.url);
      expect(space.url.startsWith("file:")).toBe(true);

      await chooseFile(page, first);
      await expect(page.getByText("The first labeled review is open.")).toBeVisible();
      await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
      await page.locator("#note").fill("Keep this note on the first header.");

      await chooseFile(page, second);
      await expect(page.getByRole("button", { name: "Cancel" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Discard" })).toBeVisible();
      await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
      await page.getByRole("button", { name: "Cancel" }).click();
      await expect(page.getByText("The first labeled review is open.")).toBeVisible();
      await expect(page.locator("#note")).toHaveValue("Keep this note on the first header.");
      await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
      await expect(page.locator("#hunk-header")).toContainText("@@ -1,1 +1,1 @@");

      await chooseFile(page, second);
      await page.getByRole("button", { name: "Discard" }).click();
      await expect(page.getByText("The second labeled review uses a new header.")).toBeVisible();
      await expect(page.locator("#hunk-header")).toContainText("a.ts @@ -90 +90 @@");
      await expect(page.locator("#note")).toHaveValue("");
      await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
      await page.locator("#note").fill("This belongs to the second header.");
      const downloadPromise = page.waitForEvent("download");
      await page.getByRole("button", { name: "Export notes" }).click();
      const download = await downloadPromise;
      const exportedPath = join(space.dir, "notes.json");
      await download.saveAs(exportedPath);
      const exportedNotes = JSON.parse(readFileSync(exportedPath, "utf8")) as {
        scope: string;
        notes: { path: string; hunk: string; header: string; text: string }[];
      };
      expect(exportedNotes.scope).toBe("same-labels.diff");
      expect(exportedNotes.notes).toEqual([
        {
          path: "a.ts",
          hunk: "h1",
          header: "@@ -90 +90 @@",
          text: "This belongs to the second header.",
        },
      ]);

      await chooseFile(page, empty);
      await page.getByRole("button", { name: "Discard" }).click();
      await expect(page.getByText("The empty review has no files.")).toBeVisible();
      await expect(page.locator("#note")).toHaveValue("");
      await expect(page.getByRole("button", { name: "Export notes" })).toBeEnabled();

      await chooseFile(page, later);
      await expect(page.getByText("The later hunk stays reachable")).toBeVisible();
      const laterHunk = page.getByRole("button", { name: "h2 @@ -40,1 +40,1 @@" });
      await laterHunk.focus();
      await expect(laterHunk).toBeFocused();
      await laterHunk.press("Enter");
      await expect(page.locator("#hunk")).toContainText("two");
      await expect(page.locator("#hunk-header")).toContainText("@@ -40,1 +40,1 @@");

      const oversize = join(space.dir, "oversize.json");
      writeFileSync(oversize, "x".repeat(5 * 1024 * 1024 + 1));
      await chooseFile(page, oversize);
      await expect(page.locator("#error")).toContainText("5 MiB");
      await expect(page.getByText("The later hunk stays reachable")).toBeVisible();

      const hostile = laterHunkReview();
      hostile.summary = "<script>window.__fromData=true</script>";
      hostile.details.findings[0].claim =
        '<img src=x onerror="window.__fromData=true"><script>window.__fromData=true</script>';
      await chooseFile(page, writeJson(space.dir, "hostile.json", hostile));
      await expect(page.locator("#status")).toHaveText("<script>window.__fromData=true</script>");
      await expect(page.locator("img")).toHaveCount(0);
      expect(
        await page.evaluate(() => (window as Window & { __fromData?: boolean }).__fromData),
      ).toBe(false);

      await documentFits(page);
      expect(requests).toEqual([]);
    });
  }

  test("stale async reads and invalid pending files keep the open review", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const space = workspace();
    const requests = await openViewer(page, space.url);
    await chooseFile(
      page,
      writeJson(space.dir, "open.json", labeledReview("@@ -1,1 +1,1 @@", "The open review stays.")),
    );
    await expect(page.getByText("The open review stays.")).toBeVisible();
    await page.locator("#note").fill("Do not move this note.");

    const drive = labeledReview("@@ -1,1 +1,1 @@", "Drive path must be rejected.");
    drive.details.files[0].path = "C:\\a.ts";
    await chooseFile(page, writeJson(space.dir, "drive.json", drive));
    await expect(page.locator("#error")).toContainText("Relative paths required.");
    await expect(page.getByText("The open review stays.")).toBeVisible();
    await expect(page.locator("#note")).toHaveValue("Do not move this note.");
    await expect(page.getByRole("button", { name: "Discard" })).toHaveCount(0);

    const unc = labeledReview("@@ -1,1 +1,1 @@", "UNC path must be rejected.");
    unc.details.files[0].path = "\\\\server\\share\\a.ts";
    await chooseFile(page, writeJson(space.dir, "unc.json", unc));
    await expect(page.locator("#error")).toContainText("Relative paths required.");
    await expect(page.getByText("The open review stays.")).toBeVisible();

    const traversal = labeledReview("@@ -1,1 +1,1 @@", "Traversal must be rejected.");
    traversal.details.files[0].path = "src/../a.ts";
    await chooseFile(page, writeJson(space.dir, "traversal.json", traversal));
    await expect(page.locator("#error")).toContainText("Relative paths required.");

    const malformed = labeledReview("not a hunk", "Malformed ranges must be rejected.");
    await chooseFile(page, writeJson(space.dir, "malformed.json", malformed));
    await expect(page.locator("#error")).toContainText("Malformed ranges.");
    await expect(page.getByText("The open review stays.")).toBeVisible();

    const mismatched = labeledReview(
      "@@ -1,999 +1,999 @@",
      "Mismatched hunk counts must be rejected.",
    );
    mismatched.details.files[0].hunks[0].lines = [" keep", "-old", "+new"];
    await chooseFile(page, writeJson(space.dir, "mismatched.json", mismatched));
    await expect(page.locator("#error")).toContainText("Malformed ranges.");
    await expect(page.getByText("The open review stays.")).toBeVisible();

    const newline = labeledReview("@@ -1,1 +1,1 @@", "A missing newline marker is accepted.");
    newline.details.files[0].hunks[0].lines = ["-old", "+new", "\\ No newline at end of file"];
    await chooseFile(page, writeJson(space.dir, "newline.json", newline));
    await expect(page.getByRole("button", { name: "Discard" })).toBeVisible();
    await page.getByRole("button", { name: "Discard" }).click();
    await expect(page.getByText("A missing newline marker is accepted.")).toBeVisible();
    await expect(page.getByText("No newline", { exact: true })).toBeVisible();
    await expect(page.locator("#note")).toHaveValue("");

    await page.evaluate(async () => {
      const first = {
        version: 1,
        job: "review",
        source: "supplied",
        scope: "slow.diff",
        revision: "slow",
        outcome: "REPORTED",
        summary: "The slow review must not win.",
        evidence: [],
        gaps: [],
        next: "A person reviews the findings.",
        details: {
          base: "slow",
          head: "slow",
          files: [
            {
              path: "slow.ts",
              status: " M",
              hunks: [{ id: "h1", header: "@@ -1,1 +1,1 @@", lines: ["-a", "+b"] }],
            },
          ],
          findings: [],
          flow: [],
        },
      };
      const second = {
        ...first,
        scope: "fast.diff",
        revision: "fast",
        summary: "The later review wins.",
        details: {
          ...first.details,
          base: "fast",
          head: "fast",
          files: [
            {
              path: "fast.ts",
              status: " M",
              hunks: [{ id: "h1", header: "@@ -2,1 +2,1 @@", lines: ["-c", "+d"] }],
            },
          ],
        },
      };
      const input = document.getElementById("picker") as HTMLInputElement;
      const slow = new File([JSON.stringify(first)], "slow.json", { type: "application/json" });
      Object.defineProperty(slow, "text", {
        value: () =>
          new Promise((resolve) => {
            setTimeout(() => resolve(JSON.stringify(first)), 400);
          }),
      });
      const fast = new File([JSON.stringify(second)], "fast.json", { type: "application/json" });
      const slowTransfer = new DataTransfer();
      slowTransfer.items.add(slow);
      input.files = slowTransfer.files;
      input.dispatchEvent(new Event("change"));
      const fastTransfer = new DataTransfer();
      fastTransfer.items.add(fast);
      input.files = fastTransfer.files;
      input.dispatchEvent(new Event("change"));
    });
    await expect(page.getByText("The later review wins.")).toBeVisible();
    await page.waitForTimeout(500);
    await expect(page.getByText("The later review wins.")).toBeVisible();
    await expect(page.getByText("The slow review must not win.")).toHaveCount(0);

    expect(requests).toEqual([]);
  });

  test("rejects coerced array ids and inherited constructor refs before render", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const space = workspace();
    const requests = await openViewer(page, space.url);
    await chooseFile(page, writeJson(space.dir, "open.json", firstReview()));
    await expect(page.getByText("email became required")).toBeVisible();
    await page.locator("#note").fill("Keep the open review notes.");

    const arrayHunk = firstReview();
    (arrayHunk.details.files[0].hunks[0] as { id: unknown }).id = ["h1"];
    arrayHunk.summary = "Array hunk ids must fail closed.";
    await chooseFile(page, writeJson(space.dir, "array-hunk.json", arrayHunk));
    await expect(page.locator("#error")).toContainText(/Unknown schema|Duplicate ids|Broken links/);
    await expect(page.getByText("email became required")).toBeVisible();
    await expect(page.getByText("Array hunk ids must fail closed.")).toHaveCount(0);
    await expect(page.locator("#note")).toHaveValue("Keep the open review notes.");
    await expect(page.getByRole("button", { name: "Discard" })).toHaveCount(0);

    const arrayFinding = firstReview();
    (arrayFinding.details.findings[0] as { hunk: unknown }).hunk = ["h1"];
    arrayFinding.summary = "Array finding hunks must fail closed.";
    await chooseFile(page, writeJson(space.dir, "array-finding.json", arrayFinding));
    await expect(page.locator("#error")).toContainText(/Unknown schema|Broken links/);
    await expect(page.getByText("email became required")).toBeVisible();
    await expect(page.getByText("Array finding hunks must fail closed.")).toHaveCount(0);

    const inherited = firstReview();
    inherited.details.flow[0].hunk = "constructor";
    inherited.summary = "Inherited constructor refs must fail closed.";
    await chooseFile(page, writeJson(space.dir, "constructor.json", inherited));
    await expect(page.locator("#error")).toContainText(/Unknown schema|Broken links/);
    await expect(page.getByText("email became required")).toBeVisible();
    await expect(page.getByText("Inherited constructor refs must fail closed.")).toHaveCount(0);
    await expect(page.locator("#note")).toHaveValue("Keep the open review notes.");

    const dangling = firstReview();
    dangling.details.findings[0].hunk = "h9";
    await chooseFile(page, writeJson(space.dir, "dangling.json", dangling));
    await expect(page.locator("#error")).toContainText("Broken links.");
    await expect(page.getByText("email became required")).toBeVisible();

    expect(requests).toEqual([]);
  });

  test("failed load clears a stale pending replacement and keeps notes", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const space = workspace();
    const requests = await openViewer(page, space.url);
    await chooseFile(
      page,
      writeJson(space.dir, "open.json", labeledReview("@@ -1,1 +1,1 @@", "Review A stays open.")),
    );
    await expect(page.getByText("Review A stays open.")).toBeVisible();
    await page.locator("#note").fill("Keep A's notes.");

    await chooseFile(
      page,
      writeJson(space.dir, "pending-b.json", labeledReview("@@ -2,1 +2,1 @@", "Pending review B.")),
    );
    await expect(page.getByRole("button", { name: "Discard" })).toBeVisible();
    await expect(page.getByText("Review A stays open.")).toBeVisible();

    const failed = labeledReview("@@ -3,1 +3,1 @@", "Failed review C.");
    failed.details.files[0].path = "C:\\a.ts";
    await chooseFile(page, writeJson(space.dir, "failed-c.json", failed));
    await expect(page.locator("#error")).toContainText("Relative paths required.");
    await expect(page.getByRole("button", { name: "Discard" })).toHaveCount(0);
    await expect(page.getByText("Review A stays open.")).toBeVisible();
    await expect(page.getByText("Pending review B.")).toHaveCount(0);
    await expect(page.locator("#note")).toHaveValue("Keep A's notes.");

    expect(requests).toEqual([]);
  });

  test("pending Discard stays closed while a later file is still reading", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const space = workspace();
    const requests = await openViewer(page, space.url);
    await chooseFile(
      page,
      writeJson(space.dir, "open.json", labeledReview("@@ -1,1 +1,1 @@", "Review A stays open.")),
    );
    await expect(page.getByText("Review A stays open.")).toBeVisible();
    await page.locator("#note").fill("Keep A's notes.");

    await chooseFile(
      page,
      writeJson(space.dir, "pending-b.json", labeledReview("@@ -2,1 +2,1 @@", "Pending review B.")),
    );
    await expect(page.getByRole("button", { name: "Discard" })).toBeVisible();

    const failed = labeledReview("@@ -3,1 +3,1 @@", "Failed review C.");
    failed.details.files[0].path = "C:\\a.ts";
    await page.evaluate(async (record) => {
      const input = document.getElementById("picker") as HTMLInputElement;
      const slow = new File([JSON.stringify(record)], "slow-c.json", { type: "application/json" });
      Object.defineProperty(slow, "text", {
        value: () =>
          new Promise((resolve) => {
            setTimeout(() => resolve(JSON.stringify(record)), 700);
          }),
      });
      const transfer = new DataTransfer();
      transfer.items.add(slow);
      input.files = transfer.files;
      input.dispatchEvent(new Event("change"));
    }, failed);
    await expect(page.getByRole("button", { name: "Discard" })).toHaveCount(0, { timeout: 250 });
    await expect(page.getByText("Review A stays open.")).toBeVisible();
    await expect(page.locator("#note")).toHaveValue("Keep A's notes.");
    await expect(page.locator("#error")).toContainText("Relative paths required.");
    await expect(page.getByText("Review A stays open.")).toBeVisible();
    await expect(page.getByText("Pending review B.")).toHaveCount(0);
    await expect(page.locator("#note")).toHaveValue("Keep A's notes.");
    await expect(page.getByRole("button", { name: "Discard" })).toHaveCount(0);

    expect(requests).toEqual([]);
  });

  test("exported secret reviews keep deleted canaries redacted when rendered", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const source = join(repoRoot, "tests", "product", "workspaces", "review-secret", "review.json");
    const space = workspace();
    const copied = join(space.dir, "review.json");
    copyFileSync(source, copied);
    const requests = await openViewer(page, space.url);
    await chooseFile(page, copied);
    await expect(page.locator("#status")).toContainText("no defect was invented");
    const rendered = await page.locator("body").innerText();
    expect(rendered).not.toContain("old-marker");
    expect(rendered).not.toContain("inert-secret-marker");
    expect(rendered).toContain("[redacted]");
    expect(readFileSync(source, "utf8")).not.toContain("old-marker");

    const leaks = join(repoRoot, "tests", "product", "workspaces", "review-leaks", "review.json");
    const leakCopy = join(space.dir, "leaks.json");
    copyFileSync(leaks, leakCopy);
    await chooseFile(page, leakCopy);
    await expect(page.locator("#status")).toContainText("no defect was invented");
    const leakRendered = await page.locator("body").innerText();
    for (const canary of [
      "TAILSECRET",
      "SLASHSECRET",
      "abc+def/ghi==",
      "lowerbearertoken",
      "PRIVCANARY",
    ]) {
      expect(leakRendered).not.toContain(canary);
      expect(readFileSync(leaks, "utf8")).not.toContain(canary);
    }
    expect(leakRendered).toContain("[redacted]");
    expect(requests).toEqual([]);
  });
});
