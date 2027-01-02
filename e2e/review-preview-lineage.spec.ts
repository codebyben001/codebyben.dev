import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { expect, test, type Page } from "@playwright/test";

const scope = "catalog/public/review/versions/2.1.0-preview.1";
const hash = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
const makeReview = (revision: string, value: string) => ({
  version: 1,
  job: "review",
  source: "supplied",
  scope: "synthetic",
  revision,
  outcome: "REPORTED",
  summary: "Synthetic selected review.",
  evidence: [],
  gaps: [],
  next: "A person reviews.",
  details: {
    base: "same-base",
    head: "same-head",
    files: [
      {
        path: "a.ts",
        status: " M",
        hunks: [{ id: "h1", header: "@@ -1 +1 @@", lines: ["-old", "+" + value] }],
      },
    ],
    findings: [],
    flow: [],
  },
});
const first = JSON.stringify(makeReview("same-revision", "first"));
const second = JSON.stringify(makeReview("same-revision", "second"));
const third = JSON.stringify(makeReview("different-revision", "second"));
const raws = [first, second, third, "\uFEFF" + first, first + "\n"];

async function prepare(page: Page, scopePath = scope) {
  const dir = mkdtempSync(join(tmpdir(), "review-preview-lineage-"));
  execFileSync("unzip", ["-q", join(process.cwd(), scopePath, "codebyben.zip"), "-d", dir]);
  const requests: string[] = [];
  await page.context().route(/^https?:/, async (route) => {
    requests.push(route.request().url());
    await route.abort();
  });
  const html = join(dir, "codebyben", "assets", "review.html");
  await page.goto(pathToFileURL(html).href);
  const manifest = JSON.parse(
    readFileSync(join(process.cwd(), scopePath, "manifest.json"), "utf8"),
  ) as {
    files: Record<string, string>;
  };
  expect(hash(readFileSync(html))).toBe(manifest.files["assets/review.html"]);
  const paths = raws.map((raw, index) => {
    const path = join(dir, "review-" + index + ".json");
    writeFileSync(path, raw);
    return path;
  });
  const select = async (index: number) => page.locator("#picker").setInputFiles(paths[index]);
  let downloadIndex = 0;
  const exportNotes = async (index: number) => {
    const waiting = page.waitForEvent("download");
    await page.locator("#export").click();
    const path = join(dir, "notes-" + downloadIndex++ + ".json");
    await (await waiting).saveAs(path);
    const bytes = readFileSync(path);
    const parsed = JSON.parse(bytes.toString("utf8")) as Record<string, unknown>;
    expect(parsed).toMatchObject({
      version: 2,
      revision: index === 2 ? "different-revision" : "same-revision",
      scope: "synthetic",
      base: "same-base",
      head: "same-head",
      reviewSha256: hash(readFileSync(paths[index])),
      notes: [{ path: "a.ts", hunk: "h1", header: "@@ -1 +1 @@", text: "same note" }],
    });
    return { bytes, path };
  };
  return { dir, requests, select, exportNotes };
}

