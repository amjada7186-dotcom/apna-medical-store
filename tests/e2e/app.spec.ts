import { expect, test, type Page } from "@playwright/test";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpvqwAAAABJRU5ErkJggg==", "base64");
const toast = (page: Page, text: string | RegExp) => expect(page.getByRole("status")).toContainText(text);
let errors: string[] = [];
test.beforeEach(({ page }) => {
  errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("dialog", (d) => d.accept(d.type() === "prompt" ? "Not readable" : undefined));
});
test.afterEach(() => expect(errors).toEqual([]));

async function adminLogin(page: Page) {
  await page.goto("/admin/login");
  await page.getByLabel("Email").fill("owner@test.local");
  await page.getByLabel("Password").fill("test-password-123");
  await page.getByRole("button", { name: "Login" }).click();
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
}
async function customerLogin(page: Page, phone = "9111111111") {
  await page.goto("/login");
  await page.getByLabel("Mobile number").fill(phone);
  await page.getByRole("button", { name: "Send OTP" }).click();
  await page.getByLabel(/OTP sent to/).fill((await page.getByTestId("dev-otp").textContent())!);
  await page.getByRole("button", { name: "Verify and login" }).click();
  await expect(page.getByRole("button", { name: "Logout" })).toBeVisible();
}
const noOverflow = async (page: Page, path: string) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${path} scrolls sideways`).toBeLessThanOrEqual(0);

test("admin sets up the catalogue through the screens", async ({ page }) => {
  await adminLogin(page);
  const nav = page.getByRole("navigation", { name: "Admin" });

  await nav.getByRole("link", { name: "Categories", exact: true }).click();
  await page.getByRole("button", { name: "Add category" }).click();
  await page.getByLabel("Name *").fill("Daily Care");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("cell", { name: "Daily Care" })).toBeVisible();

  await nav.getByRole("link", { name: "Add Product" }).click();
  await page.getByLabel("SKU *").fill("UI-1");
  await page.getByLabel("Name *").fill("Browser Test Balm");
  await page.getByLabel("MRP (₹) *").fill("100");
  await page.getByLabel("Selling price (₹) *").fill("90");
  await page.getByLabel("Category").selectOption({ label: "Daily Care" });
  await page.getByRole("button", { name: "Save product" }).click();
  await expect(page.getByRole("heading", { name: "Edit Product" })).toBeVisible();
  await page.getByLabel("Add images").setInputFiles({ name: "balm.png", mimeType: "image/png", buffer: PNG });
  await expect(page.getByTestId("gallery-image")).toHaveCount(1);

  await nav.getByRole("link", { name: "Batch Management" }).click();
  await page.getByLabel("Product *").selectOption({ label: "Browser Test Balm (UI-1)" });
  await page.getByLabel("Branch *").selectOption({ label: "Main Store" });
  await page.getByLabel("Batch number *").fill("UI-B1");
  await page.getByLabel("Expiry date *").fill("2031-05-31");
  await page.getByLabel("Quantity *").fill("15");
  await page.getByRole("button", { name: "Add batch" }).click();
  await expect(page.getByRole("cell", { name: "UI-B1" })).toBeVisible();

  await nav.getByRole("link", { name: "CSV Import" }).click();
  await page.getByLabel("Import file").setInputFiles({ name: "p.csv", mimeType: "text/csv", buffer: Buffer.from("sku,name,mrp,price\nUI-2,Imported Gel,50,45\n") });
  await page.getByRole("button", { name: "Check file" }).click();
  await expect(page.getByTestId("import-result")).toContainText("File is valid: 1 new");
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await expect(page.getByTestId("import-result")).toContainText("Imported: 1 new");

  await nav.getByRole("link", { name: "CSV Export" }).click();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Download products" }).click()]);
  expect(download.suggestedFilename()).toBe("products.csv");

  await nav.getByRole("link", { name: "Products", exact: true }).click();
  await page.getByLabel("Search Products").fill("Imported");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page.getByText("1 records")).toBeVisible();
  await page.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("0 records")).toBeVisible();

  await nav.getByRole("link", { name: "Store Settings" }).click();
  await page.getByLabel("Drug licence number").fill("TEST-LICENCE");
  await page.getByRole("button", { name: "Save settings" }).click();
  await toast(page, "Saved");
  await page.reload();
  await expect(page.getByLabel("Drug licence number")).toHaveValue("TEST-LICENCE");
});

test("customer shops and admin fulfils the order", async ({ browser }) => {
  const shop = await (await browser.newContext()).newPage();
  const admin = await (await browser.newContext()).newPage();
  for (const p of [shop, admin]) { p.on("pageerror", (e) => errors.push(e.message)); p.on("dialog", (d) => d.accept(d.type() === "prompt" ? "Not readable" : undefined)); }
  await customerLogin(shop);

  await shop.getByLabel("Search medicines").fill("balm");
  await shop.getByRole("button", { name: "Search" }).click();
  await shop.getByRole("heading", { name: "Browser Test Balm" }).click();
  await shop.getByRole("button", { name: "♡ Wishlist" }).click();
  await toast(shop, "Saved to wishlist");
  await shop.getByRole("button", { name: "Add to cart" }).click();
  await toast(shop, "Added to cart");

  await shop.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Cart" }).click();
  await shop.getByRole("button", { name: "+" }).click();
  await expect(shop.getByTestId("qty")).toHaveText("2");
  await shop.getByRole("link", { name: "Checkout" }).click();
  for (const [field, value] of [["Full name", "Asha"], ["Mobile", "9111111111"], ["House, street", "2 Lane"], ["City", "Bahraich"], ["State", "UP"], ["Pincode", "271801"]])
    await shop.getByLabel(field).fill(value);
  await shop.getByRole("button", { name: "Save address" }).click();
  await expect(shop.getByRole("button", { name: "Place order" })).toBeEnabled();
  await shop.getByRole("button", { name: "Place order" }).click();
  await expect(shop.getByTestId("order-status")).toContainText("Pending");

  await adminLogin(admin);
  await admin.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: "Orders", exact: true }).click();
  await admin.getByRole("button", { name: "View details" }).first().click();
  for (const step of ["Confirm", "Process", "Mark packed", "Send out for delivery", "Complete delivery"]) {
    await admin.getByTestId("order-detail").getByRole("button", { name: step, exact: true }).click();
    await toast(admin, "Status updated");
  }
  // The last status change may still be saving, so refresh until it shows.
  await expect(async () => {
    await shop.getByRole("button", { name: "Refresh" }).click();
    await expect(shop.getByTestId("order-status")).toContainText("Delivered", { timeout: 1000 });
  }).toPass({ timeout: 15000 });
  const [invoice] = await Promise.all([shop.waitForEvent("download"), shop.getByRole("link", { name: "Download invoice" }).click()]);
  expect(invoice.suggestedFilename()).toMatch(/invoice-\d+\.pdf/);
  await shop.getByRole("button", { name: "Reorder" }).click();
  await expect(shop.getByTestId("qty")).toHaveText("2");
  await shop.getByRole("button", { name: "Remove" }).click();
  await expect(shop.getByText("Your cart is empty")).toBeVisible();

  await shop.goto("/prescriptions");
  await shop.locator('input[type="file"]').setInputFiles({ name: "rx.png", mimeType: "image/png", buffer: PNG });
  await shop.getByRole("button", { name: "Upload", exact: true }).click();
  await expect(shop.getByRole("cell", { name: "Pending" })).toBeVisible();
  await admin.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: "Prescriptions" }).click();
  await admin.getByRole("button", { name: "Reject" }).click();
  await expect(admin.getByText("Nothing to show yet.")).toBeVisible();

  await shop.getByRole("button", { name: "Logout" }).click();
  await expect(shop.getByRole("link", { name: "Login", exact: true })).toBeVisible();
});

for (const [device, viewport] of [["phone", { width: 360, height: 740 }], ["tablet", { width: 768, height: 1024 }], ["desktop", { width: 1366, height: 800 }]] as const) {
  test(`every tab opens without errors or sideways scroll on ${device}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const failed: string[] = [];
    page.on("response", (r) => { if (r.url().includes("/api/") && r.status() >= 400) failed.push(`${r.status()} ${r.url()}`); });
    await customerLogin(page);
    for (const path of ["/", "/categories", "/medicines", "/cart", "/wishlist", "/prescriptions", "/checkout", "/orders", "/profile", "/addresses", "/notifications", "/help", "/about", "/contact", "/privacy", "/terms"]) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      await expect(page.locator("main")).not.toContainText(/Loading…|Page not found|could not be found/);
      await noOverflow(page, path);
    }
    await adminLogin(page);
    const links = page.getByRole("navigation", { name: "Admin" }).getByRole("link");
    if (device !== "desktop") await page.getByRole("button", { name: "Menu" }).click();
    const paths = await links.evaluateAll((a) => a.map((x) => x.getAttribute("href")!));
    expect(paths).toHaveLength(31);
    for (const path of paths) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      await expect(page.locator("main h1").first()).toBeVisible();
      await expect(page.locator("main")).not.toContainText(/Loading…|Page not found/);
      await noOverflow(page, path);
    }
    expect(failed).toEqual([]);
  });
}

