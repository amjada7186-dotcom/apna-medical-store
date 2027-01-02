import { spawn, type ChildProcess } from "node:child_process";
import AdmZip from "adm-zip";
import ExcelJS from "exceljs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const BASE = "http://localhost:3100";
let server: ChildProcess;
let log = "";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpvqwAAAABJRU5ErkJggg==", "base64");

function client() {
  let token = "";
  const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const form = body instanceof FormData;
    const res = await fetch(`${BASE}/api${path}`, {
      method, body: form ? body : body === undefined ? undefined : JSON.stringify(body),
      headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body && !form ? { "content-type": "application/json" } : {}), ...headers },
    });
    const type = res.headers.get("content-type") ?? "";
    const data: any = type.includes("json") ? await res.json() : Buffer.from(await res.arrayBuffer());
    if (data?.token) token = data.token;
    return { status: res.status, data, type, headers: res.headers };
  };
  const ok = async (method: string, path: string, body?: unknown) => {
    const r = await call(method, path, body);
    if (r.status !== 200) throw new Error(`${method} ${path} -> ${r.status} ${JSON.stringify(r.data)}`);
    return r.data;
  };
  return { call, ok };
}
type Client = ReturnType<typeof client>;
const upload = (field: string, name: string, data: Buffer | string, extra: Record<string, string> = {}) => {
  const f = new FormData();
  f.append(field, new Blob([new Uint8Array(Buffer.from(data))]), name);
  for (const [k, v] of Object.entries(extra)) f.append(k, v);
  return f;
};
async function customer(phone: string): Promise<Client> {
  const c = client();
  const { devCode } = await c.ok("POST", "/auth/otp/send", { phone });
  await c.ok("POST", "/auth/otp/verify", { phone, code: devCode });
  return c;
}
const addAddress = async (c: Client) => (await c.ok("POST", "/addresses", { name: "Test", phone: "9876543210", line1: "1 Road", city: "Bahraich", state: "UP", pincode: "271801" })).id as number;
let n = 0;
const order = (c: Client, addressId: number, extra: object = {}) => c.call("POST", "/orders", { addressId, paymentMethod: "COD", idempotencyKey: `key-${Date.now()}-${n++}`, ...extra });

const admin = client();
let alice: Client, bob: Client, aliceAddress: number, bobAddress: number, branchId: number;
let syrup: any, rxDrug: any;

const stock = async (id: number) => (await admin.ok("GET", `/products/${id}`)).stock as number;
const makeProduct = async (sku: string, extra: object = {}, qty = 0) => {
  const p = await admin.ok("POST", "/admin/products", { sku, name: `Test ${sku}`, mrp: 12000, price: 10000, ...extra });
  if (qty) await admin.ok("POST", "/admin/batches", { productId: p.id, branchId, batchNo: "B1", expiry: "2031-01-31", quantity: qty });
  return p;
};

beforeAll(async () => {
  server = spawn("bash", ["scripts/test-server.sh"], { detached: true, stdio: "pipe" });
  server.stdout!.on("data", (d) => (log += d));
  server.stderr!.on("data", (d) => (log += d));
  for (let i = 0; i < 120; i++) {
    if (server.exitCode !== null) throw new Error(log);
    if (await fetch(`${BASE}/api/store`).then((r) => r.ok, () => false)) break;
    await new Promise((r) => setTimeout(r, 500));
  }
  await admin.ok("POST", "/auth/admin/login", { email: "owner@test.local", password: "test-password-123" });
  branchId = (await admin.ok("GET", "/admin/branches")).rows[0].id;
  alice = await customer("9000000001");
  bob = await customer("9000000002");
  aliceAddress = await addAddress(alice);
  bobAddress = await addAddress(bob);
  syrup = await makeProduct("SYR-1", { name: "Cough Syrup", gstRate: 12 }, 20);
  rxDrug = await makeProduct("RX-1", { requiresRx: true }, 5);
});
afterAll(() => { if (server?.pid) process.kill(-server.pid); });

describe("authentication and permissions", () => {
  it("rejects wrong passwords and wrong OTPs, and locks OTP after 5 tries", async () => {
    expect((await client().call("POST", "/auth/admin/login", { email: "owner@test.local", password: "nope" })).status).toBe(401);
    const c = client();
    const { devCode } = await c.ok("POST", "/auth/otp/send", { phone: "9000000009" });
    const wrong = devCode === "111111" ? "222222" : "111111";
    for (let i = 0; i < 5; i++) expect((await c.call("POST", "/auth/otp/verify", { phone: "9000000009", code: wrong })).status).toBe(400);
    expect((await c.call("POST", "/auth/otp/verify", { phone: "9000000009", code: devCode })).status).toBe(400);
  });
  it("keeps guests and customers out of every admin endpoint", async () => {
    for (const path of ["dashboard", "products", "orders", "customers", "staff", "logs", "reports/sales", "export/products", "prescriptions"]) {
      expect((await client().call("GET", `/admin/${path}`)).status).toBe(401);
      expect((await alice.call("GET", `/admin/${path}`)).status).toBe(403);
    }
    expect((await alice.call("POST", "/admin/products", {})).status).toBe(403);
    expect((await alice.call("PUT", "/admin/payment-settings", {})).status).toBe(403);
  });
  it("limits staff to their role and ends sessions when access is removed", async () => {
    const s = await admin.ok("POST", "/admin/staff", { name: "Counter", email: "counter@test.local", role: "STAFF", password: "counter-password" });
    const staff = client();
    await staff.ok("POST", "/auth/admin/login", { email: "counter@test.local", password: "counter-password" });
    expect((await staff.call("GET", "/admin/orders")).status).toBe(200);
    for (const path of ["staff", "products", "reports/sales", "logs", "prescriptions"]) expect((await staff.call("GET", `/admin/${path}`)).status).toBe(403);
    await admin.ok("PUT", `/admin/staff/${s.id}`, { name: "Counter", email: "counter@test.local", role: "STAFF", active: false });
    expect((await staff.call("GET", "/admin/orders")).status).toBe(401);
  });
  it("blocks cross-site writes made with the session cookie", async () => {
    const login = await fetch(`${BASE}/api/auth/admin/login`, { method: "POST", body: JSON.stringify({ email: "owner@test.local", password: "test-password-123" }) });
    const cookie = login.headers.get("set-cookie")!.split(";")[0];
    expect(login.headers.get("set-cookie")).toContain("HttpOnly");
    const res = await fetch(`${BASE}/api/admin/categories`, { method: "POST", headers: { cookie, origin: "https://evil.example" }, body: JSON.stringify({ name: "x" }) });
    expect(res.status).toBe(403);
  });
  it("logs out", async () => {
    const c = await customer("9000000003");
    await c.ok("POST", "/auth/logout");
    expect((await c.call("GET", "/cart")).status).toBe(401);
  });
});

