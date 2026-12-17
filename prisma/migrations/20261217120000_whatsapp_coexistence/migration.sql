-- Spec 0179: coexistência do número com o app WhatsApp Business do celular.
ALTER TABLE "whatsapp_instances" ADD COLUMN "meta_coexistence" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "whatsapp_instances" ADD COLUMN "meta_coexistence_sync_requested_at" TIMESTAMP(3);