test("login screen signs up a new customer, goes to the homepage, and Back works", async ({ page }) => {
  await page.goto("/about");
  await page.getByRole("link", { name: "Login", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Login or sign up" })).toBeVisible();
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page).toHaveURL(/\/about$/);
  for (const width of [360, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/login");
    await expect(page.getByRole("list", { name: "Offers" })).toContainText("Free delivery");
    await noOverflow(page, "/login");
  }
  await page.getByLabel("Mobile number").fill("9222222222"); // never used before, so this is a signup
  await page.getByRole("button", { name: "Send OTP" }).click();
  await page.getByLabel(/OTP sent to/).fill((await page.getByTestId("dev-otp").textContent())!);
  await page.getByRole("button", { name: "Verify and login" }).click();
  await expect(page.getByRole("button", { name: "Logout" })).toBeVisible();
  expect(new URL(page.url()).pathname).toBe("/");
});

test("admin turns on Local Fast Delivery and a customer chooses it at checkout", async ({ browser }) => {
  const admin = await (await browser.newContext()).newPage();
  const context = await browser.newContext({ geolocation: { latitude: 27.575, longitude: 81.6, accuracy: 20 }, permissions: ["geolocation"], viewport: { width: 360, height: 740 } });
  const shop = await context.newPage();
  for (const p of [shop, admin]) p.on("pageerror", (e) => errors.push(e.message));

  await customerLogin(shop);
  await shop.goto("/medicines?q=balm");
  await shop.getByRole("button", { name: "Add to cart" }).first().click();
  await toast(shop, "Added to cart");
  await shop.goto("/checkout");
  await shop.getByRole("radio", { name: /2 Lane/ }).first().check();
  await expect(shop.getByRole("button", { name: "Place order" })).toBeEnabled();
  await expect(shop.getByText("Delivery option")).toHaveCount(0); // off by default: checkout is unchanged

  await adminLogin(admin);
  await admin.goto("/admin/local-delivery");
  await admin.getByLabel("Offer Local Fast Delivery").check();
  await admin.getByLabel("Store latitude").fill("27.57");
  await admin.getByLabel("Store longitude").fill("81.6");
  await admin.getByLabel(/Opens at/).fill("00:00");
  await admin.getByLabel(/Closes at/).fill("00:00");
  await admin.getByRole("button", { name: "Save local delivery" }).click();
  await toast(admin, "Saved");

  await shop.reload();
  await shop.getByRole("radio", { name: /2 Lane/ }).first().check();
  await expect(shop.getByRole("radio", { name: "PIN Code Delivery" })).toBeChecked();
  await expect(shop.getByRole("radio", { name: /Local Fast Delivery/ })).toBeDisabled();
  await shop.getByRole("button", { name: "Use my current location" }).click();
  await shop.getByRole("radio", { name: /Local Fast Delivery — about 10–15 minutes/ }).check();
  await noOverflow(shop, "/checkout");
  await shop.getByRole("button", { name: "Place order" }).click();
  await expect(shop.getByText("estimated 10–15 minutes")).toBeVisible();

  await admin.reload();
  await admin.getByRole("button", { name: "View details" }).first().click();
  await expect(admin.getByTestId("order-detail")).toContainText("Local Fast Delivery");
  await admin.getByLabel("Offer Local Fast Delivery").uncheck();
  await admin.getByRole("button", { name: "Save local delivery" }).click();
  await toast(admin, "Saved");
});

test("Back arrow, Buy Now, cart count and notification dot", async ({ browser }) => {
  const shop = await (await browser.newContext({ viewport: { width: 360, height: 740 } })).newPage();
  const admin = await (await browser.newContext()).newPage();
  for (const p of [shop, admin]) p.on("pageerror", (e) => errors.push(e.message));
  const back = shop.getByRole("button", { name: "Back" });
  const count = shop.getByTestId("cart-count"), dot = shop.getByTestId("unread-dot");
  const main = shop.getByRole("navigation", { name: "Main" });

  await shop.goto("/");
  await expect(back).toHaveCount(0); // not on the homepage
  await shop.goto("/medicines?q=balm"); // opened directly: Back goes home, not off the site
  await back.click();
  await expect(shop).toHaveURL(/\/$/);

  await shop.goto("/admin/login");
  await shop.getByRole("link", { name: "Back" }).click();
  await expect(shop).toHaveURL(/\/$/);

  await customerLogin(shop, "9333333333");
  await expect(count).toHaveCount(0);
  await main.getByRole("link", { name: "All Medicines" }).click();
  await shop.getByLabel("Search medicines").fill("balm");
  await shop.getByRole("button", { name: "Search" }).click();
  const card = shop.getByTestId("product-card").first();
  await card.getByRole("button", { name: "Add to cart" }).click();
  await expect(count).toHaveText("1");

  // Buy Now opens checkout for that product only; the cart is not changed and no order is created.
  await card.getByRole("button", { name: "Buy Now" }).click();
  await expect(shop).toHaveURL(/\/checkout\?buy=\d+&qty=1$/);
  await expect(shop.locator("main")).toContainText("Browser Test Balm × 1");
  await expect(count).toHaveText("1");
  await shop.goBack(); // the browser and Android back action
  await expect(shop).toHaveURL(/\/medicines\?q=balm/);

  // On the product page, Buy Now uses the chosen quantity.
  await card.getByRole("heading").click();
  await shop.getByLabel("Quantity").selectOption("2");
  await shop.getByRole("button", { name: "Buy Now" }).click();
  await expect(shop.locator("main")).toContainText("Browser Test Balm × 2");
  await expect(count).toHaveText("1");
  expect((await (await shop.request.get("/api/orders")).json()).total).toBe(0);
  await back.click();
  await expect(shop).toHaveURL(/\/product\/\d+$/);
  await shop.reload();
  await expect(count).toHaveText("1");

  await main.getByRole("link", { name: "Cart" }).click();
  await shop.getByRole("button", { name: "Remove" }).click();
  await expect(count).toHaveCount(0);

  await adminLogin(admin);
  await expect(admin.getByRole("button", { name: "Back" })).toHaveCount(0); // not on the dashboard
  await admin.goto("/admin/notifications");
  await admin.getByLabel("Title *").fill("Store update");
  await admin.getByLabel("Message *").fill("We are open today.");
  await admin.getByRole("button", { name: "Send", exact: true }).click();
  await toast(admin, "Notification sent");
  await admin.getByRole("button", { name: "Back" }).click();
  await expect(admin).toHaveURL(/\/admin$/);

  await shop.goto("/profile");
  const bell = shop.locator("header").getByRole("link", { name: /Notifications/ });
  await expect(shop.getByTestId("bell-dot")).toBeVisible();
  await expect(bell).toBeInViewport();
  await expect(dot).toBeVisible();
  await noOverflow(shop, "/profile");
  await bell.click();
  await shop.getByRole("button", { name: "Mark all as read" }).click();
  await expect(shop.getByTestId("bell-dot")).toHaveCount(0);
  await expect(dot).toHaveCount(0);
});

test("every inner page has one Back arrow; Home and Dashboard have none", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const check = async (path: string, expected: number) => {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    await expect(page.locator("main").getByRole(path === "/admin/login" ? "link" : "button", { name: "Back" }), path).toHaveCount(expected);
  };
  await customerLogin(page, "9666666666");
  const product = (await (await page.request.get("/api/products?q=balm")).json()).rows[0].id;
  const address = await (await page.request.post("/api/addresses", { data: { name: "Back test", phone: "9666666666", line1: "3 Lane", city: "Bahraich", state: "UP", pincode: "271801" } })).json();
  const orderId = (await (await page.request.post("/api/orders", { data: { addressId: address.id, paymentMethod: "COD", idempotencyKey: "back-arrow-test", buyNow: { productId: product, quantity: 1 } } })).json()).id;
  expect(orderId).toBeTruthy();
  await check("/", 0);
  for (const path of ["/categories", "/medicines", `/product/${product}`, "/cart", "/wishlist", "/prescriptions", "/checkout", `/checkout?buy=${product}&qty=1`, "/orders", `/orders/${orderId}`, "/profile", "/addresses", "/notifications", "/help", "/about", "/contact", "/privacy", "/terms", "/login", "/admin/login"])
    await check(path, 1);
  await adminLogin(page);
  await check("/admin", 0);
  const paths = await page.getByRole("navigation", { name: "Admin" }).locator("a").evaluateAll((a) => a.map((x) => x.getAttribute("href")!));
  for (const path of [...paths.filter((p) => p !== "/admin"), `/admin/products/${product}`]) await check(path, 1);
});
