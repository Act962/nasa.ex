-- Várias jornadas por empresa e mensagem ao concluir item (spec 0193, RF-16 e RF-19). Só acrescenta colunas.

ALTER TABLE "workspaces" ADD COLUMN "is_client_journey" BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX "workspaces_organization_id_is_client_journey_idx" ON "workspaces"("organization_id", "is_client_journey");

-- Quadros que algum funil já usava como jornada continuam sendo jornada.
UPDATE "workspaces" SET "is_client_journey" = true
WHERE "id" IN (SELECT "journey_workspace_id" FROM "tracking" WHERE "journey_workspace_id" IS NOT NULL);

ALTER TABLE "sub_action" ADD COLUMN "template_item_id" TEXT;
ALTER TABLE "sub_action" ADD COLUMN "client_notified_at" TIMESTAMP(3);
