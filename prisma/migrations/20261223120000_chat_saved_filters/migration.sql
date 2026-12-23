-- Filtros da lista de conversas salvos por pessoa (spec 0191). Só adiciona.
ALTER TABLE "user_chat_preferences" ADD COLUMN "conversation_filters" JSONB;
