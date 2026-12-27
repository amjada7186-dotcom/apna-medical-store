import { NextRequest } from "next/server";
import { afterEach, expect, it, vi } from "vitest";
import { proxy } from "../src/proxy";

const call = (authorization?: string) => proxy(new NextRequest("http://x/admin", { headers: authorization ? { authorization } : {} })).status;
const basic = (p: string) => `Basic ${Buffer.from(`me:${p}`).toString("base64")}`;
afterEach(() => vi.unstubAllEnvs());

it("asks for the site password when one is set", () => {
  vi.stubEnv("SITE_PASSWORD", "open:sesame");
  expect(call()).toBe(401);
  expect(call(basic("wrong"))).toBe(401);
  expect(call("Bearer abc")).toBe(401);
  expect(call(basic("open:sesame"))).toBe(200);
});
it("refuses to run on Render with on-screen OTPs and no password", () => {
  vi.stubEnv("SITE_PASSWORD", "");
  vi.stubEnv("RENDER", "true");
  vi.stubEnv("OTP_DEV_MODE", "true");
  expect(call()).toBe(503);
});
