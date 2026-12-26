import ExcelJS from "exceljs";
import { fail } from "../http";

export function parseCsv(input: string) {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  const s = input.replace(/^\uFEFF/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((v) => v.trim()));
}

/** Reads a CSV or XLSX upload into objects keyed by the header row. */
export async function readSheet(name: string, data: Uint8Array) {
  if (data.length > 5 * 1024 * 1024) fail(413, "Import files must be 5 MB or smaller");
  let rows: string[][] = [];
  if (/\.csv$/i.test(name)) rows = parseCsv(Buffer.from(data).toString("utf8"));
  else if (/\.xlsx$/i.test(name)) {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Buffer.from(data) as never).catch(() => fail(400, "This Excel file could not be read"));
    wb.worksheets[0]?.eachRow((r) => {
      const values: string[] = [];
      r.eachCell({ includeEmpty: true }, (c, i) => { values[i - 1] = c.value instanceof Date ? c.value.toISOString().slice(0, 10) : c.text; });
      rows.push(Array.from(values, (v) => v ?? ""));
    });
  } else fail(400, "Upload a .csv or .xlsx file");
  if (rows.length < 2) fail(400, "The file has no data rows");
  if (rows.length > 2001) fail(400, "Import at most 2000 rows at a time");
  const header = rows[0].map((h) => h.trim());
  return rows.slice(1).map((r) => Object.fromEntries(header.map((h, i) => [h, (r[i] ?? "").trim()])));
}

// Stops spreadsheet programs from running cell text as a formula.
const safe = (v: unknown) => (typeof v === "string" && /^[=+\-@\t\r]/.test(v) ? `'${v}` : v ?? "");

export async function sheetResponse(name: string, format: string | null, columns: string[], rows: Record<string, unknown>[]) {
  const table = [columns, ...rows.map((r) => columns.map((c) => safe(r[c])))];
  let body: BodyInit, type: string, ext: string;
  if (format === "xlsx") {
    const wb = new ExcelJS.Workbook();
    wb.addWorksheet("Data").addRows(table);
    body = new Uint8Array(await wb.xlsx.writeBuffer());
    type = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"; ext = "xlsx";
  } else {
    body = "\uFEFF" + table.map((r) => r.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(",")).join("\r\n");
    type = "text/csv; charset=utf-8"; ext = "csv";
  }
  return new Response(body, { headers: { "content-type": type, "content-disposition": `attachment; filename="${name}.${ext}"` } });
}
