-- Arquivo que nasceu num item do acompanhamento (spec 0193, RF-9). Apagar o item zera "sub_action_id"; sem esta marca,
-- o anexo de um item interno passaria a aparecer no link do cliente.
ALTER TABLE "lead_files" ADD COLUMN "is_from_journey_item" BOOLEAN NOT NULL DEFAULT false;
UPDATE "lead_files" SET "is_from_journey_item" = true WHERE "sub_action_id" IS NOT NULL;
