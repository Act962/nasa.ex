-- Spec 0192: salas da clínica, sala do agendamento e procedimentos do agendamento. Só adiciona; agendamentos antigos ficam sem sala.

CREATE TABLE "agenda_rooms" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "agenda_rooms_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "agenda_rooms_organization_id_name_key" ON "agenda_rooms"("organization_id", "name");
CREATE INDEX "agenda_rooms_organization_id_sort_order_idx" ON "agenda_rooms"("organization_id", "sort_order");
ALTER TABLE "agenda_rooms" ADD CONSTRAINT "agenda_rooms_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "appointments" ADD COLUMN "room_id" TEXT;
CREATE INDEX "appointments_room_id_starts_at_idx" ON "appointments"("room_id", "starts_at");
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_room_id_fkey" FOREIGN KEY ("room_id") REFERENCES "agenda_rooms"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "appointment_procedures" (
    "appointment_id" TEXT NOT NULL,
    "tag_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "appointment_procedures_pkey" PRIMARY KEY ("appointment_id", "tag_id")
);
CREATE INDEX "appointment_procedures_tag_id_idx" ON "appointment_procedures"("tag_id");
ALTER TABLE "appointment_procedures" ADD CONSTRAINT "appointment_procedures_appointment_id_fkey" FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "appointment_procedures" ADD CONSTRAINT "appointment_procedures_tag_id_fkey" FOREIGN KEY ("tag_id") REFERENCES "tags"("id") ON DELETE CASCADE ON UPDATE CASCADE;