for (const viewport of [
  { width: 360, height: 800 },
  { width: 1280, height: 800 },
]) {
  test(
    "preview binds exact bytes with deterministic notes at " + viewport.width,
    async ({ page }) => {
      await page.setViewportSize(viewport);
      const { dir, requests, select, exportNotes } = await prepare(page);
      try {
        const previous: string[] = [];
        for (let i = 0; i < raws.length; i++) {
          await select(i);
          if (i > 0) {
            await page.locator("#replace-discard").waitFor();
            if (i === 1) {
              await page.locator("#replace-cancel").click();
              expect(hash((await exportNotes(i - 1)).bytes)).toBe(previous[i - 1]);
              await select(i);
            }
            await page.locator("#replace-discard").click();
            await expect(page.locator("#note")).toHaveValue("");
          }
          await expect(page.locator("#summary")).toContainText(
            i === 2 ? "Review revision: different-revision" : "Review revision: same-revision",
          );
          await page.locator("#note").fill("same note");
          const digest = hash((await exportNotes(i)).bytes);
          expect(previous).not.toContain(digest);
          previous.push(digest);
          if (i === 0) expect(hash((await exportNotes(i)).bytes)).toBe(digest);
        }
        const { path } = await exportNotes(4);
        await page.locator("#picker").setInputFiles(path);
        await expect(page.locator("#error")).toContainText("Unknown schema");
        await expect(page.locator("#note")).toHaveValue("same note");
        expect(requests).toEqual([]);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    },
  );
}

test("preview rejects failed crypto and stale read/hash without changing the prior binding", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const state = {
      fail: true,
      holdHash: false,
      holdRead: false,
      hashGates: [] as (() => void)[],
      readGates: [] as (() => void)[],
    };
    Object.defineProperty(window, "__lineageState", { value: state });
    const realDigest = crypto.subtle.digest.bind(crypto.subtle);
    Object.defineProperty(crypto.subtle, "digest", {
      value: async (...args: Parameters<SubtleCrypto["digest"]>) => {
        if (state.fail) throw new Error("synthetic hash failure");
        if (state.holdHash) await new Promise<void>((resolve) => state.hashGates.push(resolve));
        return realDigest(...args);
      },
    });
    const read = File.prototype.arrayBuffer;
    File.prototype.arrayBuffer = async function () {
      if (state.holdRead) await new Promise<void>((resolve) => state.readGates.push(resolve));
      return read.call(this);
    };
  });
  type State = {
    fail: boolean;
    holdHash: boolean;
    holdRead: boolean;
    hashGates: (() => void)[];
    readGates: (() => void)[];
  };
  const { dir, requests, select, exportNotes } = await prepare(page);
  try {
    await select(0);
    await expect(page.locator("#error")).toContainText("Cannot bind this review");
    await expect(page.locator("#workspace")).toBeHidden();
    await expect(page.locator("#export")).toBeDisabled();
    await page.evaluate(() => {
      (window as unknown as Window & { __lineageState: State }).__lineageState.fail = false;
    });
    await select(0);
    await expect(page.locator("#status")).toHaveText("Synthetic selected review.");
    await page.locator("#note").fill("same note");
    const a = hash((await exportNotes(0)).bytes);
    await page.evaluate(() => {
      (window as unknown as Window & { __lineageState: State }).__lineageState.holdHash = true;
    });
    await select(1);
    await page.waitForFunction(
      () =>
        (window as unknown as Window & { __lineageState: State }).__lineageState.hashGates
          .length === 1,
    );
    await page.evaluate(() => {
      (window as unknown as Window & { __lineageState: State }).__lineageState.holdHash = false;
    });
    await select(2);
    await page.locator("#replace-discard").waitFor();
    await page.evaluate(() => {
      (
        window as unknown as Window & { __lineageState: State }
      ).__lineageState.hashGates.shift()?.();
    });
    await page.locator("#replace-cancel").click();
    expect(hash((await exportNotes(0)).bytes)).toBe(a);
    await expect(page.locator("#replace-discard")).toBeHidden();
    await page.evaluate(() => {
      (window as unknown as Window & { __lineageState: State }).__lineageState.holdRead = true;
    });
    await select(1);
    await page.waitForFunction(
      () =>
        (window as unknown as Window & { __lineageState: State }).__lineageState.readGates
          .length === 1,
    );
    await page.evaluate(() => {
      (window as unknown as Window & { __lineageState: State }).__lineageState.holdRead = false;
    });
    await select(2);
    await page.locator("#replace-discard").waitFor();
    await page.evaluate(() => {
      (
        window as unknown as Window & { __lineageState: State }
      ).__lineageState.readGates.shift()?.();
    });
    await page.locator("#replace-discard").click();
    await expect(page.locator("#note")).toHaveValue("");
    await page.locator("#note").fill("same note");
    const c = hash((await exportNotes(2)).bytes);
    await page.evaluate(() => {
      (window as unknown as Window & { __lineageState: State }).__lineageState.fail = true;
    });
    await select(1);
    await expect(page.locator("#error")).toContainText("Cannot bind this review");
    expect(hash((await exportNotes(2)).bytes)).toBe(c);
    expect(requests).toEqual([]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

const provenanceScope = "catalog/public/review/versions/2.1.0-preview.4";
for (const viewport of [
  { width: 360, height: 800 },
  { width: 1280, height: 800 },
]) {
  for (const theme of ["light", "dark"] as const) {
    test(`preview.4 declares source without verifying it at ${viewport.width} ${theme}`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      const { dir, requests } = await prepare(page, provenanceScope);
      try {
        const labels = [
          ["workspace", "Workspace"],
          ["supplied", "Supplied input"],
          ["example", "Example (not your workspace)"],
        ] as const;
        const summaries: string[] = [];
        const record = makeReview("same-revision", "same-content");
        for (const [source, label] of labels) {
          const selected = {
            ...record,
            source,
            details: { ...record.details, theme },
          };
          const path = join(dir, source + ".json");
          writeFileSync(path, JSON.stringify(selected));
          await page.locator("#picker").setInputFiles(path);
          await expect(page.locator("#summary")).toContainText(
            "Source (declared, not verified): " + label,
          );
          await expect(page.locator("#summary")).toContainText("Review revision: same-revision");
          await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
          summaries.push(await page.locator("#summary").innerText());
          expect(
            await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
          ).toBe(true);
        }
        expect(new Set(summaries).size).toBe(3);
        await page.locator("#note").fill("source-bound note");
        const invalid = join(dir, "invalid-source.json");
        writeFileSync(invalid, JSON.stringify({ ...record, source: "verified" }));
        await page.locator("#picker").setInputFiles(invalid);
        await expect(page.locator("#error")).toContainText("Unknown schema");
        await expect(page.locator("#summary")).toContainText(
          "Source (declared, not verified): Example (not your workspace)",
        );
        await expect(page.locator("#note")).toHaveValue("source-bound note");
        const waiting = page.waitForEvent("download");
        await page.locator("#export").click();
        const notes = join(dir, "source-bound-notes.json");
        await (await waiting).saveAs(notes);
        expect(JSON.parse(readFileSync(notes, "utf8"))).toMatchObject({
          version: 2,
          revision: "same-revision",
          scope: "synthetic",
          base: "same-base",
          head: "same-head",
          reviewSha256: hash(readFileSync(join(dir, "example.json"))),
          notes: [{ path: "a.ts", hunk: "h1", header: "@@ -1 +1 @@", text: "source-bound note" }],
        });
        expect(requests).toEqual([]);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });
  }
}
