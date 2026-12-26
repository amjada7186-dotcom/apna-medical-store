import { expect, test, type Page } from "@playwright/test";
import ExcelJS from "exceljs";
import AdmZip from "adm-zip";

// Runs after app.spec.ts on the same database (one worker, file order).
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpvqwAAAABJRU5ErkJggg==", "base64");
const toast = (page: Page, text: string | RegExp) => expect(page.getByRole("status")).toContainText(text);
const click = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).first().click();
let errors: string[] = [];
test.beforeEach(({ page }) => {
  errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("dialog", (d) => d.accept(d.type() === "prompt" ? "Not readable" : undefined));
});
test.afterEach(() => expect(errors).toEqual([]));

const open = async (page: Page, name: string) => page.getByRole("navigation", { name: "Admin" }).getByRole("link", { name, exact: true }).click();
async function adminLogin(page: Page) {
  await page.goto("/admin/login");
  await page.getByLabel("Email").fill("owner@test.local");
  await page.getByLabel("Password").fill("test-password-123");
  await click(page, "Login");
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
}

test("supplier, purchase, coupon, staff and branch buttons", async ({ page }) => {
  await adminLogin(page);

  await open(page, "Suppliers");
  await click(page, "Add supplier");
  await page.getByLabel("Name *").fill("UI Supplier");
  await click(page, "Save");
  await click(page, "Edit");
  await page.getByLabel("Phone").fill("9000011111");
  await click(page, "Save");
  await expect(page.getByRole("cell", { name: "9000011111" })).toBeVisible();

  await open(page, "Purchases");
  await page.getByLabel("Product SKU *").fill("UI-1");
  await page.getByLabel("Batch number *").fill("UI-B2");
  await page.getByLabel("Expiry date *").fill("2031-08-31");
  await page.getByLabel("Quantity *").fill("4");
  await page.getByLabel("Cost per unit (₹) *").fill("50");
  await click(page, "Add item");
  await page.getByLabel("Supplier *").selectOption({ label: "UI Supplier" });
  await page.getByLabel("Branch *").selectOption({ label: "Main Store" });
  await page.getByLabel("Supplier invoice number *").fill("INV-77");
  await click(page, "Save purchase");
  await expect(page.getByRole("cell", { name: "INV-77" })).toBeVisible();

  await open(page, "Discounts");
  await click(page, "Add coupon");
  await page.getByLabel("Code *").fill("flat20");
  await page.getByLabel("Type *").selectOption("FLAT");
  await page.getByLabel("Value (% or ₹) *").fill("20");
  await click(page, "Save");
  await expect(page.getByRole("cell", { name: "₹20.00" })).toBeVisible();
  await click(page, "Edit");
  await expect(page.getByLabel("Value (% or ₹) *")).toHaveValue("20");
  await click(page, "Cancel");
  await click(page, "Delete");
  await expect(page.getByText("Nothing to show yet.")).toBeVisible();

  await open(page, "Staff Management");
  await click(page, "Add staff");
  await page.getByLabel("Name *").fill("Pharma");
  await page.getByLabel("Email *").fill("pharma@test.local");
  await page.getByLabel("Role *").selectOption("PHARMACIST");
  await page.getByLabel("Password (blank keeps current)").fill("pharmacist-pass");
  await click(page, "Save");
  await expect(page.getByRole("cell", { name: "pharma@test.local" })).toBeVisible();

  await open(page, "Branch Management");
  await click(page, "Add branch");
  await page.getByLabel("Name *").fill("Temp Branch");
  await click(page, "Save");
  const row = page.getByRole("row", { name: /Temp Branch/ });
  await row.getByRole("button", { name: "Delete" }).click();
  await expect(row).toHaveCount(0);
});

