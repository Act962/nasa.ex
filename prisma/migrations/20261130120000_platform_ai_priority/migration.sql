-- Spec 0154: ordem das IAs e chaves da plataforma configuradas pelo Admin.
ALTER TABLE "router_payment_settings"
ADD COLUMN     "ai_provider_order" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "openai_api_key_cipher" TEXT,
ADD COLUMN     "anthropic_api_key_cipher" TEXT,
ADD COLUMN     "google_api_key_cipher" TEXT;
