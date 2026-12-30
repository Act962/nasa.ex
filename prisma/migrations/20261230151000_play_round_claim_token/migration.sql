-- Órbita Play online: outro navegador só assume a jogada depois do código do WhatsApp (spec 0210).
ALTER TABLE "play_rounds" ADD COLUMN "claim_token_hash" TEXT;
