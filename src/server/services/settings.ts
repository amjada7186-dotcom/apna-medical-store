import { z } from "zod";
import { db } from "../db";
import { paise, text } from "../http";

export const settingsSchema = z.object({
  storeName: text(), phone: text(20), email: text(), address: text(500), gstin: text(20), drugLicence: text(100),
  pharmacistName: text(), pharmacistRegNo: text(60), hours: text(), banner: text(300), deliveryPincodes: text(2000),
  deliveryFee: paise, freeDeliveryAbove: paise, returnDays: z.coerce.number().int().min(0).max(60),
  about: text(5000), privacy: text(20000), terms: text(20000),
});
export const paymentSchema = z.object({
  codEnabled: z.boolean(), upiEnabled: z.boolean(),
  upiId: z.string().trim().regex(/^$|^[\w.-]{2,}@[a-zA-Z]{2,}$/, "Enter a valid UPI ID"), upiName: text(60),
});
export type Settings = z.infer<typeof settingsSchema> & z.infer<typeof paymentSchema>;

export const DEFAULTS: Settings = {
  storeName: "Apna Medical Store", phone: "", email: "", address: "", gstin: "", drugLicence: "",
  pharmacistName: "", pharmacistRegNo: "", hours: "", banner: "", deliveryPincodes: "",
  deliveryFee: 4000, freeDeliveryAbove: 50000, returnDays: 7,
  about: "Apna Medical Store is an online pharmacy. The store owner can edit this text in Store Settings.",
  privacy: "DRAFT - have this reviewed before launch.\n\nWe collect your name, phone number, addresses, prescriptions and order history to fulfil your orders. Prescriptions are visible only to you and authorised pharmacy staff. Contact the store to ask for correction or deletion of your data.",
  terms: "DRAFT - have this reviewed before launch.\n\nPrescription medicines are supplied only against a valid prescription approved by our pharmacist. Prices include GST. Orders may be cancelled before they are packed.",
  codEnabled: true, upiEnabled: false, upiId: "", upiName: "",
};

export async function getSettings(): Promise<Settings> {
  const row = await db.setting.findUnique({ where: { id: 1 } });
  return { ...DEFAULTS, ...((row?.data as Partial<Settings>) ?? {}) };
}
export async function saveSettings(patch: Partial<Settings>) {
  const data = { ...(await getSettings()), ...patch };
  await db.setting.upsert({ where: { id: 1 }, create: { id: 1, data }, update: { data } });
  return data;
}