describe("catalogue, images and import/export", () => {
  it("creates, edits, searches, filters and deletes; validates input", async () => {
    const cat = await admin.ok("POST", "/admin/categories", { name: "Pain Relief" });
    await admin.ok("PUT", `/admin/categories/${cat.id}`, { name: "Pain Care" });
    const p = await makeProduct("PAIN-1", { categoryId: cat.id, composition: "Paracetamol" });
    expect((await admin.call("POST", "/admin/products", { sku: "BAD", name: "Bad", mrp: 100, price: 200 })).status).toBe(400);
    expect((await admin.call("POST", "/admin/products", { sku: "PAIN-1", name: "Dup", mrp: 100, price: 100 })).status).toBe(409);
    expect((await admin.ok("GET", `/products?q=paracetamol&category=${cat.id}`)).total).toBe(1);
    expect((await admin.ok("GET", `/products?q=paracetamol&inStock=yes`)).total).toBe(0);
    expect((await admin.call("DELETE", `/admin/categories/${cat.id}`)).status).toBe(409);
    await admin.ok("PUT", `/admin/products/${p.id}`, { sku: "PAIN-1", name: "Renamed", mrp: 12000, price: 11000 });
    expect((await admin.ok("GET", `/products/${p.id}`)).categoryId).toBeNull();
    await admin.ok("DELETE", `/admin/products/${p.id}`);
    await admin.ok("DELETE", `/admin/categories/${cat.id}`);
    expect((await admin.call("GET", `/products/${p.id}`)).status).toBe(404);
  });
  it("uploads, reorders, replaces and deletes images, rejecting other files", async () => {
    const two = upload("files", "a.png", PNG);
    two.append("files", new Blob([new Uint8Array(PNG)]), "b.png");
    await admin.ok("POST", `/admin/products/${syrup.id}/images`, two);
    expect((await admin.call("POST", `/admin/products/${syrup.id}/images`, upload("files", "x.png", "<svg onload=alert(1)>"))).status).toBe(400);
    expect((await admin.call("POST", `/admin/products/${syrup.id}/images`, upload("files", "big.png", Buffer.concat([PNG, Buffer.alloc(6e6)])))).status).toBe(413);
    let images = (await admin.ok("GET", `/admin/products/${syrup.id}`)).images;
    expect(images).toHaveLength(2);
    expect((await client().call("GET", `/files/${images[0].fileId}`)).type).toBe("image/png");
    await admin.ok("POST", `/admin/images/${images[1].id}/primary`);
    await admin.ok("PUT", `/admin/images/${images[0].id}`, upload("files", "c.png", PNG));
    await admin.ok("DELETE", `/admin/images/${images[1].id}`);
    images = (await admin.ok("GET", `/admin/products/${syrup.id}`)).images;
    expect(images).toHaveLength(1);
  });
  it("imports images from a ZIP by SKU", async () => {
    const zip = new AdmZip();
    zip.addFile("RX-1.png", PNG);
    zip.addFile("UNKNOWN.png", PNG);
    const r = await admin.ok("POST", "/admin/images/zip", upload("file", "i.zip", zip.toBuffer()));
    expect(r.added).toBe(1);
    expect(r.skipped).toHaveLength(1);
  });
  it("imports CSV all-or-nothing, with dry run and stock", async () => {
    const head = "sku,name,mrp,price,category,batchNo,expiry,quantity\n";
    const good = head + 'CSV-1,"Tablet, 10s",50,45.50,Imported,L1,2031-06-30,7\n';
    const run = (text: string, dryRun = "false") => admin.ok("POST", "/admin/import/products", upload("file", "p.csv", text, { dryRun }));
    expect(await run(good, "true")).toMatchObject({ saved: false, created: 1, errors: [] });
    expect((await admin.ok("GET", "/products?q=Tablet")).total).toBe(0);
    const bad = await run(good + "CSV-2,Bad,10,20,,,,\n");
    expect(bad.saved).toBe(false);
    expect(bad.errors[0]).toMatch(/^Row 3/);
    expect((await admin.ok("GET", "/products?q=Tablet")).total).toBe(0);
    expect(await run(good)).toMatchObject({ saved: true, created: 1 });
    const p = (await admin.ok("GET", "/products?q=Tablet")).rows[0];
    expect(p).toMatchObject({ name: "Tablet, 10s", price: 4550, stock: 7 });
    expect(await run("sku,price\nCSV-1,40\n")).toMatchObject({ saved: true, updated: 1 });
    expect((await admin.ok("GET", `/products/${p.id}`)).price).toBe(4000);
  });
  it("imports and exports Excel and escapes formulas in CSV", async () => {
    const wb = new ExcelJS.Workbook();
    wb.addWorksheet("p").addRows([["sku", "name", "mrp", "price"], ["XL-1", "=HYPERLINK(1)", 20, 18]]);
    expect(await admin.ok("POST", "/admin/import/products", upload("file", "p.xlsx", Buffer.from(await wb.xlsx.writeBuffer())))).toMatchObject({ saved: true });
    const csv = (await admin.ok("GET", "/admin/export/products?format=csv")).toString();
    expect(csv).toContain("\"'=HYPERLINK(1)\"");
    const out = new ExcelJS.Workbook();
    await out.xlsx.load((await admin.ok("GET", "/admin/export/products?format=xlsx")) as never);
    expect(out.worksheets[0].rowCount).toBeGreaterThan(3);
  });
  it("finds a product by barcode", async () => {
    await makeProduct("BAR-1", { barcode: "8901234567890" });
    expect((await admin.ok("GET", "/admin/barcode/8901234567890")).sku).toBe("BAR-1");
    expect((await admin.call("GET", "/admin/barcode/000")).status).toBe(404);
  });
});

describe("inventory and purchases", () => {
  it("adds stock through purchases, blocks expired batches and negative stock", async () => {
    const supplier = await admin.ok("POST", "/admin/suppliers", { name: "Acme Pharma" });
    const p = await makeProduct("PUR-1");
    const body = { supplierId: supplier.id, branchId, invoiceNo: "S-1", items: [{ sku: "PUR-1", batchNo: "Z", expiry: "2031-01-01", quantity: 10, costPrice: 500 }] };
    await admin.ok("POST", "/admin/purchases", body);
    expect((await admin.call("POST", "/admin/purchases", body)).status).toBe(409);
    expect(await stock(p.id)).toBe(10);
    expect((await admin.call("POST", "/admin/batches", { productId: p.id, branchId, batchNo: "OLD", expiry: "2020-01-01", quantity: 5 })).status).toBe(400);
    const batch = (await admin.ok("GET", "/admin/batches?q=PUR-1")).rows[0];
    expect((await admin.call("POST", `/admin/batches/${batch.id}/adjust`, { change: -11, reason: "x" })).status).toBe(409);
    await admin.ok("POST", `/admin/batches/${batch.id}/adjust`, { change: -2, reason: "Damaged" });
    expect(await stock(p.id)).toBe(8);
    expect((await admin.ok("GET", `/admin/movements?product=${p.id}`)).total).toBe(2);
  });
});

