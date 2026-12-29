-- Quem vê as fichas de cada formulário (spec 0198). Só acrescenta; o padrão mantém o comportamento de hoje.
CREATE TYPE "FormResponsesVisibility" AS ENUM ('ORG_MEMBERS', 'ADMINS', 'SELECTED');

ALTER TABLE "form_settings" ADD COLUMN "responses_visibility" "FormResponsesVisibility" NOT NULL DEFAULT 'ORG_MEMBERS';
ALTER TABLE "form_settings" ADD COLUMN "responses_viewer_user_ids" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
