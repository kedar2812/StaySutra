import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";

const email = process.env.E2E_EMAIL ?? "";
const password = process.env.E2E_PASSWORD ?? "";
const photo = join(process.cwd(), "public/media/kashele/cottage-lawn.jpg");

async function signIn(page: Page) {
  await page.goto("/login");
  await page.locator("input[name=email]").fill(email);
  await page.locator("input[name=password]").fill(password);
  await page.locator("form button[type=submit]").click();
  await expect(page).toHaveURL(/\/dashboard/);
}

test("a guest sends an enquiry", async ({ page }) => {
  await page.goto("/contact");
  await page.getByLabel(/name/i).first().fill("Test Guest");
  await page.getByLabel(/mobile|phone/i).first().fill("98765 43210");
  const subject = page.getByLabel(/subject/i);
  if (await subject.count()) await subject.fill("A weekend away");
  await page.getByLabel(/message/i).fill("Looking for a house near Karjat for twelve people.");
  await page.waitForTimeout(3000); // The form ignores anything sent faster than a person could.
  await page.locator("main form button[type=submit]").click();
  await expect(page.getByText(/SS-\d{4}-\d{4}/)).toBeVisible();
});

test("a guest narrows the stays", async ({ page }) => {
  await page.goto("/stays?guests=200");
  await expect(page.locator("main a[href^='/stays/']")).toHaveCount(0);
  await page.goto("/stays");
  await expect(page.locator("main a[href^='/stays/']").first()).toBeVisible();
  await page.getByRole("button", { name: /^Rider-friendly/ }).first().click();
  await expect(page).toHaveURL(/rider/i);
});

test("an owner sends their property", async ({ page }) => {
  await page.goto("/list-your-property");
  const main = page.locator("main");
  const next = page.getByRole("button", { name: "Continue" });
  await main.getByLabel(/your name/i).fill("Test Owner");
  await main.getByLabel(/mobile/i).fill("9822012345");
  await main.getByLabel(/email/i).fill("owner@example.com");
  await main.getByLabel(/property name/i).fill("Test Orchard House");
  await main.getByLabel(/property type/i).selectOption({ index: 1 });
  await main.getByLabel(/city or town/i).fill("Karjat");
  await next.click();
  await main.getByLabel(/sleeps/i).fill("8");
  await main.getByLabel(/bedrooms/i).fill("3");
  await main.getByLabel(/bathrooms/i).fill("2");
  await next.click();
  await page.locator("input[type=file]").first().setInputFiles(photo);
  await next.click();
  await expect(main.getByText("Test Orchard House").first()).toBeVisible();
  await page.locator("main input[type=checkbox]").last().check();
  await page.getByRole("button", { name: /submit property/i }).click();
  await expect(page.getByText(/SP-\d{4}-\d{4}/)).toBeVisible();
});

test.describe("in the dashboard", () => {
  test.skip(!email || !password, "Set E2E_EMAIL and E2E_PASSWORD to a test account.");

  test("a wrong password is refused", async ({ page }) => {
    await page.goto("/login");
    await page.locator("input[name=email]").fill(email);
    await page.locator("input[name=password]").fill(`${password}x`);
    await page.locator("form button[type=submit]").click();
    await expect(page.getByText(/do not match/i)).toBeVisible();
  });

  test("the owner approves a request, finishes it and publishes it", async ({ page }) => {
    await signIn(page);
    await page.goto("/dashboard/submissions");
    await page.getByRole("button", { name: /Test Orchard House/ }).first().click();
    await page.getByRole("dialog").getByRole("button", { name: "Approve" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Approve" }).click();
    await expect(page).toHaveURL(/\/dashboard\/properties\/c/);
    await page.getByLabel(/About this stay/).fill("A small house in a mango orchard near Karjat, with a well and a long table outside.");
    await page.getByRole("button", { name: /^Photos & video/ }).first().click();
    await page.getByLabel("Description for photo 1").fill("The lawn in front of the house");
    await page.getByRole("button", { name: "Publish" }).click();
    await expect(page.getByText(/is live/)).toBeVisible();
    await page.goto("/stays");
    await expect(page.getByText("Test Orchard House").first()).toBeVisible();
  });
});
