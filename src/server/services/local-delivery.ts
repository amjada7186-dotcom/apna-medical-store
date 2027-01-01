// Local Fast Delivery. Kept apart from the PIN code delivery settings and rules.
import { z } from "zod";
import { db, type Tx } from "../db";
import { fail, text } from "../http";

const SETTING_ID = 2; // row 1 holds the store settings
const ACTIVE = ["PENDING", "CONFIRMED", "PROCESSING", "PACKED", "OUT_FOR_DELIVERY"];
export const LOCAL_ORDER = { address: { path: ["localDelivery", "method"], equals: "LOCAL_FAST" } };

/** "2 = 10-15" means: up to 2 km takes 10 to 15 minutes. */
export function parseBands(value: string) {
  return value.split(/\n|,/).map((l) => l.trim()).filter(Boolean).map((line) => {
    const m = line.match(/^(\d+(?:\.\d+)?)\s*=\s*(\d+)\s*-\s*(\d+)$/);
    if (!m || +m[1] <= 0 || +m[2] <= 0 || +m[3] < +m[2]) return fail(400, `Delivery time line "${line}" should look like 2 = 10-15`);
    return { upToKm: +m[1], minMinutes: +m[2], maxMinutes: +m[3] };
  }).sort((a, b) => a.upToKm - b.upToKm);
}
/** "271801 = 2" means: that pincode is about 2 km from the store. */
export function parseAreas(value: string) {
  return new Map(value.split(/\n|,/).map((l) => l.trim()).filter(Boolean).map((line) => {
    const m = line.match(/^(\d{6})\s*=\s*(\d+(?:\.\d+)?)$/);
    if (!m) return fail(400, `Service area line "${line}" should look like 271801 = 2`);
    return [m[1], +m[2]] as const;
  }));
}

const coordinate = (limit: number) => z.union([z.literal(""), z.null(), z.coerce.number().min(-limit).max(limit)]).transform((v) => (v === "" ? null : v));
const time = z.string().trim().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use 24-hour time such as 09:00");
export const localSchema = z.object({
  enabled: z.boolean(), lat: coordinate(90), lng: coordinate(180),
  radiusKm: z.coerce.number().positive().max(100), roadFactor: z.coerce.number().min(1).max(3),
  bands: text(1000), areas: text(5000), openTime: time, closeTime: time,
  sun: z.boolean(), mon: z.boolean(), tue: z.boolean(), wed: z.boolean(), thu: z.boolean(), fri: z.boolean(), sat: z.boolean(),
  extraMinutes: z.coerce.number().int().min(0).max(180), maxActiveOrders: z.coerce.number().int().min(0).max(1000),
});
export type LocalSettings = z.infer<typeof localSchema>;

export const LOCAL_DEFAULTS: LocalSettings = {
  enabled: false, lat: null, lng: null, radiusKm: 10, roadFactor: 1.3,
  bands: "2 = 10-15\n4 = 20-30\n7 = 30-45\n10 = 45-60", areas: "", openTime: "09:00", closeTime: "21:00",
  sun: true, mon: true, tue: true, wed: true, thu: true, fri: true, sat: true, extraMinutes: 0, maxActiveOrders: 0,
};

export async function getLocalSettings(tx: Tx = db): Promise<LocalSettings> {
  const row = await tx.setting.findUnique({ where: { id: SETTING_ID } });
  return { ...LOCAL_DEFAULTS, ...((row?.data as Partial<LocalSettings>) ?? {}) };
}

export async function saveLocalSettings(data: LocalSettings) {
  const bands = parseBands(data.bands), areas = parseAreas(data.areas);
  if ((data.lat === null) !== (data.lng === null)) fail(400, "Give both latitude and longitude, or neither");
  if (data.enabled && !bands.length) fail(400, "Add at least one delivery time line");
  if (data.enabled && data.lat === null && !areas.size) fail(400, "Set the store location or list service areas before turning this on");
  await db.setting.upsert({ where: { id: SETTING_ID }, create: { id: SETTING_ID, data }, update: { data } });
}

export type Point = { lat: number; lng: number };
function straightKm(a: Point, b: Point) {
  const rad = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

export function isOpen(s: LocalSettings, now = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(now).map((p) => [p.type, p.value]));
  const day = parts.weekday.toLowerCase().slice(0, 3) as "sun", at = `${parts.hour}:${parts.minute}`;
  if (s.openTime === s.closeTime) return s[day]; // same time = all day
  if (s.openTime < s.closeTime) return s[day] && at >= s.openTime && at < s.closeTime;
  // Hours that pass midnight belong to the day they started.
  const days = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
  const yesterday = days[(days.indexOf(day) + 6) % 7];
  return (at >= s.openTime && s[day]) || (at < s.closeTime && s[yesterday]);
}

export type Check =
  | { enabled: boolean; available: false; reason: string; canShareLocation: boolean }
  | { enabled: true; available: true; distanceKm: number; minMinutes: number; maxMinutes: number; source: "gps" | "area"; canShareLocation: boolean };

/**
 * Decides whether an address qualifies. `deliveryPincodes` is the existing PIN code list: an address only
 * goes outside it if the owner has listed that pincode as a local service area.
 */
export async function checkLocal(pincode: string, location: Point | undefined, deliveryPincodes: string, tx: Tx = db, now = new Date()): Promise<Check> {
  const s = await getLocalSettings(tx);
  if (!s.enabled) return { enabled: false, available: false, reason: "Local Fast Delivery is not offered", canShareLocation: false };
  const canShareLocation = s.lat !== null && s.lng !== null;
  const no = (reason: string) => ({ enabled: true, available: false as const, reason, canShareLocation });
  if (!isOpen(s, now)) return no(`Local Fast Delivery is closed right now (hours ${s.openTime} to ${s.closeTime})`);

  const areas = parseAreas(s.areas);
  if (areas.size && !areas.has(pincode)) return no("This address is outside the local delivery area");
  const pins = deliveryPincodes.split(/[\s,]+/).filter(Boolean);
  if (!areas.size && pins.length && !pins.includes(pincode)) return no("This address is outside the local delivery area");

  const gps = location && canShareLocation ? straightKm({ lat: s.lat!, lng: s.lng! }, location) * s.roadFactor : undefined;
  const km = gps ?? areas.get(pincode);
  if (km === undefined) return no("Share your location to check Local Fast Delivery");
  const band = parseBands(s.bands).find((b) => km <= b.upToKm);
  if (km > s.radiusKm || !band) return no("This location is outside the local delivery area");

  if (s.maxActiveOrders && (await tx.order.count({ where: { ...LOCAL_ORDER, status: { in: ACTIVE } } })) >= s.maxActiveOrders)
    return no("Local Fast Delivery is very busy right now. Please try later.");
  return {
    enabled: true, available: true, distanceKm: Math.round(km * 10) / 10, source: gps === undefined ? "area" : "gps", canShareLocation,
    minMinutes: band.minMinutes + s.extraMinutes, maxMinutes: band.maxMinutes + s.extraMinutes,
  };
}
