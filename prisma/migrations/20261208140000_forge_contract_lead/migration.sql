-- Contrato ligado ao lead (spec 0175): avisos de contrato funcionam também sem proposta.
ALTER TYPE "ForgeEvent" ADD VALUE IF NOT EXISTS 'CONTRACT_CREATED';
ALTER TYPE "ForgeEvent" ADD VALUE IF NOT EXISTS 'CONTRACT_CANCELED';

ALTER TABLE "forge_contracts" ADD COLUMN "lead_id" TEXT;

-- Contratos antigos: o lead vem da proposta, quando ela tem cliente.
UPDATE "forge_contracts" AS contract
SET "lead_id" = proposal."client_id"
FROM "forge_proposals" AS proposal
WHERE contract."proposal_id" = proposal."id"
  AND proposal."client_id" IS NOT NULL
  AND contract."lead_id" IS NULL;

CREATE INDEX "forge_contracts_lead_id_idx" ON "forge_contracts"("lead_id");

ALTER TABLE "forge_contracts" ADD CONSTRAINT "forge_contracts_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "leads"("id") ON DELETE SET NULL ON UPDATE CASCADE;