describe("orders, stock, payments and invoices", () => {
  it("runs the whole COD lifecycle and syncs to the customer", async () => {
    await alice.ok("PUT", "/cart", { productId: syrup.id, quantity: 3 });
    const before = await stock(syrup.id);
    const o = (await order(alice, aliceAddress)).data;
    expect(o).toMatchObject({ status: "PENDING", subtotal: 30000, deliveryFee: 4000, total: 34000 });
    expect(await stock(syrup.id)).toBe(before - 3);
    expect((await admin.ok("GET", `/admin/orders?q=${o.id}`)).total).toBe(1);
    expect((await alice.call("GET", `/orders/${o.id}/invoice`)).status).toBe(404);
    expect((await admin.call("POST", `/admin/orders/${o.id}/status`, { status: "DELIVERED" })).status).toBe(409);
    await admin.ok("POST", `/admin/orders/${o.id}/delivery`, { deliveryName: "Ravi", deliveryPhone: "9876500000" });
    for (const status of ["CONFIRMED", "PROCESSING", "PACKED", "OUT_FOR_DELIVERY", "DELIVERED"]) await admin.ok("POST", `/admin/orders/${o.id}/status`, { status });
    const seen = await alice.ok("GET", `/orders/${o.id}`);
    expect(seen).toMatchObject({ status: "DELIVERED", paymentStatus: "PAID", deliveryName: "Ravi" });
    expect(seen.events).toHaveLength(6);
    const pdf = await alice.call("GET", `/orders/${o.id}/invoice`);
    expect(pdf.type).toBe("application/pdf");
    expect(pdf.data.subarray(0, 5).toString()).toBe("%PDF-");
    expect((await admin.ok("GET", "/admin/invoices")).rows.filter((i: any) => i.orderId === o.id)).toHaveLength(1);
    expect((await bob.call("GET", `/orders/${o.id}`)).status).toBe(404);
    expect((await bob.call("GET", `/orders/${o.id}/invoice`)).status).toBe(404);
    expect((await alice.ok("GET", "/notifications")).length).toBeGreaterThanOrEqual(6);

    await alice.ok("POST", `/orders/${o.id}/return`, { reason: "Wrong item" });
    await admin.ok("POST", `/admin/orders/${o.id}/status`, { status: "RETURNED", restock: true });
    expect(await stock(syrup.id)).toBe(before);
    expect((await alice.ok("GET", `/orders/${o.id}`)).paymentStatus).toBe("REFUND_DUE");
    await admin.ok("POST", `/admin/orders/${o.id}/payment`, { action: "REFUNDED" });

    expect((await alice.ok("POST", `/orders/${o.id}/reorder`)).skipped).toEqual([]);
    expect((await alice.ok("GET", "/cart")).items[0].quantity).toBe(3);
    await alice.ok("PUT", "/cart", { productId: syrup.id, quantity: 0 });
  });
  it("restocks on cancellation exactly once", async () => {
    const before = await stock(syrup.id);
    await alice.ok("PUT", "/cart", { productId: syrup.id, quantity: 2 });
    const o = (await order(alice, aliceAddress)).data;
    const results = await Promise.all([1, 2].map(() => alice.call("POST", `/orders/${o.id}/cancel`, { reason: "Changed mind" })));
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await stock(syrup.id)).toBe(before);
  });
  it("creates one order for a double-submitted checkout", async () => {
    await alice.ok("PUT", "/cart", { productId: syrup.id, quantity: 1 });
    const body = { addressId: aliceAddress, paymentMethod: "COD", idempotencyKey: "same-key-123456" };
    const [a, b] = await Promise.all([alice.ok("POST", "/orders", body), alice.ok("POST", "/orders", body)]);
    expect(a.id).toBe(b.id);
  });
  it("never oversells when two customers buy the last units at once", async () => {
    const p = await makeProduct("LAST-1", {}, 1);
    await alice.ok("PUT", "/cart", { productId: p.id, quantity: 1 });
    await bob.ok("PUT", "/cart", { productId: p.id, quantity: 1 });
    const results = await Promise.all([order(alice, aliceAddress), order(bob, bobAddress)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await stock(p.id)).toBe(0);
    for (const c of [alice, bob]) await c.ok("PUT", "/cart", { productId: p.id, quantity: 0 });
  });
  it("requires an approved prescription and protects the file", async () => {
    await alice.ok("PUT", "/cart", { productId: rxDrug.id, quantity: 1 });
    expect((await order(alice, aliceAddress)).status).toBe(400);
    expect((await alice.call("POST", "/prescriptions", upload("file", "rx.pdf", "not a pdf"))).status).toBe(400);
    const rx = await alice.ok("POST", "/prescriptions", upload("file", "rx.pdf", "%PDF-1.4 test"));
    expect((await bob.call("GET", `/files/${rx.fileId}`)).status).toBe(404);
    expect((await client().call("GET", `/files/${rx.fileId}`)).status).toBe(404);
    expect((await alice.call("GET", `/files/${rx.fileId}`)).status).toBe(200);
    expect((await order(bob, bobAddress, { prescriptionId: rx.id })).status).toBe(400);
    const o = (await order(alice, aliceAddress, { prescriptionId: rx.id })).data;
    expect((await admin.call("POST", `/admin/orders/${o.id}/status`, { status: "CONFIRMED" })).status).toBe(409);
    await admin.ok("POST", `/admin/prescriptions/${rx.id}`, { status: "APPROVED" });
    await admin.ok("POST", `/admin/orders/${o.id}/status`, { status: "CONFIRMED" });
  });
  it("handles UPI: QR, reference, verification and duplicate reference", async () => {
    await alice.ok("PUT", "/cart", { productId: syrup.id, quantity: 1 });
    expect((await order(alice, aliceAddress, { paymentMethod: "UPI" })).status).toBe(400);
    expect((await admin.call("PUT", "/admin/payment-settings", { codEnabled: true, upiEnabled: true, upiId: "", upiName: "" })).status).toBe(400);
    await admin.ok("PUT", "/admin/payment-settings", { codEnabled: true, upiEnabled: true, upiId: "store@okbank", upiName: "Store" });
    const o = (await order(alice, aliceAddress, { paymentMethod: "UPI" })).data;
    const view = await alice.ok("GET", `/orders/${o.id}`);
    expect(view.upi.qr).toMatch(/^data:image\/png/);
    expect(view.upi.link).toContain("am=140.00");
    expect((await admin.call("POST", `/admin/orders/${o.id}/status`, { status: "CONFIRMED" })).status).toBe(409);
    await alice.ok("POST", `/orders/${o.id}/payment`, { upiRef: "123456789012" });
    await admin.ok("POST", `/admin/orders/${o.id}/payment`, { action: "APPROVE" });
    expect((await admin.call("POST", `/admin/orders/${o.id}/payment`, { action: "APPROVE" })).status).toBe(409);
    await bob.ok("PUT", "/cart", { productId: syrup.id, quantity: 1 });
    const o2 = (await order(bob, bobAddress, { paymentMethod: "UPI" })).data;
    expect((await bob.call("POST", `/orders/${o2.id}/payment`, { upiRef: "123456789012" })).status).toBe(409);
  });
  it("applies coupons on the server and enforces pincodes", async () => {
    const c = await admin.ok("POST", "/admin/discounts", { code: "save10", type: "PERCENT", value: 10, minOrder: 5000 });
    await alice.ok("PUT", "/cart", { productId: syrup.id, quantity: 1 });
    expect(await alice.ok("GET", "/cart?coupon=SAVE10")).toMatchObject({ discount: 1000, total: 13000 });
    expect((await alice.call("GET", "/cart?coupon=NOPE")).status).toBe(400);
    await admin.ok("PUT", "/admin/settings", { deliveryPincodes: "110001" });
    expect((await order(alice, aliceAddress)).status).toBe(400);
    await admin.ok("PUT", "/admin/settings", { deliveryPincodes: "" });
    expect((await order(alice, aliceAddress, { couponCode: "save10" })).data).toMatchObject({ discount: 1000, couponCode: "SAVE10" });
    await admin.ok("DELETE", `/admin/discounts/${c.id}`);
  });
});

