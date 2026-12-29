-- Spec 0200: pastas pessoais de relatórios salvos do Insights. Só acrescenta.
CREATE TABLE "insight_report_folder" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "insight_report_folder_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "insight_report_folder_organization_id_user_id_idx" ON "insight_report_folder"("organization_id", "user_id");

ALTER TABLE "insight_report_folder" ADD CONSTRAINT "insight_report_folder_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "insight_report_folder" ADD CONSTRAINT "insight_report_folder_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "saved_insight_report" ADD COLUMN "folder_id" TEXT;
CREATE INDEX "saved_insight_report_folder_id_idx" ON "saved_insight_report"("folder_id");
ALTER TABLE "saved_insight_report" ADD CONSTRAINT "saved_insight_report_folder_id_fkey" FOREIGN KEY ("folder_id") REFERENCES "insight_report_folder"("id") ON DELETE SET NULL ON UPDATE CASCADE;
