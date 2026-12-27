import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, Prisma } from "@/generated/prisma/client";

const g = globalThis as unknown as { prisma?: PrismaClient };
export const db = g.prisma ?? new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL || process.env.NETLIFY_DB_URL }) });
g.prisma = db;
export type Tx = Prisma.TransactionClient;
export { Prisma };