test("import, images, inventory, expiry, barcode, report and profile buttons", async ({ page }) => {
  await adminLogin(page);

  await open(page, "Excel Import");
  const wb = new ExcelJS.Workbook();
  wb.addWorksheet("p").addRows([["sku", "name", "mrp", "price"], ["UI-XL", "Excel Item", 30, 25]]);
  await page.getByLabel("Import file").setInputFiles({ name: "p.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: Buffer.from(await wb.xlsx.writeBuffer()) });
  await click(page, "Import");
  await expect(page.getByTestId("import-result")).toContainText("Imported: 1 new");
  await open(page, "Excel Export");
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Download products" }).click()]);
  expect(file.suggestedFilename()).toBe("products.xlsx");

  await open(page, "Product Images");
  const zip = new AdmZip();
  zip.addFile("UI-XL.png", PNG);
  zip.addFile("UI-XL_2.png", PNG);
  await page.getByLabel("ZIP file").setInputFiles({ name: "i.zip", mimeType: "application/zip", buffer: zip.toBuffer() });
  await click(page, "Upload ZIP");
  await expect(page.getByText("2 added.")).toBeVisible();
  await page.getByRole("row", { name: /UI-XL/ }).getByRole("button", { name: "Manage images" }).click();
  await expect(page.getByTestId("gallery-image")).toHaveCount(2);
  await click(page, "Make main");
  await page.getByTestId("gallery-image").first().locator('input[type="file"]').setInputFiles({ name: "new.png", mimeType: "image/png", buffer: PNG });
  await toast(page, "Image saved");
  await click(page, "Delete");
  await expect(page.getByTestId("gallery-image")).toHaveCount(1);

  await open(page, "Inventory");
  await page.getByLabel("Stock level").selectOption("1");
  await expect(page.getByRole("cell", { name: "Excel Item" }).first()).toBeVisible();

  await open(page, "Batch Management");
  await page.getByRole("row", { name: /UI-B2/ }).getByRole("button", { name: "Adjust" }).click();
  await page.getByLabel("Change (use − to remove) *").fill("-1");
  await page.getByLabel("Reason *").fill("Broken");
  await click(page, "Adjust stock");
  await expect(page.getByRole("row", { name: /UI-B2/ }).getByRole("cell", { name: "3", exact: true })).toBeVisible();

  await open(page, "Expiry Management");
  await page.getByLabel("Period").selectOption("expired");
  await expect(page.getByText("Nothing to show yet.")).toBeVisible();

  await open(page, "Barcode Scanner");
  await page.getByLabel("Barcode").fill("UI-1");
  await click(page, "Look up");
  await expect(page.getByRole("cell", { name: "UI-B2" })).toBeVisible();

  await open(page, "Reports");
  await page.getByLabel("Report *").selectOption("products");
  await click(page, "Show report");
  await expect(page.getByRole("cell", { name: "Browser Test Balm" })).toBeVisible();
  const [report] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Export Excel" }).click()]);
  expect(report.suggestedFilename()).toBe("products-report.xlsx");

  await open(page, "Admin Profile");
  await page.getByLabel("Name *").fill("Store Owner");
  await click(page, "Update name");
  await toast(page, "Saved");
  await open(page, "Activity Logs");
  await expect(page.getByRole("cell", { name: "owner@test.local" }).first()).toBeVisible();
  await click(page, "Logout");
  await expect(page.getByRole("heading", { name: "Staff login" })).toBeVisible();
});

test("UPI payment, notifications, support and customer edit buttons", async ({ browser }) => {
  const shop = await (await browser.newContext()).newPage();
  const admin = await (await browser.newContext()).newPage();
  for (const p of [shop, admin]) { p.on("pageerror", (e) => errors.push(e.message)); p.on("dialog", (d) => d.accept()); }
  await adminLogin(admin);
  await open(admin, "Payment Settings");
  await admin.getByLabel("UPI QR payments").check();
  await admin.getByLabel("UPI ID").fill("store@okbank");
  await click(admin, "Save settings");
  await toast(admin, "Saved");

  await shop.goto("/contact");
  await shop.getByLabel("Your name *").fill("Visitor");
  await shop.getByLabel("Mobile or email *").fill("9222222222");
  await shop.getByLabel("Message *").fill("Do you deliver?");
  await click(shop, "Send");
  await toast(shop, "Message sent");

  await shop.goto("/login");
  await shop.getByLabel("Mobile number").fill("9333333333");
  await click(shop, "Send OTP");
  await shop.getByLabel(/OTP sent to/).fill((await shop.getByTestId("dev-otp").textContent())!);
  await click(shop, "Verify and login");
  await expect(shop.getByRole("button", { name: "Logout" })).toBeVisible();

  await shop.goto("/profile");
  await shop.getByLabel("Name *").fill("Meena");
  await click(shop, "Update profile");
  await toast(shop, "Saved");

  await shop.goto("/addresses");
  for (const [field, value] of [["Full name", "Meena"], ["Mobile", "9333333333"], ["House, street", "3 Lane"], ["City", "Bahraich"], ["State", "UP"], ["Pincode", "271801"]])
    await shop.getByLabel(field).fill(value);
  await click(shop, "Save address");
  await click(shop, "Edit");
  await shop.getByLabel("City").fill("Lucknow");
  await click(shop, "Save address");
  await expect(shop.getByText("Lucknow")).toBeVisible();

  await shop.goto("/medicines?q=balm");
  await click(shop, "Add to cart");
  await toast(shop, "Added to cart");
  await shop.goto("/checkout");
  await shop.getByRole("radio", { name: /Meena/ }).check();
  await shop.getByRole("radio", { name: "UPI QR" }).check();
  await click(shop, "Place order");
  await expect(shop.getByAltText("UPI QR code")).toBeVisible();
  await shop.getByLabel(/UPI reference/).fill("987654321098");
  await click(shop, "Submit payment reference");
  await expect(shop.getByTestId("order-status")).toContainText("Submitted");

  await open(admin, "Payments");
  await click(admin, "Approve");
  await toast(admin, "Payment approved");
  await open(admin, "Delivery");
  await expect(admin.getByRole("heading", { name: "Delivery", exact: true })).toBeVisible();
  await admin.getByLabel("Status", { exact: true }).selectOption("");
  await admin.getByRole("button", { name: "View details" }).first().click();
  await admin.getByLabel("Delivery person *").fill("Ravi");
  await admin.getByLabel("Delivery mobile *").fill("9876500000");
  await click(admin, "Assign delivery");
  await expect(admin.getByRole("cell", { name: "Ravi" })).toBeVisible();

  await shop.getByLabel("Reason for cancellation *").fill("Ordered by mistake");
  await click(shop, "Cancel order");
  await expect(shop.getByTestId("order-status")).toContainText("Cancelled");

  await open(admin, "Notifications");
  await admin.getByLabel("Title *").fill("Festival offer");
  await admin.getByLabel("Message *").fill("Details in store");
  await admin.getByRole("button", { name: "Send", exact: true }).click();
  await toast(admin, "Notification sent");
  await click(admin, "Close");
  await expect(admin.getByRole("cell", { name: "Closed" })).toBeVisible();
  await shop.goto("/notifications");
  await expect(shop.getByText("Festival offer")).toBeVisible();
  await click(shop, "Mark all as read");

  await open(admin, "Invoices");
  await expect(admin.getByRole("link", { name: "Download" }).first()).toBeVisible();
  await open(admin, "Customers");
  const row = admin.getByRole("row", { name: /9333333333/ });
  await row.getByRole("button", { name: "Block" }).click();
  await expect(row.getByRole("button", { name: "Unblock" })).toBeVisible();
});
