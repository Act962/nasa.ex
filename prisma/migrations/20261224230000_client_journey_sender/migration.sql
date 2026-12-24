-- Tracking que envia as mensagens da jornada (spec 0193, D-10). A jornada deixa de ficar ligada a um funil:
-- a coluna do vínculo antigo sai no mesmo PR em que nasceu, sem nunca ter chegado a produção com uso.

ALTER TABLE "workspaces" ADD COLUMN "journey_sender_tracking_id" TEXT;
ALTER TABLE "workspaces" ADD CONSTRAINT "workspaces_journey_sender_tracking_id_fkey"
  FOREIGN KEY ("journey_sender_tracking_id") REFERENCES "tracking"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "tracking" DROP CONSTRAINT "tracking_journey_workspace_id_fkey";
ALTER TABLE "tracking" DROP COLUMN "journey_workspace_id";
