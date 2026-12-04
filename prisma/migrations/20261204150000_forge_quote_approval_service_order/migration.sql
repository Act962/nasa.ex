-- Forge: aprovação do orçamento gera a O.S. no Workspace (spec 0162). Só acrescenta.
-- AlterEnum
ALTER TYPE "ForgeProposalStatus" ADD VALUE 'APROVADA';

-- AlterTable
ALTER TABLE "forge_proposals" ADD COLUMN     "execution_due_date" TIMESTAMP(3),
ADD COLUMN     "service_order_action_id" TEXT;

-- AlterTable
ALTER TABLE "forge_proposal_products" ADD COLUMN     "due_date" TIMESTAMP(3);

-- CreateIndex
CREATE UNIQUE INDEX "forge_proposals_service_order_action_id_key" ON "forge_proposals"("service_order_action_id");

-- AddForeignKey
ALTER TABLE "forge_proposals" ADD CONSTRAINT "forge_proposals_service_order_action_id_fkey" FOREIGN KEY ("service_order_action_id") REFERENCES "actions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

