import { expect, test, type Page } from "@playwright/test";

// New features on a phone and on a computer screen.
const toast = (page: Page, text: string | RegExp) => expect(page.getByRole("status")).toContainText(text);
const click = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).first().click();
const noOverflow = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
let errors: string[] = [];
test.beforeEach(({ page }) => {
  errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("dialog", (d) => d.accept());
});
test.afterEach(() => expect(errors).toEqual([]));

async function adminLogin(page: Page) {
  await page.goto("/admin/login");
  await page.getByLabel("Email").fill("owner@test.local");
  await page.getByLabel("Password").fill("test-password-123");
  await click(page, "Login");
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
}
async function customerLogin(page: Page, phone: string) {
  await page.goto("/login");
  const sent = page.waitForResponse((r) => r.url().includes("/api/auth/otp/send"));
  await page.getByLabel(/Mobile/).fill(phone);
  await page.getByRole("button", { name: /OTP/ }).first().click();
  const { devCode } = await (await sent).json();
  await page.getByLabel(/OTP/).fill(devCode);
  await page.getByRole("button", { name: /Verify/ }).click();
  await expect.poll(() => new URL(page.url()).pathname).not.toBe("/login");
}

for (const [device, width, height, phone] of [["phone", 390, 844, "9000000061"], ["computer", 1280, 900, "9000000062"]] as const) {
  test(`pack sizes, related products, PIN check and WhatsApp on a ${device}`, async ({ page, browser }) => {
    await page.setViewportSize({ width, height });
    await adminLogin(page);
    const title = `Size Syrup ${device}`;
    const other = `Other Syrup ${device}`;
    const category = await (await page.request.post("/api/admin/categories", { data: { name: `Syrups ${device}` } })).json();
    const make = async (sku: string, name: string) => (await page.request.post("/api/admin/products", { data: { sku, name, packSize: "100 ml", mrp: 5500, price: 5000, categoryId: category.id } })).json();
    const product = await make(`UI-SIZE-${device}`, title);
    const friend = await make(`UI-REL-${device}`, other);
    const branch = (await (await page.request.get("/api/admin/branches")).json()).rows[0].id;
    for (const id of [product.id, friend.id]) await page.request.post("/api/admin/batches", { data: { productId: id, branchId: branch, batchNo: "U1", expiry: "2031-05-31", quantity: 7 } });

    // Staff add a size inside Edit Product.
    await page.goto(`/admin/products/${product.id}`);
    const sizes = page.getByRole("region", { name: "Pack sizes" });
    await sizes.getByLabel("Size (for example 200 ml) *").fill("200 ml");
    await sizes.getByLabel("Size MRP (₹) *").fill("100");
    await sizes.getByLabel("Size selling price (₹) *").fill("90");
    await sizes.getByLabel("Stock to add").fill("3");
    await sizes.getByLabel("Batch number for this stock").fill("U2");
    await sizes.getByLabel("Expiry date for this stock").fill("2031-05-31");
    await sizes.getByRole("button", { name: "Add size" }).click();
    await expect(sizes.getByRole("cell", { name: "₹90.00" })).toBeVisible();
    await noOverflow(page);

    await page.goto("/admin/settings");
    const wa = page.getByTestId("whatsapp-settings");
    await expect(wa.getByLabel("WhatsApp support number (10 digits) *")).toHaveValue("9415706512");
    await wa.getByRole("button", { name: "Save WhatsApp settings" }).click();
    await toast(page, "Saved");

    const context = await browser.newContext({ viewport: { width, height } });
    const shop = await context.newPage();
    shop.on("pageerror", (e) => errors.push(e.message));
    await customerLogin(shop, phone);
    await shop.goto(`/product/${product.id}`);
    await expect(shop.getByRole("link", { name: "Chat on WhatsApp" })).toHaveAttribute("href", /^https:\/\/wa\.me\/919415706512\?text=Hello%20Apna/);
    const price = shop.getByTestId("price").first();
    await expect(price).toContainText("₹50.00");
    await expect(shop.getByTestId("stock")).toContainText("7 available");
    await shop.getByRole("group", { name: "Pack size" }).getByRole("button", { name: "200 ml" }).click();
    await expect(price).toContainText("₹90.00");
    await expect(shop.getByTestId("stock")).toContainText("3 available");

    await shop.getByLabel("Check delivery to your PIN code").fill("999999");
    await click(shop, "Check");
    await expect(shop.getByTestId("pin-result")).toContainText(/Delivery|not been published/);

    const related = shop.getByRole("region", { name: "You may also like" });
    await expect(related.getByRole("heading", { name: other })).toBeVisible();
    await expect(related.getByRole("button", { name: "Add to cart" })).toBeVisible();
    await expect(related.getByRole("button", { name: "Buy Now" })).toBeVisible();
    await noOverflow(shop);

    await shop.getByRole("button", { name: "Add to cart" }).first().click();
    await toast(shop, "Added to cart");
    await shop.goto("/cart");
    await expect(shop.getByRole("link", { name: `${title} (200 ml)` })).toBeVisible();
    await expect(shop.getByTestId("qty")).toHaveText("1");

    await shop.goto(`/product/${product.id}`);
    await shop.getByRole("group", { name: "Pack size" }).getByRole("button", { name: "200 ml" }).click();
    await click(shop, "Buy Now");
    await expect(shop.getByText(`${title} (200 ml)`).first()).toBeVisible();
    await noOverflow(shop);
    await context.close();
  });
}
