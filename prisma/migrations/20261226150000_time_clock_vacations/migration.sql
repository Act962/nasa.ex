-- Riscos trabalhistas do Ponto (spec 0197): data de admissão, "férias em dia até" e férias na escala. Só acrescenta.
ALTER TYPE "TimeClockShiftKind" ADD VALUE IF NOT EXISTS 'VACATION';

ALTER TABLE "time_clock_profiles" ADD COLUMN "admission_date" DATE;
ALTER TABLE "time_clock_profiles" ADD COLUMN "vacations_settled_through" DATE;
