-- O cron que apaga funis arquivados há 30 dias falhava em todo lote: ai_setting bloqueava a exclusão.
ALTER TABLE "ai_setting" DROP CONSTRAINT "ai_setting_trackingId_fkey";

ALTER TABLE "ai_setting" ADD CONSTRAINT "ai_setting_trackingId_fkey" FOREIGN KEY ("trackingId") REFERENCES "tracking"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Sem estes índices, cada mensagem e histórico apagado em cascata varria a tabela inteira:
-- um funil de 189 leads levava mais de 5 minutos para sair.
-- PRODUÇÃO: criar antes do deploy, sem travar gravações (CONCURRENTLY não roda dentro da migration):
--   CREATE INDEX CONCURRENTLY IF NOT EXISTS "messages_quoted_message_id_idx" ON "messages"("quoted_message_id");
--   CREATE INDEX CONCURRENTLY IF NOT EXISTS "lead_history_reason_id_idx" ON "lead_history"("reason_id");
-- Com os índices já criados, as linhas abaixo não fazem nada.
CREATE INDEX IF NOT EXISTS "messages_quoted_message_id_idx" ON "messages"("quoted_message_id");

CREATE INDEX IF NOT EXISTS "lead_history_reason_id_idx" ON "lead_history"("reason_id");
