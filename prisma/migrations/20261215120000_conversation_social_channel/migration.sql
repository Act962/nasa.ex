-- Spec 0179: conta do Instagram por onde a conversa chegou.
ALTER TABLE "conversations" ADD COLUMN "social_channel_id" TEXT;

CREATE INDEX "conversations_tracking_id_social_channel_id_idx" ON "conversations"("tracking_id", "social_channel_id");

ALTER TABLE "conversations" ADD CONSTRAINT "conversations_social_channel_id_fkey" FOREIGN KEY ("social_channel_id") REFERENCES "social_channels"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Conversas que já existem: conta da última mensagem recebida que registra a conta,
-- só se a conta for da mesma empresa do funil (CA-7).
UPDATE "conversations" AS c
SET "social_channel_id" = latest.channel_id
FROM (
  SELECT DISTINCT ON (m."conversationId")
    m."conversationId" AS conversation_id,
    m."metadata" -> 'instagram' ->> 'channelId' AS channel_id
  FROM "messages" AS m
  JOIN "conversations" AS conv ON conv."id" = m."conversationId" AND conv."channel" = 'INSTAGRAM'
  WHERE m."from_me" = false
    AND m."metadata" -> 'instagram' ->> 'channelId' IS NOT NULL
  ORDER BY m."conversationId", m."created_at" DESC
) AS latest
JOIN "social_channels" AS sc ON sc."id" = latest.channel_id
WHERE c."id" = latest.conversation_id
  AND sc."organization_id" = (SELECT t."organization_id" FROM "tracking" AS t WHERE t."id" = c."tracking_id");

-- Sem registro de conta: fica nula ("Todas as contas" só). Conversa da integração antiga
-- não é de nenhuma conta e continua respondendo por ela.
