-- Subitens do checklist (spec 0193, RF-27). Só acrescenta uma tabela.

CREATE TABLE "sub_action_steps" (
  "id" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "is_done" BOOLEAN NOT NULL DEFAULT false,
  "order" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "sub_action_id" TEXT NOT NULL,
  CONSTRAINT "sub_action_steps_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "sub_action_steps_sub_action_id_order_idx" ON "sub_action_steps"("sub_action_id", "order");
ALTER TABLE "sub_action_steps" ADD CONSTRAINT "sub_action_steps_sub_action_id_fkey"
  FOREIGN KEY ("sub_action_id") REFERENCES "sub_action"("id") ON DELETE CASCADE ON UPDATE CASCADE;
