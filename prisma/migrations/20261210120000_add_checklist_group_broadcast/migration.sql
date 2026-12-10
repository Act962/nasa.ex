-- CreateEnum
CREATE TYPE "ChecklistGroupAudience" AS ENUM ('TEAM', 'CLIENT');

-- CreateEnum
CREATE TYPE "ChecklistDailyScope" AS ENUM ('ATTENTION', 'PENDING');

-- CreateEnum
CREATE TYPE "ChecklistBroadcastTrigger" AS ENUM ('MANUAL', 'DAILY', 'AUTOMATION');

-- AlterEnum
ALTER TYPE "NodeType" ADD VALUE 'WS_SEND_CHECKLIST_GROUP';

-- CreateTable
CREATE TABLE "workspace_checklist_broadcasts" (
    "id" TEXT NOT NULL,
    "workspace_id" TEXT NOT NULL,
    "instance_id" TEXT,
    "group_jid" TEXT,
    "group_name" TEXT,
    "audience" "ChecklistGroupAudience" NOT NULL DEFAULT 'TEAM',
    "use_ai" BOOLEAN NOT NULL DEFAULT true,
    "daily_enabled" BOOLEAN NOT NULL DEFAULT false,
    "daily_time" TEXT NOT NULL DEFAULT '08:00',
    "daily_weekdays" INTEGER[] DEFAULT ARRAY[1, 2, 3, 4, 5]::INTEGER[],
    "daily_scope" "ChecklistDailyScope" NOT NULL DEFAULT 'ATTENTION',
    "attention_window_days" INTEGER NOT NULL DEFAULT 2,
    "last_daily_run_on" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "workspace_checklist_broadcasts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "action_checklist_broadcasts" (
    "id" TEXT NOT NULL,
    "action_id" TEXT NOT NULL,
    "group_jid" TEXT,
    "group_name" TEXT,
    "audience" "ChecklistGroupAudience",
    "last_sent_at" TIMESTAMP(3),
    "last_sent_trigger" "ChecklistBroadcastTrigger",
    "last_sent_group" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "action_checklist_broadcasts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "workspace_checklist_broadcasts_workspace_id_key" ON "workspace_checklist_broadcasts"("workspace_id");

-- CreateIndex
CREATE INDEX "workspace_checklist_broadcasts_daily_enabled_idx" ON "workspace_checklist_broadcasts"("daily_enabled");

-- CreateIndex
CREATE UNIQUE INDEX "action_checklist_broadcasts_action_id_key" ON "action_checklist_broadcasts"("action_id");

-- AddForeignKey
ALTER TABLE "workspace_checklist_broadcasts" ADD CONSTRAINT "workspace_checklist_broadcasts_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_checklist_broadcasts" ADD CONSTRAINT "workspace_checklist_broadcasts_instance_id_fkey" FOREIGN KEY ("instance_id") REFERENCES "whatsapp_instances"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "action_checklist_broadcasts" ADD CONSTRAINT "action_checklist_broadcasts_action_id_fkey" FOREIGN KEY ("action_id") REFERENCES "actions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

