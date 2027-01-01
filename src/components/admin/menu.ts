/** [slug, title, permission] — a staff member sees only the entries their role allows. */
export const MENU: [string, string, string | null][] = [
  ["", "Dashboard", "dashboard"], ["products", "Products", "catalog"], ["products/new", "Add Product", "catalog"], ["categories", "Categories", "catalog"],
  ["images", "Product Images", "catalog"], ["csv-import", "CSV Import", "catalog"], ["excel-import", "Excel Import", "catalog"], ["csv-export", "CSV Export", "catalog"], ["excel-export", "Excel Export", "catalog"],
  ["barcode", "Barcode Scanner", "inventory"], ["inventory", "Inventory", "inventory"], ["batches", "Batch Management", "inventory"], ["expiry", "Expiry Management", "inventory"],
  ["purchases", "Purchases", "purchases"], ["suppliers", "Suppliers", "purchases"], ["customers", "Customers", "customers"], ["orders", "Orders", "orders"],
  ["prescriptions", "Prescriptions", "prescriptions"], ["prescription-requests", "Prescription Requests", "prescriptions"], ["payments", "Payments", "payments"], ["invoices", "Invoices", "orders"], ["delivery", "Delivery", "delivery"], ["local-delivery", "Local Delivery", "delivery"],
  ["discounts", "Discounts", "discounts"], ["reports", "Reports", "reports"], ["staff", "Staff Management", "owner"], ["branches", "Branch Management", "owner"],
  ["settings", "Store Settings", "owner"], ["payment-settings", "Payment Settings", "owner"], ["notifications", "Notifications", "support"],
  ["logs", "Activity Logs", "owner"], ["profile", "Admin Profile", null],
];
