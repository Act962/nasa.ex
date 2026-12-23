-- Painel do cliente (spec 0193): quadro da jornada por funil, modelo de checklist por etapa e nomes da empresa.
ALTER TABLE "tracking" ADD COLUMN "journey_workspace_id" TEXT;
ALTER TABLE "tracking" ADD CONSTRAINT "tracking_journey_workspace_id_fkey" FOREIGN KEY ("journey_workspace_id") REFERENCES "workspaces"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "workspace_columns" ADD COLUMN "checklist_template" JSONB NOT NULL DEFAULT '[]';

ALTER TABLE "sub_action_groups" ADD COLUMN "stage_column_id" TEXT;
CREATE UNIQUE INDEX "sub_action_groups_action_id_stage_column_id_key" ON "sub_action_groups"("action_id", "stage_column_id");

ALTER TABLE "organization" ADD COLUMN "client_panel_label" TEXT;
ALTER TABLE "organization" ADD COLUMN "journey_stage_label" TEXT;
