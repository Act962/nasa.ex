-- CreateEnum
CREATE TYPE "AgendaClientMessageKind" AS ENUM ('BOOKED', 'CONFIRMATION', 'REMINDER', 'RESCHEDULED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "AppointmentMessageStatus" AS ENUM ('SCHEDULED', 'SENT', 'DELIVERED', 'READ', 'FAILED', 'SKIPPED');

-- CreateTable
CREATE TABLE "agenda_client_messages" (
    "id" TEXT NOT NULL,
    "agenda_id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "kind" "AgendaClientMessageKind" NOT NULL,
    "is_enabled" BOOLEAN NOT NULL DEFAULT false,
    "minutes_before" INTEGER,
    "text" TEXT NOT NULL,
    "template_name" TEXT,
    "template_language" TEXT,
    "template_params" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "agenda_client_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "appointment_messages" (
    "id" TEXT NOT NULL,
    "appointment_id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "kind" "AgendaClientMessageKind" NOT NULL,
    "status" "AppointmentMessageStatus" NOT NULL DEFAULT 'SCHEDULED',
    "scheduled_for" TIMESTAMP(3) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "channel" TEXT,
    "body" TEXT,
    "external_message_id" TEXT,
    "sent_at" TIMESTAMP(3),
    "delivered_at" TIMESTAMP(3),
    "read_at" TIMESTAMP(3),
    "reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "appointment_messages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "agenda_client_messages_organization_id_idx" ON "agenda_client_messages"("organization_id");

-- CreateIndex
CREATE UNIQUE INDEX "agenda_client_messages_agenda_id_kind_key" ON "agenda_client_messages"("agenda_id", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "appointment_messages_external_message_id_key" ON "appointment_messages"("external_message_id");

-- CreateIndex
CREATE INDEX "appointment_messages_organization_id_scheduled_for_idx" ON "appointment_messages"("organization_id", "scheduled_for");

-- CreateIndex
CREATE INDEX "appointment_messages_organization_id_status_idx" ON "appointment_messages"("organization_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "appointment_messages_appointment_id_kind_scheduled_for_key" ON "appointment_messages"("appointment_id", "kind", "scheduled_for");

-- AddForeignKey
ALTER TABLE "agenda_client_messages" ADD CONSTRAINT "agenda_client_messages_agenda_id_fkey" FOREIGN KEY ("agenda_id") REFERENCES "agendas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointment_messages" ADD CONSTRAINT "appointment_messages_appointment_id_fkey" FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

