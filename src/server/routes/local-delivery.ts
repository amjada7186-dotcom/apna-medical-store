import { z } from "zod";
import { db } from "../db";
import { fail, id, page, parse } from "../http";
import { route } from "../router";
import { checkLocal, getLocalSettings, LOCAL_ORDER, localSchema, saveLocalSettings } from "../services/local-delivery";
import { getSettings } from "../services/settings";

export const location = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) });

route("POST", "/local-delivery/check", "user", async (c) => {
  const v = parse(z.object({ addressId: id, location: location.optional() }), await c.json());
  const address = (await db.address.findFirst({ where: { id: v.addressId, userId: c.user.id } })) ?? fail(404, "Address not found");
  return checkLocal(address!.pincode, v.location, (await getSettings()).deliveryPincodes);
});

route("GET", "/admin/local-delivery", "owner", () => getLocalSettings());
route("PUT", "/admin/local-delivery", "owner", async (c) => {
  await saveLocalSettings(parse(localSchema, await c.json()));
  await db.activityLog.create({ data: { userId: c.user.id, action: "LOCAL_DELIVERY_SETTINGS", detail: "" } });
});

route("GET", "/admin/local-delivery/orders", "delivery", async (c) => {
  const status = c.query.get("status");
  const where = { ...LOCAL_ORDER, ...(status ? { status: { in: status.split(",") } } : {}) };
  const [rows, total] = await Promise.all([
    db.order.findMany({ where, include: { user: { select: { name: true, phone: true } } }, orderBy: { id: "desc" }, ...page(c.query) }),
    db.order.count({ where }),
  ]);
  return { rows, total, pageSize: 20 };
});
