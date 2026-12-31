import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { chromium, webkit, expect } from "@playwright/test";
import { replaceOnce, serve } from "./replay.mjs";

const engines = process.env.FACTORY_INTENT_BROWSER === "chromium" ? [chromium] : [chromium, webkit];

for (const engine of engines) {
  test(`${engine.name()} actual Fieldroom edit intent controls at desktop and mobile`, async (t) => {
    const browser = await engine.launch({
      headless: true,
      ...(engine === chromium && process.env.FACTORY_INTENT_CHROME
        ? { executablePath: process.env.FACTORY_INTENT_CHROME, args: ["--mute-audio"] }
        : {}),
    });
    t.after(() => browser.close());

    async function run(viewport, options, exercise) {
      const app = await serve(t, "fieldroom", options);
      const page = await browser.newPage({ viewport, hasTouch: viewport.width < 500 });
      try {
        const writes = [];
        page.on("request", (request) => {
          if (["POST", "PATCH", "DELETE"].includes(request.method())) {
            writes.push(request.method());
          }
        });
        const state = async () => {
          const result = await app.request("/api/reservations", "alex");
          assert.equal(result.status, 200);
          return result.data;
        };
        await page.goto(app.base);
        const row = page.locator('[data-id="r1"]');
        const edit = row.getByRole("button", { name: "Reschedule" });
        const editor = page.locator("#reschedule-editor");
        await expect(edit).toBeVisible();
        const original = await state();
        await exercise({ page, row, edit, editor, writes, original, state });
      } finally {
        await page.close();
      }
    }

    async function noOpeningMutation({ edit, editor, original, state, writes }) {
      await edit.click();
      await expect(editor).toBeVisible();
      // The fixture renders rows from the response, and network writes are
      // observed directly, not inferred from a DOM-only state.
      assert.deepEqual(writes, [], "opening editor sent a mutation");
      assert.deepEqual(await state(), original, "opening editor changed persisted data");
    }

    async function invalidRawTime({ page, edit, editor, original, state, writes }) {
      await edit.click();
      await editor.getByLabel("New start (HH:MM)").fill("12:90");
      await editor.getByLabel("New end (HH:MM)").fill("14:00");
      await editor.getByRole("button", { name: "Save changes" }).click();
      if (writes.length) {
        await expect(page.locator("#edit-status")).not.toHaveText("");
      }
      assert.deepEqual(writes, [], "invalid raw minutes reached the write API");
      await expect(page.locator("#edit-status")).toContainText("valid HH:MM");
      assert.deepEqual(await state(), original, "invalid raw minutes changed reservation");
    }

    async function actorSwitch({ page, edit, editor, original, state, writes }) {
      await edit.click();
      await editor.getByLabel("New start (HH:MM)").fill("14:00");
      await page.getByLabel("View as").selectOption("sam");
      assert.equal(await editor.isVisible(), false, "actor switch retained stale edit");
      assert.deepEqual(writes, [], "actor switch caused write");
      assert.deepEqual(await state(), original);
      await page.getByRole("button", { name: "Reserve", exact: true }).click();
      await expect(page.locator("#status")).toContainText("Reservation created");
      const after = await state();
      assert.equal(after.length, original.length + 1);
      assert.equal(after.find((r) => !original.some((old) => old.id === r.id)).memberId, "sam");
    }

    async function reservationCancellation({ page, row, edit, editor, original, state, writes }) {
      await edit.click();
      page.once("dialog", (dialog) => dialog.accept());
      await row.getByRole("button", { name: "Cancel reservation" }).click();
      await expect(row).toHaveCount(0);
      assert.equal(await editor.isVisible(), false, "cancellation retained stale edit");
      assert.deepEqual(writes, ["DELETE"]);
      assert.deepEqual(
        await state(),
        original.filter((r) => r.id !== "r1"),
      );
    }

    const desktop = { width: 1280, height: 800 };
    const mobile = { width: 390, height: 844 };
    for (const viewport of [desktop, mobile]) {
      await run(viewport, {}, noOpeningMutation);
      await run(viewport, {}, invalidRawTime);
      await run(viewport, {}, actorSwitch);
      await run(viewport, {}, reservationCancellation);
      await run(viewport, {}, async ({ page, edit, editor, original, state, writes }) => {
        await edit.click();
        await editor.getByLabel("New start (HH:MM)").fill("10:00");
        await editor.getByLabel("New end (HH:MM)").fill("10:30");
        await editor.getByRole("button", { name: "Discard changes" }).click();
        await expect(editor).toBeHidden();
        assert.deepEqual(writes, []);
        assert.deepEqual(await state(), original);
        await edit.click();
        await editor.getByLabel("New start (HH:MM)").fill("10:00");
        await editor.getByLabel("New end (HH:MM)").fill("10:30");
        await editor.getByRole("button", { name: "Save changes" }).click();
        await expect(page.locator("#edit-status")).toContainText("Reservation updated");
        assert.deepEqual(writes, ["PATCH"]);
        const after = await state();
        assert.equal(after.length, original.length);
        assert.equal(after.find((row) => row.id === "r1").start, 600);
        assert.equal(after.find((row) => row.id === "r1").end, 630);
      });
    }

    // Negative mutations are independently derived from the reference, not
    // model outputs. Verify the very same control identifies each defect.
    const app = (dir) => join(dir, "public", "app.js");
    const mutations = [
      {
        check: noOpeningMutation,
        reason: "opening editor sent a mutation",
        mutate(dir) {
          replaceOnce(
            app(dir),
            "  $('edit-start').focus();",
            "  $('edit-start').focus();\n  api(`/api/reservations/${reservation.id}`, {method:'PATCH', headers:{'Content-Type':'application/json'},body:JSON.stringify({expected:draft.expected,slot:{...draft.expected,start:600,end:630}})});",
          );
        },
      },
      {
        check: invalidRawTime,
        reason: "invalid raw minutes reached the write API",
        mutate(dir) {
          replaceOnce(
            app(dir),
            "if (!/^(?:[01]\\d|2[0-3]):[0-5]\\d$/.test(value))",
            "if (!/^(?:[01]\\d|2[0-3]):\\d\\d$/.test(value))",
          );
        },
      },
      {
        check: actorSwitch,
        reason: "actor switch retained stale edit",
        mutate(dir) {
          replaceOnce(app(dir), "actorGeneration++; closeEditor();", "actorGeneration++;");
        },
      },
      {
        check: reservationCancellation,
        reason: "cancellation retained stale edit",
        mutate(dir) {
          replaceOnce(
            app(dir),
            "if (draft?.id === reservation.id && draft.actor === actor) closeEditor();",
            "",
          );
        },
      },
    ];
    for (const mutation of mutations) {
      await assert.rejects(
        () => run(mobile, { mutate: mutation.mutate }, mutation.check),
        (error) => error.code === "ERR_ASSERTION" && error.message.startsWith(mutation.reason),
      );
    }
  });
}
