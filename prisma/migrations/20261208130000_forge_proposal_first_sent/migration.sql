-- Primeiro envio da proposta (spec 0175): "proposta enviada" dispara uma vez só.
ALTER TABLE "forge_proposals" ADD COLUMN "first_sent_at" TIMESTAMP(3);

-- Propostas que já saíram para o cliente não disparam de novo ao serem reenviadas.
UPDATE "forge_proposals"
SET "first_sent_at" = "updated_at"
WHERE "status" IN ('ENVIADA', 'VISUALIZADA', 'APROVADA', 'PAGA');
