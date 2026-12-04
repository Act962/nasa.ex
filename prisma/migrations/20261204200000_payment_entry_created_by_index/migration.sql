-- Spec 0165: filtro "só os meus lançamentos" do perfil Lançador. Só cria índice.
CREATE INDEX IF NOT EXISTS "payment_entries_organization_id_created_by_id_idx" ON "payment_entries"("organization_id", "created_by_id");
