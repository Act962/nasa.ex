-- Forge: orçamento com custo e margem e destaque de O.S. (spec 0161). Só acrescenta.
-- CreateEnum
CREATE TYPE "ForgeProductKind" AS ENUM ('SERVICE', 'MATERIAL', 'PART', 'LABOR');

-- AlterTable
ALTER TABLE "forge_products" ADD COLUMN     "cost_value" DECIMAL(15,2),
ADD COLUMN     "default_margin_bps" INTEGER,
ADD COLUMN     "kind" "ForgeProductKind" NOT NULL DEFAULT 'SERVICE';

-- AlterTable
ALTER TABLE "forge_proposals" ADD COLUMN     "show_item_prices_to_client" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "forge_proposal_products" ADD COLUMN     "unit_cost" DECIMAL(15,2);

-- AlterTable
ALTER TABLE "forge_settings" ADD COLUMN     "is_service_orders_enabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "labor_margin_bps" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "material_margin_bps" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "part_margin_bps" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "service_margin_bps" INTEGER NOT NULL DEFAULT 0;

