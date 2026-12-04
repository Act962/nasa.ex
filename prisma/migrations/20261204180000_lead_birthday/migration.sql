-- Spec 0163: aniversário do lead e desconto de aniversário no STAR FRIENDS. Só adiciona colunas anuláveis/com padrão.
ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "birth_date" DATE;
ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "birthday_key" INTEGER;
CREATE INDEX IF NOT EXISTS "leads_birthday_key_idx" ON "leads"("birthday_key");

ALTER TABLE "loyalty_programs" ADD COLUMN IF NOT EXISTS "birthday_discount_percent" INTEGER;
ALTER TABLE "loyalty_programs" ADD COLUMN IF NOT EXISTS "birthday_discount_days" INTEGER NOT NULL DEFAULT 30;
