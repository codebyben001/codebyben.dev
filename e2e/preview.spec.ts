import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const viewports = [
  { name: "desktop", width: 1280, height: 800 },
  { name: "mobile", width: 390, height: 844 },
] as const;

test.describe("preview page", () => {
  for (const viewport of viewports) {
    for (const scheme of ["light", "dark"] as const) {
      test(`${viewport.name} ${scheme} is readable and accessible`, async ({ page }) => {
        await page.setViewportSize({ width: viewport.width, height: viewport.height });
        await page.emulateMedia({ colorScheme: scheme });
        await page.goto("/");
        await page.evaluate(() => localStorage.removeItem("theme"));
        await page.reload();

        await expect(
          page.getByRole("heading", { level: 1, name: "CodeByBen" }),
        ).toBeVisible();
        await expect(page.locator("#comparison")).toBeVisible();
        await expect(page.getByRole("row", { name: /semver-compare/ })).toContainText("Passed");
        await expect(page.getByRole("row", { name: /semver-compare/ })).toContainText("Failed");
        await expect(page.getByRole("row", { name: /json-pointer/ })).toContainText("Failed");
        await expect(page.getByRole("link", { name: "See the two regressions" })).toHaveAttribute(
          "href",
          "#comparison",
        );

        const background = await page.evaluate(
          () => getComputedStyle(document.body).backgroundColor,
        );
        expect(background).toBe(scheme === "light" ? "rgb(243, 239, 228)" : "rgb(28, 27, 25)");

        if (viewport.name === "desktop") {
          const columns = await page
            .locator(".hero")
            .evaluate((el) => getComputedStyle(el).gridTemplateColumns);
          expect(columns.split(" ").length).toBeGreaterThan(1);
        }

        const violations = await new AxeBuilder({ page }).analyze();
        expect(violations.violations).toEqual([]);
      });
    }
  }

  test("keyboard can reach the theme control and the choice persists", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto("/");
    await page.evaluate(() => localStorage.removeItem("theme"));
    await page.reload();

    const toggle = page.getByRole("button", { name: "Switch to light theme" });
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
    for (let step = 0; step < 8; step += 1) {
      if (await toggle.evaluate((element) => element === document.activeElement)) break;
      await page.keyboard.press("Tab");
    }
    await expect(toggle).toBeFocused();
    const outline = await toggle.evaluate((element) => getComputedStyle(element).outlineStyle);
    expect(outline).not.toBe("none");

    await page.keyboard.press("Enter");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await expect(page.getByRole("button", { name: "Switch to dark theme" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await expect(page.getByRole("button", { name: "Switch to dark theme" })).toBeVisible();
    await expect(page.getByText("Foundry")).toHaveCount(0);
    await expect(page.getByText("AgentScope")).toHaveCount(0);
    await expect(page.getByText("CtxPack")).toHaveCount(0);
  });
});