describe("local fast delivery", () => {
  // Store at 27.5700, 81.6000. Open all day, so the tests do not depend on the clock.
  const settings = {
    enabled: true, lat: "27.57", lng: "81.6", radiusKm: "10", roadFactor: "1.3", bands: "2 = 10-15\n4 = 20-30\n7 = 30-45\n10 = 45-60", areas: "",
    openTime: "00:00", closeTime: "00:00", sun: true, mon: true, tue: true, wed: true, thu: true, fri: true, sat: true, extraMinutes: 0, maxActiveOrders: 0,
  };
  const save = (patch: object = {}) => admin.call("PUT", "/admin/local-delivery", { ...settings, ...patch });
  const near = { lat: 27.575, lng: 81.6 }, middle = { lat: 27.6, lng: 81.6 }, far = { lat: 27.8, lng: 81.6 };
  const check = (location?: object) => alice.ok("POST", "/local-delivery/check", { addressId: aliceAddress, location });
  const fill = () => alice.ok("PUT", "/cart", { productId: syrup.id, quantity: 1 });
  afterAll(async () => { await save({ enabled: false }); await admin.ok("PUT", "/admin/settings", { deliveryPincodes: "" }); });

  it("is off until the owner turns it on, and only the owner can", async () => {
    expect(await check(near)).toMatchObject({ enabled: false, available: false });
    await fill();
    expect((await order(alice, aliceAddress, { delivery: "LOCAL", location: near })).status).toBe(409);
    expect((await alice.call("PUT", "/admin/local-delivery", settings)).status).toBe(403);
    expect((await save({ lat: "", lng: "" })).status).toBe(400); // no location and no areas
    expect((await save({ bands: "near = fast" })).status).toBe(400);
    expect((await save()).status).toBe(200);
  });

  it("estimates by distance and refuses places outside the area", async () => {
    expect(await check(near)).toMatchObject({ available: true, minMinutes: 10, maxMinutes: 15 });
    expect(await check(middle)).toMatchObject({ available: true, minMinutes: 30, maxMinutes: 45 });
    expect(await check(far)).toMatchObject({ available: false });
    expect(await check()).toMatchObject({ available: false, reason: expect.stringContaining("Share your location") });
    expect((await order(alice, aliceAddress, { delivery: "LOCAL", location: far })).status).toBe(409);
    await save({ extraMinutes: 10 });
    expect(await check(near)).toMatchObject({ minMinutes: 20, maxMinutes: 25 });
    await save({ openTime: "00:00", closeTime: "00:01", sun: false, mon: false, tue: false, wed: false, thu: false, fri: false, sat: false });
    expect((await check(near)).reason).toContain("closed");
  });

  it("uses listed pincodes when the customer does not share a location", async () => {
    await save({ areas: "271801 = 3" });
    expect(await check()).toMatchObject({ available: true, source: "area", minMinutes: 20, maxMinutes: 30 });
    await save({ areas: "110001 = 3" });
    expect(await check(near)).toMatchObject({ available: false });
  });

  it("places local and PIN code orders independently, with the same charges", async () => {
    await save();
    await fill();
    const local = await order(alice, aliceAddress, { delivery: "LOCAL", location: near });
    expect(local.status).toBe(200);
    expect(local.data.address.localDelivery).toEqual({ method: "LOCAL_FAST", distanceKm: 0.7, minMinutes: 10, maxMinutes: 15 });
    await fill();
    const pin = await order(alice, aliceAddress, { delivery: "PIN" });
    expect(pin.status).toBe(200);
    expect(pin.data.address.localDelivery).toBeUndefined();
    expect([pin.data.total, pin.data.deliveryFee]).toEqual([local.data.total, local.data.deliveryFee]);
    const listed = (await admin.ok("GET", "/admin/local-delivery/orders")).rows.map((r: any) => r.id);
    expect(listed).toContain(local.data.id);
    expect(listed).not.toContain(pin.data.id);
    expect((await alice.call("GET", "/admin/local-delivery/orders")).status).toBe(403);
  });

  it("pauses when busy and never loosens the existing PIN code list", async () => {
    await save({ maxActiveOrders: 1 }); // one local order is still open
    expect((await check(near)).reason).toContain("busy");
    await save();
    await admin.ok("PUT", "/admin/settings", { deliveryPincodes: "110001" });
    expect(await check(near)).toMatchObject({ available: false });
    await fill();
    expect((await order(alice, aliceAddress)).status).toBe(400); // PIN delivery behaves as before
    await alice.ok("PUT", "/cart", { productId: syrup.id, quantity: 0 });
  });
});

