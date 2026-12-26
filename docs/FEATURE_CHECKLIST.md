# Feature checklist

- **VERIFIED** – used through the screens in a real browser (Chromium) test that passed
- **TESTED** – passed API tests; that screen's button was not clicked in a browser
- **IMPLEMENTED** – written, not tested
- **NOT STARTED** / **BLOCKED**

## Customer website
| Feature | Status |
|---|---|
| All 16 customer pages open on phone, tablet and desktop widths | VERIFIED |
| OTP login and logout (test mode) | VERIFIED |
| Real SMS delivery | BLOCKED – needs an SMS gateway account |
| Search, product page, add to cart, quantity, remove | VERIFIED |
| Category / prescription / stock filters, sorting | TESTED (search, category, stock); IMPLEMENTED (prescription filter, sorting) |
| Wishlist add / remove | VERIFIED add; TESTED remove |
| Addresses add, edit / delete | VERIFIED add, edit; TESTED delete |
| Checkout with COD and UPI QR, UTR submission | VERIFIED |
| Coupons, delivery pincodes | TESTED |
| Prescription upload (image) | VERIFIED; PDF TESTED |
| Orders: tracking, invoice download, reorder, cancel | VERIFIED |
| Return request | TESTED |
| Profile update, notifications, contact form | VERIFIED |
| Print buttons | IMPLEMENTED |
| Installable PWA and offline page | IMPLEMENTED |

## Admin dashboard
| Feature | Status |
|---|---|
| All 30 menu pages open on three screen sizes; admin login, logout | VERIFIED |
| Role permissions, session ending, cross-site protection | TESTED |
| Add product, delete product, search | VERIFIED; Update product TESTED |
| Image upload, replace, delete, main image, ZIP import | VERIFIED |
| CSV and Excel import and export | VERIFIED |
| Categories | VERIFIED add; TESTED edit, delete |
| Suppliers, purchases, coupons, staff, branches | VERIFIED |
| Batches add and adjust, low stock filter | VERIFIED |
| Expiry list and filter | VERIFIED; Write off button IMPLEMENTED |
| Barcode lookup by typing / USB scanner | VERIFIED |
| Camera barcode scanning | IMPLEMENTED – needs a phone and a browser with BarcodeDetector |
| Order processing to delivery, delivery assignment | VERIFIED |
| Cancel / return buttons for staff | TESTED |
| Payment approve | VERIFIED; reject and mark refunded IMPLEMENTED / TESTED |
| Prescription reject | VERIFIED; approve TESTED |
| Invoices, reports and report export | VERIFIED (contents of GST figures need your accountant's review) |
| Store and payment settings, broadcast, support messages, activity log | VERIFIED |
| Customer block | VERIFIED; unblock IMPLEMENTED |
| Change password | TESTED |

## Order and stock safety
Tested: no overselling under simultaneous orders; double submit creates one order; cancellation restocks once.
Implemented, without a dedicated test: earliest-expiry batch sold first; expired batches are not sellable; one invoice per order (database rule).

## Not done
| Item | Status |
|---|---|
| Android app | NOT STARTED (API is ready for it) |
| Online payment gateway (automatic confirmation) | NOT STARTED – UPI is verified by hand |
| Stock transfer between branches; online orders from more than the default branch | NOT STARTED |
| Partial (item-wise) returns and cancellations | NOT STARTED |
| Schedule H1 / X registers, Hindi language | NOT STARTED |
| `npm run db:migrate` (Prisma migrate) | IMPLEMENTED – the SQL was applied with psql here because Prisma's engine could not be downloaded |
| Live deployment | NOT STARTED |

## Known dependency warnings
`npm audit` reports advisories in indirect packages (effect and mysql2 via Prisma tooling; unzipper and uuid via exceljs).
The app does not use MySQL or exceljs's streaming ZIP reader. Recheck before launch.
