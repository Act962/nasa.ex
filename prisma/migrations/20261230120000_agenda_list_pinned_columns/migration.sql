-- Colunas fixas da lista da Agenda: padrão da empresa e escolha de cada membro.
ALTER TABLE "organization" ADD COLUMN "agenda_list_pinned_columns" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "member" ADD COLUMN "agenda_list_pinned_columns" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "member" ADD COLUMN "agenda_list_pinned_set_at" TIMESTAMP(3);
