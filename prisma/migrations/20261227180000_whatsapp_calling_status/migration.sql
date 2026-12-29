-- Spec 0202: estado das ligações do número oficial e último impedimento da Meta.
ALTER TABLE "whatsapp_instances" ADD COLUMN IF NOT EXISTS "calling_status" TEXT;
ALTER TABLE "whatsapp_instances" ADD COLUMN IF NOT EXISTS "calling_checked_at" TIMESTAMP(3);
ALTER TABLE "whatsapp_instances" ADD COLUMN IF NOT EXISTS "calling_blocked_code" TEXT;
ALTER TABLE "whatsapp_instances" ADD COLUMN IF NOT EXISTS "calling_blocked_at" TIMESTAMP(3);
