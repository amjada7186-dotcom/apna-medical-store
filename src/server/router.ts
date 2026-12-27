import type { User } from "@/generated/prisma/client";
import { can, currentUser, isStaff, readToken, type Permission } from "./auth";
import { Prisma } from "./db";
import { fail, HttpError } from "./http";

export type Ctx = {
  req: Request; params: Record<string, string>; query: URLSearchParams; user: User;
  json: () => Promise<unknown>; form: () => Promise<FormData>;
};
type Access = "public" | "user" | "staff" | Permission;
type Route = { method: string; parts: string[]; access: Access; handler: (c: Ctx) => unknown };

const routes: Route[] = [];
export function route(method: string, path: string, access: Access, handler: (c: Ctx) => unknown) {
  routes.push({ method, parts: path.split("/").filter(Boolean), access, handler });
}

// Serverless hosts cap request bodies; keep the limit the same everywhere.
const MAX_BODY = 4.5 * 1024 * 1024;

export async function dispatch(req: Request): Promise<Response> {
  try {
    const url = new URL(req.url);
    const parts = url.pathname.replace(/^\/api/, "").split("/").filter(Boolean);
    let params: Record<string, string> = {};
    const match = routes.find((r) => {
      if (r.method !== req.method || r.parts.length !== parts.length) return false;
      const p: Record<string, string> = {};
      const ok = r.parts.every((seg, i) => (seg.startsWith(":") ? ((p[seg.slice(1)] = parts[i]), true) : seg === parts[i]));
      if (ok) params = p;
      return ok;
    });
    if (!match) return fail(404, "Not found");

    // Block cross-site writes that would ride on the session cookie.
    if (req.method !== "GET") {
      const origin = req.headers.get("origin");
      if (origin && new URL(origin).host !== req.headers.get("host") && readToken(req)?.viaCookie !== false) fail(403, "Cross-site request blocked");
      if (Number(req.headers.get("content-length")) > MAX_BODY) fail(413, "Upload is too large (4 MB maximum)");
    }

    const user = await currentUser(req);
    if (match.access !== "public") {
      if (!user) fail(401, "Please log in");
      if (match.access === "staff" && !isStaff(user!.role)) fail(403, "Not allowed");
      if (match.access !== "user" && match.access !== "staff" && !can(user!.role, match.access)) fail(403, "Not allowed");
    }
    const result = await match.handler({
      req, params, query: url.searchParams, user: user as User,
      json: () => req.json().catch(() => fail(400, "Invalid JSON")),
      form: () => req.formData().catch(() => fail(400, "Invalid form data")),
    });
    return result instanceof Response ? result : Response.json(result ?? { ok: true });
  } catch (e) {
    if (e instanceof HttpError) return Response.json({ error: e.message }, { status: e.status });
    if (e instanceof Prisma.PrismaClientKnownRequestError) {
      if (e.code === "P2002") return Response.json({ error: "A record with these details already exists" }, { status: 409 });
      if (e.code === "P2003") return Response.json({ error: "This record is in use and cannot be changed or deleted" }, { status: 409 });
      if (e.code === "P2025") return Response.json({ error: "Record not found" }, { status: 404 });
    }
    console.error(e);
    return Response.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
