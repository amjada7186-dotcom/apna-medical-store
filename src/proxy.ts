import { NextResponse, type NextRequest } from "next/server";

/**
 * Site-wide password for test deployments on hosts without access control.
 * Active when SITE_PASSWORD is set. Any user name is accepted.
 */
export function proxy(req: NextRequest) {
  const password = process.env.SITE_PASSWORD;
  if (!password) {
    // Never expose on-screen OTPs on a public host without the gate.
    if (process.env.RENDER && process.env.OTP_DEV_MODE === "true") return new NextResponse("Set SITE_PASSWORD to use this test site.", { status: 503 });
    return NextResponse.next();
  }
  const header = req.headers.get("authorization") ?? "";
  if (header.startsWith("Basic ")) {
    const decoded = Buffer.from(header.slice(6), "base64").toString("utf8");
    if (decoded.slice(decoded.indexOf(":") + 1) === password) return NextResponse.next();
  }
  return new NextResponse("Password required", { status: 401, headers: { "WWW-Authenticate": 'Basic realm="Apna test site", charset="UTF-8"' } });
}

export const config = { matcher: ["/((?!_next/static|icon.svg|manifest.webmanifest).*)"] };
