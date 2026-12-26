import { z } from "zod";

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export const fail = (status: number, message: string): never => { throw new HttpError(status, message); };

export function parse<T extends z.ZodType>(schema: T, value: unknown): z.infer<T> {
  const r = schema.safeParse(value);
  if (r.success) return r.data;
  const issue = r.error.issues[0];
  return fail(400, `${issue.path.join(".") || "input"}: ${issue.message}`);
}

export const phone = z.string().trim().regex(/^[6-9]\d{9}$/, "Enter a 10-digit Indian mobile number");
export const text = (max = 200) => z.string().trim().max(max);
export const required = (max = 200) => z.string().trim().min(1, "Required").max(max);
export const id = z.coerce.number().int().positive();
export const paise = z.coerce.number().int().min(0).max(100_000_000);

export function page(query: URLSearchParams, size = 20) {
  const n = Math.max(1, Math.floor(Number(query.get("page")) || 1));
  return { skip: (n - 1) * size, take: size };
}
