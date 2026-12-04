-- Agenda move o lead e avisa a equipe (spec 0167). Só adiciona colunas com padrão.
ALTER TABLE "agendas"
  ADD COLUMN "booked_status_id" TEXT,
  ADD COLUMN "rescheduled_status_id" TEXT,
  ADD COLUMN "cancelled_status_id" TEXT,
  ADD COLUMN "done_status_id" TEXT,
  ADD COLUMN "notify_on_booked" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "notify_on_rescheduled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "notify_on_cancelled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "notify_by_whatsapp" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "notify_by_email" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "agendas" ADD CONSTRAINT "agendas_booked_status_id_fkey" FOREIGN KEY ("booked_status_id") REFERENCES "status"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "agendas" ADD CONSTRAINT "agendas_rescheduled_status_id_fkey" FOREIGN KEY ("rescheduled_status_id") REFERENCES "status"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "agendas" ADD CONSTRAINT "agendas_cancelled_status_id_fkey" FOREIGN KEY ("cancelled_status_id") REFERENCES "status"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "agendas" ADD CONSTRAINT "agendas_done_status_id_fkey" FOREIGN KEY ("done_status_id") REFERENCES "status"("id") ON DELETE SET NULL ON UPDATE CASCADE;
