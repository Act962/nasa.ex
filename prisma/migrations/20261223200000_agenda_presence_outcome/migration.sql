-- Spec 0192, etapa 2: chegada, sala e atendimento; desfecho da consulta; dispensa da lista "A reagendar". Só adiciona colunas opcionais.

ALTER TABLE "appointments"
    ADD COLUMN "arrived_at" TIMESTAMP(3),
    ADD COLUMN "arrived_by_id" TEXT,
    ADD COLUMN "in_room_at" TIMESTAMP(3),
    ADD COLUMN "in_room_by_id" TEXT,
    ADD COLUMN "in_service_at" TIMESTAMP(3),
    ADD COLUMN "next_return_at" TIMESTAMP(3),
    ADD COLUMN "next_return_mode" "MeetingType",
    ADD COLUMN "next_return_agenda_id" TEXT,
    ADD COLUMN "is_discharge" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "outcome_note" TEXT,
    ADD COLUMN "outcome_by_id" TEXT,
    ADD COLUMN "outcome_at" TIMESTAMP(3),
    ADD COLUMN "reschedule_dismissed_at" TIMESTAMP(3),
    ADD COLUMN "reschedule_dismiss_reason" TEXT;

CREATE INDEX "appointments_agenda_id_lead_id_starts_at_idx" ON "appointments"("agenda_id", "lead_id", "starts_at");
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_next_return_agenda_id_fkey" FOREIGN KEY ("next_return_agenda_id") REFERENCES "agendas"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Nomes de sala e grupo de procedimentos escolhidos pela empresa (os termos mudam de empresa para empresa).
ALTER TABLE "organization"
    ADD COLUMN "agenda_room_label" TEXT,
    ADD COLUMN "agenda_room_label_plural" TEXT,
    ADD COLUMN "agenda_procedure_group_id" TEXT;
ALTER TABLE "organization" ADD CONSTRAINT "organization_agenda_procedure_group_id_fkey" FOREIGN KEY ("agenda_procedure_group_id") REFERENCES "tag_groups"("id") ON DELETE SET NULL ON UPDATE CASCADE;
