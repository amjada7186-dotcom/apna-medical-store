-- Additive only: new columns with empty defaults. No existing row is changed.
ALTER TABLE "Product" ADD COLUMN "parentId" INTEGER,
ADD COLUMN "offer" TEXT NOT NULL DEFAULT '',
ADD COLUMN "strength" TEXT NOT NULL DEFAULT '',
ADD COLUMN "relatedIds" INTEGER[] DEFAULT ARRAY[]::INTEGER[];

CREATE INDEX "Product_parentId_idx" ON "Product"("parentId");

ALTER TABLE "Product" ADD CONSTRAINT "Product_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
