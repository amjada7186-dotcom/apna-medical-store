import { z } from "zod";
import { db } from "../db";
import { required } from "../http";

const SETTING_ID = 3; // 1 is the store settings, 2 is Local Fast Delivery

export const whatsAppSchema = z.object({
  enabled: z.boolean(),
  number: z.string().trim().regex(/^[6-9]\d{9}$/, "Enter the 10-digit WhatsApp number"),
  message: required(500),
});
export type WhatsApp = z.infer<typeof whatsAppSchema>;

const DEFAULTS: WhatsApp = { enabled: true, number: "9415706512", message: "Hello Apna Medical Store, I need help regarding my order/product." };

export async function getWhatsApp(): Promise<WhatsApp> {
  const row = await db.setting.findUnique({ where: { id: SETTING_ID } });
  return { ...DEFAULTS, ...((row?.data as Partial<WhatsApp>) ?? {}) };
}
export async function saveWhatsApp(data: WhatsApp) {
  await db.setting.upsert({ where: { id: SETTING_ID }, create: { id: SETTING_ID, data }, update: { data } });
}
