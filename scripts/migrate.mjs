// Applies pending migrations, then confirms that every table in schema.prisma exists.
// It only adds what migrations describe; it never resets or deletes data.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import pg from "pg";

const stop = (message) => { console.error(`\n[database] ${message}\n`); process.exit(1); };

const raw = process.env.DATABASE_URL ?? "";
let url;
try { url = new URL(raw); } catch { stop("DATABASE_URL is missing or invalid. It must be only the connection string, starting with postgresql:// (no quotes, no 'psql' in front)."); }
if (!/^postgres(ql)?:$/.test(url.protocol)) stop("DATABASE_URL must start with postgresql://");
// Neon: migrations need the direct host, not the pooled one.
if (url.hostname.endsWith(".neon.tech")) url.hostname = url.hostname.replace("-pooler.", ".");
const schema = url.searchParams.get("schema") || "public";
console.log(`[database] host=${url.hostname} database=${url.pathname.slice(1)} schema=${schema}`);

if (!process.argv.includes("--check-only")) {
  const run = spawnSync("npx", ["prisma", "migrate", "deploy"], { stdio: "inherit", env: { ...process.env, DATABASE_URL: url.href } });
  if (run.status !== 0) stop("Migration failed. Nothing was reset. Copy the Prisma error above (it contains no password).");
}

const models = [...readFileSync(new URL("../prisma/schema.prisma", import.meta.url), "utf8").matchAll(/^model (\w+)/gm)].map((m) => m[1]);
const client = new pg.Client({ connectionString: url.href });
await client.connect();
const { rows } = await client.query("SELECT table_name FROM information_schema.tables WHERE table_schema = $1", [schema]);
const have = new Set(rows.map((r) => r.table_name));
const missing = models.filter((m) => !have.has(m));
if (missing.length) stop(`Missing tables: ${missing.join(", ")}`);
console.log(`[database] OK: all ${models.length} tables exist`);

// Product stock is counted per branch, so the shop needs one even before the first staff login.
if (!process.argv.includes("--check-only")) {
  const table = `"${schema.replaceAll('"', '""')}"."Branch"`;
  const added = await client.query(`INSERT INTO ${table} (name, "isDefault") SELECT 'Main Store', true WHERE NOT EXISTS (SELECT 1 FROM ${table})`);
  if (added.rowCount) console.log("[database] created the first branch: Main Store");
}
await client.end();
