-- Órbita Play: cadastro rápido e aviso ao ganhar (spec 0204, RF-15 a RF-20). Só acrescenta.
ALTER TYPE "LeadSource" ADD VALUE IF NOT EXISTS 'PLAY';

CREATE TYPE "PlayRegistrationMode" AS ENUM ('NONE', 'QUICK', 'FORM');

ALTER TABLE "play_games"
  ADD COLUMN "registration_mode" "PlayRegistrationMode" NOT NULL DEFAULT 'NONE',
  ADD COLUMN "lead_tracking_id" TEXT,
  ADD COLUMN "lead_status_id" TEXT;

-- Jogos que já tinham formulário continuam pedindo o formulário.
UPDATE "play_games" SET "registration_mode" = 'FORM' WHERE "form_id" IS NOT NULL;

ALTER TABLE "play_games"
  ADD CONSTRAINT "play_games_lead_tracking_id_fkey" FOREIGN KEY ("lead_tracking_id") REFERENCES "tracking"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "play_games_lead_status_id_fkey" FOREIGN KEY ("lead_status_id") REFERENCES "status"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "play_rounds"
  ADD COLUMN "privacy_accepted_at" TIMESTAMP(3),
  ADD COLUMN "contact_consent" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "whatsapp_sent_at" TIMESTAMP(3),
  ADD COLUMN "whatsapp_error" TEXT,
  ADD COLUMN "email_sent_at" TIMESTAMP(3),
  ADD COLUMN "email_error" TEXT;
