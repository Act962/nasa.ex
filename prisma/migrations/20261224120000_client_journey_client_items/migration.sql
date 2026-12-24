-- Painel do cliente, etapa 2 (spec 0193, RF-8 a RF-10): item visível ao cliente, formulário que conclui o item
-- e arquivo ligado ao item. Só acrescenta colunas; padrão falso para nenhum item antigo aparecer no link.

ALTER TABLE "sub_action" ADD COLUMN "is_client_visible" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "sub_action" ADD COLUMN "completed_by_form_id" TEXT;
ALTER TABLE "sub_action" ADD CONSTRAINT "sub_action_completed_by_form_id_fkey"
  FOREIGN KEY ("completed_by_form_id") REFERENCES "forms"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "sub_action_completed_by_form_id_idx" ON "sub_action"("completed_by_form_id");

ALTER TABLE "lead_files" ADD COLUMN "sub_action_id" TEXT;
ALTER TABLE "lead_files" ADD CONSTRAINT "lead_files_sub_action_id_fkey"
  FOREIGN KEY ("sub_action_id") REFERENCES "sub_action"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "lead_files_sub_action_id_idx" ON "lead_files"("sub_action_id");
