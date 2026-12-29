-- Escala de trabalho do Ponto (spec 0196). Só acrescenta.
CREATE TYPE "TimeClockShiftKind" AS ENUM ('WORK', 'OFF');

CREATE TABLE "time_clock_shifts" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "member_id" TEXT NOT NULL,
    "work_date" DATE NOT NULL,
    "kind" "TimeClockShiftKind" NOT NULL,
    "start_minute" INTEGER,
    "end_minute" INTEGER,
    "break_minutes" INTEGER NOT NULL DEFAULT 0,
    "created_by_id" TEXT NOT NULL,
    "updated_by_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "time_clock_shifts_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "time_clock_shifts_member_id_work_date_key" ON "time_clock_shifts"("member_id", "work_date");
CREATE INDEX "time_clock_shifts_organization_id_work_date_idx" ON "time_clock_shifts"("organization_id", "work_date");

ALTER TABLE "time_clock_shifts" ADD CONSTRAINT "time_clock_shifts_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "time_clock_shifts" ADD CONSTRAINT "time_clock_shifts_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;
