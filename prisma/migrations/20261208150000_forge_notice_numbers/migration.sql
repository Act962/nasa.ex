-- Números dos avisos da proposta e do contrato (spec 0175, RF-16).
ALTER TABLE "forge_settings" ADD COLUMN "team_notice_tracking_id" TEXT;
ALTER TABLE "forge_settings" ADD COLUMN "client_notice_tracking_id" TEXT;

ALTER TABLE "forge_settings" ADD CONSTRAINT "forge_settings_team_notice_tracking_id_fkey" FOREIGN KEY ("team_notice_tracking_id") REFERENCES "tracking"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "forge_settings" ADD CONSTRAINT "forge_settings_client_notice_tracking_id_fkey" FOREIGN KEY ("client_notice_tracking_id") REFERENCES "tracking"("id") ON DELETE SET NULL ON UPDATE CASCADE;
