-- Spec 0159: modelo de contrato e duração na proposta; modelo padrão e tags do fechamento nas configurações do Forge.
ALTER TABLE "forge_proposals"
ADD COLUMN     "contract_template_id" TEXT,
ADD COLUMN     "contract_months" INTEGER;

ALTER TABLE "forge_settings"
ADD COLUMN     "default_contract_template_id" TEXT,
ADD COLUMN     "proposal_accepted_tag_id" TEXT,
ADD COLUMN     "proposal_rejected_tag_id" TEXT,
ADD COLUMN     "contract_signed_tag_id" TEXT;

ALTER TABLE "forge_proposals" ADD CONSTRAINT "forge_proposals_contract_template_id_fkey" FOREIGN KEY ("contract_template_id") REFERENCES "forge_contract_templates"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "forge_settings" ADD CONSTRAINT "forge_settings_default_contract_template_id_fkey" FOREIGN KEY ("default_contract_template_id") REFERENCES "forge_contract_templates"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "forge_settings" ADD CONSTRAINT "forge_settings_proposal_accepted_tag_id_fkey" FOREIGN KEY ("proposal_accepted_tag_id") REFERENCES "tags"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "forge_settings" ADD CONSTRAINT "forge_settings_proposal_rejected_tag_id_fkey" FOREIGN KEY ("proposal_rejected_tag_id") REFERENCES "tags"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "forge_settings" ADD CONSTRAINT "forge_settings_contract_signed_tag_id_fkey" FOREIGN KEY ("contract_signed_tag_id") REFERENCES "tags"("id") ON DELETE SET NULL ON UPDATE CASCADE;