describe("buy now", () => {
  const cartOf = async () => (await alice.ok("GET", "/cart")).items.map((i: any) => [i.productId, i.quantity]);
  it("orders only the chosen product and leaves the cart as it was", async () => {
    const other = await makeProduct("BN-CART", {}, 5), chosen = await makeProduct("BN-ONE", { price: 20000, mrp: 20000 }, 5);
    await alice.ok("PUT", "/cart", { productId: other.id, quantity: 2 });
    const before = await cartOf();

    const preview = await alice.ok("GET", `/buy-now?productId=${chosen.id}&quantity=2`);
    expect(preview.items.map((i: any) => [i.productId, i.quantity])).toEqual([[chosen.id, 2]]);
    expect(preview.subtotal).toBe(40000);

    const placed = await order(alice, aliceAddress, { buyNow: { productId: chosen.id, quantity: 2 } });
    expect(placed.status).toBe(200);
    const saved = await alice.ok("GET", `/orders/${placed.data.id}`);
    expect(saved.items.map((i: any) => [i.productId, i.quantity])).toEqual([[chosen.id, 2]]);
    expect([saved.total, saved.deliveryFee]).toEqual([preview.total, preview.deliveryFee]);
    expect(await cartOf()).toEqual(before);
    expect(await stock(chosen.id)).toBe(3);
    expect(await stock(other.id)).toBe(5);

    expect((await order(alice, aliceAddress, { buyNow: { productId: chosen.id, quantity: 4 } })).status).toBe(409); // only 3 left
    expect((await order(alice, aliceAddress, { buyNow: { productId: chosen.id, quantity: 0 } })).status).toBe(400);
    expect(await cartOf()).toEqual(before);
    await alice.ok("PUT", "/cart", { productId: other.id, quantity: 0 });
  });
});

describe("remaining screens' endpoints", () => {
  it("wishlist, address edit/delete, profile", async () => {
    await alice.ok("PUT", "/wishlist", { productId: syrup.id, saved: true });
    expect(await alice.ok("GET", "/wishlist")).toHaveLength(1);
    await alice.ok("PUT", "/wishlist", { productId: syrup.id, saved: false });
    const a = await addAddress(alice);
    expect((await bob.call("DELETE", `/addresses/${a}`)).status).toBe(404);
    await alice.ok("DELETE", `/addresses/${a}`);
    await alice.ok("PUT", "/me", { name: "Alice", email: "alice@test.local" });
  });
  it("support, broadcast, branches, reports, dashboard, logs, password", async () => {
    await client().ok("POST", "/tickets", { name: "V", contact: "9000000000", message: "Hello" });
    const t = (await admin.ok("GET", "/admin/tickets")).rows[0];
    await admin.ok("POST", `/admin/tickets/${t.id}/close`);
    expect((await admin.ok("POST", "/admin/notifications", { title: "Offer", body: "Hi" })).sent).toBeGreaterThan(1);
    await alice.ok("POST", "/notifications/read");
    const b = await admin.ok("POST", "/admin/branches", { name: "Second" });
    await admin.ok("PUT", `/admin/branches/${b.id}`, { name: "Second Branch" });
    await admin.ok("DELETE", `/admin/branches/${b.id}`);
    expect((await admin.call("DELETE", `/admin/branches/${branchId}`)).status).toBe(400);
    for (const type of ["sales", "products", "gst", "stock"]) {
      expect(Array.isArray((await admin.ok("GET", `/admin/reports/${type}`)).rows)).toBe(true);
      expect((await admin.call("GET", `/admin/reports/${type}?format=xlsx`)).status).toBe(200);
    }
    expect((await admin.ok("GET", "/admin/dashboard")).ordersToday).toBeGreaterThan(0);
    expect((await admin.ok("GET", "/admin/logs")).total).toBeGreaterThan(10);
    const customers = await admin.ok("GET", "/admin/customers?q=9000000002");
    await admin.ok("POST", `/admin/customers/${customers.rows[0].id}/active`, { active: false });
    expect((await bob.call("GET", "/cart")).status).toBe(401);
    expect((await admin.call("PUT", "/me/password", { current: "wrong", next: "new-password-456" })).status).toBe(400);
    await admin.ok("PUT", "/me/password", { current: "test-password-123", next: "new-password-456" });
  });
});

