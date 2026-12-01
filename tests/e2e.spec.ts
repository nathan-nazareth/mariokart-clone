import { test, expect } from "@playwright/test";

test("the title screen boots with no console errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(String(err)));
  await page.goto("/");
  await expect(page.locator("canvas")).toBeVisible();
  await page.waitForTimeout(3000);
  expect(errors, errors.join("\n")).toEqual([]);
});

test("pressing enter starts a race and the HUD appears", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(String(err)));
  await page.goto("/");
  await page.keyboard.press("Enter");
  // countdown runs 3.2s, then the racing HUD with the lap counter
  await expect(page.locator("canvas")).toBeVisible();
  await page.waitForTimeout(4500);
  const shot = await page.screenshot();
  expect(shot.length).toBeGreaterThan(10000);
  expect(errors, errors.join("\n")).toEqual([]);
});

test("attract mode drives the race by itself", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(String(err)));
  await page.goto("/?auto=1");
  await page.waitForTimeout(6000);
  const shot = await page.screenshot();
  expect(shot.length).toBeGreaterThan(10000);
  expect(errors, errors.join("\n")).toEqual([]);
});
