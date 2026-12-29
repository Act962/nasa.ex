-- Spec 0212: produto arquivado some das listas, mas continua nas propostas antigas.
ALTER TABLE "forge_products" ADD COLUMN "archived_at" TIMESTAMP(3);

CREATE INDEX "forge_products_organization_id_archived_at_idx" ON "forge_products"("organization_id", "archived_at");