describe("prescription requests, pharmacist approval and quotations", () => {
  let cara: Client, dev: Client, pharma: Client, unverified: Client, counter: Client;
  let caraAddress: number, med: any, pharmaId: number;
  const today = () => new Date(Date.now() + 5.5 * 36e5).toISOString().slice(0, 10);
  const daysAgo = (d: number) => new Date(Date.now() + 5.5 * 36e5 - d * 864e5).toISOString().slice(0, 10);
  const pages = (fields: Record<string, string>, ...files: [string, Buffer | string][]) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(fields)) f.append(k, v);
    for (const [name, data] of files) f.append("files", new Blob([new Uint8Array(Buffer.from(data))]), name);
    return f;
  };
  const submit = async (c: Client, addressId: number) => (await c.ok("POST", "/rx", pages({ patientName: "Test Patient", mobile: "9876543210", addressId: String(addressId), notes: "Morning please" }, ["rx.png", PNG], ["rx2.pdf", "%PDF-1.4 test"]))) as { id: number; code: string };
  const approval = (extra: any = {}, line: any = {}) => ({
    lines: [{ productId: med.id, quantity: 3, price: 9000, strength: "500 mg", form: "Tablet", schedule: "H", ...line }],
    prescription: { doctorName: "Dr Test", doctorRegNo: "UP-123", date: today(), course: "ACUTE" },
    checks: { genuine: true, noRestricted: true, district: true }, note: "", ...extra,
  });
  const titles = async (c: Client) => (await c.ok("GET", "/notifications")).map((x: any) => x.title as string);
  const staffLogin = async (role: string, email: string) => {
    const u = await admin.ok("POST", "/admin/staff", { name: `Rx ${role}`, email, role, password: "staff-password-1" });
    const c = client();
    await c.ok("POST", "/auth/admin/login", { email, password: "staff-password-1" });
    return { c, id: u.id as number };
  };

  beforeAll(async () => {
    cara = await customer("9000000021");
    dev = await customer("9000000022");
    caraAddress = await addAddress(cara);
    ({ c: pharma, id: pharmaId } = await staffLogin("PHARMACIST", "rx-pharma@test.local"));
    unverified = (await staffLogin("PHARMACIST", "rx-new@test.local")).c;
    counter = (await staffLogin("STAFF", "rx-counter@test.local")).c;
    med = await makeProduct("RXQ-1", { name: "Quoted Medicine", requiresRx: true, gstRate: 12 }, 10);
  });

  it("validates uploads and keeps prescription files private", async () => {
    const fields = { patientName: "P", mobile: "9876543210", addressId: String(caraAddress) };
    expect((await client().call("POST", "/rx", pages(fields, ["rx.png", PNG]))).status).toBe(401);
    expect((await cara.call("POST", "/rx", pages(fields, ["virus.png", "MZ not an image"]))).status).toBe(400);
    expect((await cara.call("POST", "/rx", pages(fields))).status).toBe(400);
    expect((await cara.call("POST", "/rx", pages({ ...fields, mobile: "123" }, ["rx.png", PNG]))).status).toBe(400);
    expect((await dev.call("POST", "/rx", pages(fields, ["rx.png", PNG]))).status).toBe(400); // someone else's address
    expect((await cara.call("POST", "/rx", pages(fields, ["big.pdf", Buffer.concat([Buffer.from("%PDF-"), Buffer.alloc(5 * 1024 * 1024)])]))).status).toBe(413);
    expect((await cara.ok("GET", "/rx")).total).toBe(0); // failed uploads leave nothing behind

    const { id, code } = await submit(cara, caraAddress);
    expect(code).toBe(`RX-${String(id).padStart(6, "0")}`);
    const file = (await cara.ok("GET", `/rx/${id}`)).files[0].id;
    for (const [who, status] of [[cara, 200], [pharma, 200], [admin, 200], [dev, 404], [counter, 404], [client(), 404]] as const)
      expect((await who.call("GET", `/files/${file}`)).status).toBe(status);
    expect((await dev.call("GET", `/rx/${id}`)).status).toBe(404);
    expect((await dev.call("POST", `/rx/${id}/confirm`, { paymentMethod: "COD", expectedTotal: 0 })).status).toBe(404);
    for (const who of [cara, counter]) expect((await who.call("GET", "/admin/rx")).status).toBe(403);
    expect((await cara.call("POST", `/admin/rx/${id}/approve`, approval())).status).toBe(403);
    expect(await titles(cara)).toContain(`Prescription ${code} submitted`);
  });

  it("lets only a verified registered pharmacist review, and refuses restricted or stale prescriptions", async () => {
    const { id } = await submit(cara, caraAddress);
    for (const who of [admin, pharma, unverified]) {
      expect((await who.call("POST", `/admin/rx/${id}/approve`, approval())).status).toBe(403);
      expect((await who.call("POST", `/admin/rx/${id}/reject`, { reason: "no" })).status).toBe(403);
    }
    const record = { regNo: "up-999", council: "UP Pharmacy Council", checked: true };
    expect((await pharma.call("PUT", `/admin/rx/pharmacists/${pharmaId}`, record)).status).toBe(403);
    expect((await admin.call("PUT", `/admin/rx/pharmacists/${pharmaId}`, { ...record, checked: false })).status).toBe(400);
    await admin.ok("PUT", `/admin/rx/pharmacists/${pharmaId}`, record);
    expect((await pharma.ok("GET", `/admin/rx/${id}`)).canReview).toBe(true);
    expect((await admin.ok("GET", `/admin/rx/${id}`)).canReview).toBe(false);
    expect((await admin.call("POST", `/admin/rx/${id}/approve`, approval())).status).toBe(403);

    const refuse = async (body: object, status: number) => expect((await pharma.call("POST", `/admin/rx/${id}/approve`, body)).status).toBe(status);
    for (const schedule of ["H1", "X", "NARCOTIC"]) await refuse(approval({}, { schedule }), 409);
    await refuse(approval({}, { schedule: undefined }), 400);
    await refuse(approval({ checks: { genuine: true, noRestricted: false, district: true } }), 400);
    await refuse(approval({ prescription: { doctorName: "D", doctorRegNo: "1", date: daysAgo(8), course: "ACUTE" } }), 409);
    await refuse(approval({ prescription: { doctorName: "D", doctorRegNo: "1", date: daysAgo(31), course: "CHRONIC" } }), 409);
    await refuse(approval({ prescription: { doctorName: "D", doctorRegNo: "1", date: daysAgo(-1), course: "ACUTE" } }), 400);
    await refuse(approval({}, { price: 12001 }), 400);
    await refuse(approval({}, { quantity: 11 }), 409);
    expect((await cara.ok("GET", `/rx/${id}`)).status).toBe("SUBMITTED");

    await pharma.ok("POST", `/admin/rx/${id}/reject`, { reason: "Not readable" });
    const r = await cara.ok("GET", `/rx/${id}`);
    expect([r.status, r.reason]).toEqual(["REJECTED", "Not readable"]);
    expect((await pharma.call("POST", `/admin/rx/${id}/approve`, approval())).status).toBe(409);
    expect((await cara.call("POST", `/rx/${id}/confirm`, { paymentMethod: "COD", expectedTotal: 0 })).status).toBe(409);
  });

  it("quotes, takes changes, and creates a COD order with invoice only on confirmation", async () => {
    const other = await makeProduct("RXQ-CART", {}, 3);
    await cara.ok("PUT", "/cart", { productId: other.id, quantity: 1 });
    const cartBefore = JSON.stringify((await cara.ok("GET", "/cart")).items.map((i: any) => [i.productId, i.quantity]));
    const { id, code } = await submit(cara, caraAddress);
    expect((await pharma.ok("GET", `/admin/rx/${id}`)).reused.length).toBeGreaterThan(0);

    await pharma.ok("POST", `/admin/rx/${id}/start`);
    await pharma.ok("POST", `/admin/rx/${id}/message`, { text: "Which strength?", clarify: true });
    expect((await cara.ok("GET", `/rx/${id}`)).status).toBe("CLARIFICATION");
    await cara.ok("POST", `/rx/${id}/reply`, pages({ text: "500 mg" }));
    expect((await cara.ok("GET", `/rx/${id}`)).status).toBe("UNDER_REVIEW");

    await pharma.ok("POST", `/admin/rx/${id}/approve`, approval());
    let r = await cara.ok("GET", `/rx/${id}`);
    const fee = (await cara.ok("GET", "/store")).freeDeliveryAbove > 27000 ? (await cara.ok("GET", "/store")).deliveryFee : 0;
    expect(r.quote).toMatchObject({ mrpTotal: 36000, discount: 9000, subtotal: 27000, gst: 2893, deliveryFee: fee, total: 27000 + fee });
    expect(r.order).toBeNull();
    expect(await stock(med.id)).toBe(10);
    expect(await titles(cara)).toContain("Please confirm your order");

    await cara.ok("POST", `/rx/${id}/changes`, { text: "Only 2 please" });
    expect((await cara.ok("GET", `/rx/${id}`)).quote).toBeNull();
    expect((await cara.call("POST", `/rx/${id}/confirm`, { paymentMethod: "COD", expectedTotal: r.quote.total })).status).toBe(409);
    await pharma.ok("POST", `/admin/rx/${id}/approve`, approval({}, { quantity: 2 }));
    r = await cara.ok("GET", `/rx/${id}`);
    expect(r.quote.subtotal).toBe(18000);
    expect((await cara.call("POST", `/rx/${id}/confirm`, { paymentMethod: "COD", expectedTotal: 1 })).status).toBe(409);

    const done = await cara.ok("POST", `/rx/${id}/confirm`, { paymentMethod: "COD", expectedTotal: r.quote.total });
    expect((await cara.ok("POST", `/rx/${id}/confirm`, { paymentMethod: "COD", expectedTotal: r.quote.total })).orderId).toBe(done.orderId);
    expect(await stock(med.id)).toBe(8);
    const o = await cara.ok("GET", `/orders/${done.orderId}`);
    expect([o.status, o.total, o.items[0].quantity, !!o.invoice]).toEqual(["CONFIRMED", r.quote.total, 2, true]);
    const pdf = await cara.call("GET", `/orders/${done.orderId}/invoice`);
    expect([pdf.status, pdf.type, pdf.data.subarray(0, 4).toString()]).toEqual([200, "application/pdf", "%PDF"]);
    expect((await dev.call("GET", `/orders/${done.orderId}/invoice`)).status).toBe(404);
    expect((await admin.ok("GET", `/admin/invoices?q=${done.orderId}`)).total).toBe(1);
    expect(await titles(cara)).toEqual(expect.arrayContaining([`Prescription ${code} approved`, `Order #${done.orderId} confirmed`, `Invoice ready for order #${done.orderId}`]));
    expect(JSON.stringify((await cara.ok("GET", "/cart")).items.map((i: any) => [i.productId, i.quantity]))).toBe(cartBefore);

    for (const status of ["PROCESSING", "PACKED", "OUT_FOR_DELIVERY", "DELIVERED"]) await admin.ok("POST", `/admin/orders/${done.orderId}/status`, { status });
    expect((await cara.ok("GET", `/rx/${id}`)).order).toMatchObject({ status: "DELIVERED", paymentStatus: "PAID" });
    expect((await cara.ok("GET", "/rx")).rows.find((x: any) => x.id === id).orderStatus).toBe("DELIVERED");
  });

  it("keeps a UPI prescription order unconfirmed until the payment is verified", async () => {
    await admin.ok("PUT", "/admin/payment-settings", { codEnabled: true, upiEnabled: true, upiId: "store@okbank", upiName: "Store" });
    const { id } = await submit(cara, caraAddress);
    await pharma.ok("POST", `/admin/rx/${id}/approve`, approval({}, { quantity: 1 }));
    const total = (await cara.ok("GET", `/rx/${id}`)).quote.total;
    const { orderId } = await cara.ok("POST", `/rx/${id}/confirm`, { paymentMethod: "UPI", expectedTotal: total });
    expect((await cara.ok("GET", `/orders/${orderId}`)).status).toBe("PENDING");
    expect((await cara.call("GET", `/orders/${orderId}/invoice`)).status).toBe(404);
    expect((await admin.call("POST", `/admin/orders/${orderId}/status`, { status: "CONFIRMED" })).status).toBe(409);
    await cara.ok("POST", `/orders/${orderId}/payment`, { upiRef: "555566667777" });
    await admin.ok("POST", `/admin/orders/${orderId}/payment`, { action: "APPROVE" });
    await admin.ok("POST", `/admin/orders/${orderId}/status`, { status: "CONFIRMED" });
    expect((await cara.call("GET", `/orders/${orderId}/invoice`)).status).toBe(200);
    expect(await titles(cara)).toContain(`Invoice ready for order #${orderId}`);
  });

  it("does not confirm a quotation when the stock has gone", async () => {
    const { id } = await submit(cara, caraAddress);
    const left = await stock(med.id);
    await pharma.ok("POST", `/admin/rx/${id}/approve`, approval({}, { quantity: left }));
    const total = (await cara.ok("GET", `/rx/${id}`)).quote.total;
    const batch = (await admin.ok("GET", "/admin/batches?q=Quoted")).rows.find((b: any) => b.productId === med.id);
    await admin.ok("POST", `/admin/batches/${batch.id}/adjust`, { change: -1, reason: "Damaged" });
    expect((await cara.call("POST", `/rx/${id}/confirm`, { paymentMethod: "COD", expectedTotal: total })).status).toBe(409);
    expect((await cara.ok("GET", `/rx/${id}`)).status).toBe("QUOTED");
    expect(await stock(med.id)).toBe(left - 1);
  });

  it("shows an upload-form prescription in the request queue at once, without copying it", async () => {
    const nia = await customer("9000000023");
    const queue = () => pharma.ok("GET", "/admin/rx");
    const requests = (await queue()).total;
    const f = new FormData();
    f.append("file", new Blob([new Uint8Array(PNG)]), "rx.png");
    const p = await nia.ok("POST", "/prescriptions", f);
    const q = await queue();
    expect(q.uploads.find((u: any) => u.id === p.id)).toMatchObject({ fileId: p.fileId, mime: "image/png", phone: "9000000023" });
    expect(q.total).toBe(requests); // no second record was made
    expect((await pharma.ok("GET", "/admin/rx?status=SUBMITTED")).uploads.map((u: any) => u.id)).toContain(p.id);
    expect((await pharma.ok("GET", "/admin/rx?status=QUOTED")).uploads).toEqual([]);
    expect((await nia.call("GET", "/admin/rx")).status).toBe(403);
    await pharma.ok("POST", `/admin/prescriptions/${p.id}`, { status: "APPROVED", note: "" });
    expect((await queue()).uploads.map((u: any) => u.id)).not.toContain(p.id);
    expect((await nia.ok("GET", "/prescriptions"))[0]).toMatchObject({ id: p.id, status: "APPROVED" });

    const address = await addAddress(nia);
    const sent = await submit(nia, address);
    const after = await queue();
    expect(after.total).toBe(requests + 1);
    expect(after.rows.filter((r: any) => r.id === sent.id)).toHaveLength(1);
  });
});

