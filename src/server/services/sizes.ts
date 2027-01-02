import type { Tx } from "../db";

export const sizeName = (name: string, size: string) => `${name} (${size})`;

/**
 * Pack sizes share the main product's details. Copying them (above all "prescription required")
 * means cart, checkout and invoices treat each size like any other product.
 */
export async function syncSizes(tx: Tx, parentId: number) {
  const p = await tx.product.findUniqueOrThrow({ where: { id: parentId }, include: { sizes: true } });
  const { brand, composition, strength, manufacturer, description, offer, categoryId, gstRate, hsn, requiresRx, onlineSale } = p;
  for (const s of p.sizes)
    await tx.product.update({
      where: { id: s.id },
      data: { name: sizeName(p.name, s.packSize), brand, composition, strength, manufacturer, description, offer, categoryId, gstRate, hsn, requiresRx, onlineSale, ...(p.active ? {} : { active: false }) },
    });
}
