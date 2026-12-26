import { db } from "../db";
import type { Ctx } from "../router";

export const log = (c: Ctx, action: string, detail = "") => db.activityLog.create({ data: { userId: c.user.id, action, detail: detail.slice(0, 500) } });