describe("pack sizes, related products, PIN check and WhatsApp", () => {
  let main: any, small: any, care: any;
  const future = { batchNo: "S1", expiry: "2031-06-30" };

  it("adds sizes with their own price and stock, and keeps them off the product list", async () => {
    care = await admin.ok("POST", "/admin/categories", { name: "Syrups Test" });
    main = await makeProduct("VAR-1", { name: "Vita Syrup", packSize: "100 ml", mrp: 5500, price: 5000, categoryId: care.id }, 20);
    small = await admin.ok("POST", `/admin/products/${main.id}/sizes`, { size: "200 ml", mrp: 10000, price: 9000, quantity: 10, ...future });
    expect(small.name).toBe("Vita Syrup (200 ml)");
    expect((await admin.call("POST", `/admin/products/${main.id}/sizes`, { size: "200 ML", mrp: 100, price: 100 })).status).toBe(409);
    expect((await admin.call("POST", `/admin/products/${main.id}/sizes`, { size: "100 ml", mrp: 100, price: 100 })).status).toBe(409);
    expect((await admin.call("POST", `/admin/products/${main.id}/sizes`, { size: "250 ml", mrp: 100, price: 200 })).status).toBe(400);
    expect((await admin.call("POST", `/admin/products/${main.id}/sizes`, { size: "250 ml", mrp: 200, price: 100, quantity: 2 })).status).toBe(400);
    expect((await alice.call("POST", `/admin/products/${main.id}/sizes`, { size: "250 ml", mrp: 200, price: 100 })).status).toBe(403);
    const list = await client().ok("GET", "/products?q=Vita");
    expect(list.rows.map((p: any) => p.id)).toEqual([main.id]);
    expect(list.rows[0].sizeCount).toBe(2);
    const detail = await client().ok("GET", `/products/${small.id}`);
    expect(detail.mainId).toBe(main.id);
    expect(detail.sizes.map((s: any) => [s.packSize, s.price, s.mrp, s.stock])).toEqual([["100 ml", 5000, 5500, 20], ["200 ml", 9000, 10000, 10]]);
  });

  it("keeps the chosen size in the cart, the order and the stock count", async () => {
    const carol = await customer("9000000071"), home = await addAddress(carol); // earlier tests sign bob out
    await carol.ok("PUT", "/cart", { productId: main.id, quantity: 1 });
    const cart = await carol.ok("PUT", "/cart", { productId: small.id, quantity: 2 });
    expect(cart.items.filter((i: any) => [main.id, small.id].includes(i.productId)).map((i: any) => [i.product.name, i.product.price, i.quantity]))
      .toEqual([["Vita Syrup", 5000, 1], ["Vita Syrup (200 ml)", 9000, 2]]);
    const placed = await order(carol, home);
    expect(placed.status).toBe(200);
    const saved = await carol.ok("GET", `/orders/${placed.data.id}`);
    expect(saved.items.map((i: any) => i.name)).toContain("Vita Syrup (200 ml)");
    expect([await stock(main.id), await stock(small.id)]).toEqual([19, 8]);
  });

  it("applies the main product's prescription rule to every size, and edits or removes sizes", async () => {
    const base = { sku: "VAR-1", name: "Vita Syrup", packSize: "100 ml", mrp: 5500, price: 5000, categoryId: care.id };
    await admin.ok("PUT", `/admin/products/${main.id}`, { ...base, requiresRx: true, offer: "Monsoon offer", strength: "5 mg/ml" });
    let size = await admin.ok("GET", `/admin/products/${small.id}`);
    expect([size.requiresRx, size.offer, size.strength, size.price]).toEqual([true, "Monsoon offer", "5 mg/ml", 9000]);
    // Editing the size itself cannot switch the rule off.
    await admin.ok("PUT", `/admin/products/${small.id}`, { sku: size.sku, name: "Other", packSize: "200 ml", mrp: 10000, price: 8800, requiresRx: false });
    size = await admin.ok("GET", `/admin/products/${small.id}`);
    expect([size.requiresRx, size.name, size.price]).toEqual([true, "Vita Syrup (200 ml)", 8800]);
    await admin.ok("PUT", `/admin/products/${main.id}`, base);
    expect((await admin.ok("GET", `/admin/products/${main.id}`)).offer).toBe("Monsoon offer"); // not sent, so unchanged
    await admin.ok("PUT", `/admin/sizes/${small.id}`, { size: "200 ml", mrp: 10000, price: 9500, quantity: 5, ...future });
    expect(await stock(small.id)).toBe(13);
    const spare = await admin.ok("POST", `/admin/products/${main.id}/sizes`, { size: "300 ml", mrp: 200, price: 100 });
    expect((await admin.ok("DELETE", `/admin/products/${spare.id}`)).archived).toBe(false);
    await admin.ok("DELETE", `/admin/products/${main.id}`); // sold before, so hidden with all its sizes
    expect((await client().call("GET", `/products/${small.id}`)).status).toBe(404);
    expect((await admin.ok("GET", `/admin/products/${small.id}`)).active).toBe(false);
  });

  it("suggests in-stock products from the same category and the owner's picks, never prescription ones by itself", async () => {
    const a = await makeProduct("REL-A", { categoryId: care.id }, 5);
    const b = await makeProduct("REL-B", { categoryId: care.id }, 5);
    await makeProduct("REL-EMPTY", { categoryId: care.id });
    await makeProduct("REL-RX", { categoryId: care.id, requiresRx: true }, 5);
    const pick = await makeProduct("REL-PICK", {}, 5);
    const names = async () => (await client().ok("GET", `/products/${a.id}/related`)).map((p: any) => p.id);
    expect(await names()).toEqual([b.id]);
    await admin.ok("PUT", `/admin/products/${a.id}/related`, { relatedIds: [pick.id, a.id] });
    expect(await names()).toEqual([pick.id, b.id]);
  });

  it("answers the PIN check only from the saved delivery list", async () => {
    const check = (pin: string) => client().ok("GET", `/delivery-check?pincode=${pin}`);
    const before = await admin.ok("GET", "/store");
    await admin.ok("PUT", "/admin/settings", { ...before, deliveryPincodes: "" });
    expect((await check("271801")).status).toBe("UNKNOWN");
    await admin.ok("PUT", "/admin/settings", { ...before, deliveryPincodes: "271801" });
    expect((await check("271801")).status).toBe("AVAILABLE");
    expect((await check("110001")).status).toBe("NOT_AVAILABLE");
    expect((await client().call("GET", "/delivery-check?pincode=12")).status).toBe(400);
    await admin.ok("PUT", "/admin/settings", before);
  });

  it("serves the WhatsApp button settings and lets only the owner change them", async () => {
    expect(await client().ok("GET", "/whatsapp")).toEqual({ enabled: true, number: "9415706512", message: "Hello Apna Medical Store, I need help regarding my order/product." });
    const next = { enabled: false, number: "9000000000", message: "Hi" };
    expect((await alice.call("PUT", "/admin/whatsapp", next)).status).toBe(403);
    expect((await admin.call("PUT", "/admin/whatsapp", { ...next, number: "123" })).status).toBe(400);
    await admin.ok("PUT", "/admin/whatsapp", next);
    expect(await client().ok("GET", "/whatsapp")).toEqual(next);
    await admin.ok("PUT", "/admin/whatsapp", { enabled: true, number: "9415706512", message: "Hello Apna Medical Store, I need help regarding my order/product." });
  });
});
