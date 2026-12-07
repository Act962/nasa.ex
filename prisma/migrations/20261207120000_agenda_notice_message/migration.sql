-- Texto do aviso da agenda à equipe (spec 0168). Só adiciona coluna.
ALTER TABLE "agendas" ADD COLUMN "notice_message" TEXT;
