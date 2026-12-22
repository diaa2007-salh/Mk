-- Additive migration: existing products/images keep their existing behavior.
-- sizeChart defaults to an empty JSON array; colorCode is nullable.
ALTER TABLE "Product"
ADD COLUMN "sizeChart" JSONB NOT NULL DEFAULT '[]';

ALTER TABLE "ProductImage"
ADD COLUMN "colorCode" TEXT;

-- Practical rollback, if approved after deployment:
-- ALTER TABLE "Product" DROP COLUMN "sizeChart";
-- ALTER TABLE "ProductImage" DROP COLUMN "colorCode";
