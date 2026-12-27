import { readdirSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";

const read = (root: string) => readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory())
  .map((d) => [d.name, readFileSync(`${root}/${d.name}/migration.sql`, "utf8")]);

it("keeps Netlify's copy of the migrations identical to Prisma's", () => {
  expect(read("netlify/database/migrations")).toEqual(read("prisma/migrations"));
});
