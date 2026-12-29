"use client";

import { LayoutTemplate, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAppliedTemplateStore } from "../../context/use-applied-template";
import {
  TEMPLATE_PERIOD_LABELS,
  findReportTemplate,
} from "../../lib/report-templates";

export function AppliedTemplateBanner() {
  const templateId = useAppliedTemplateStore((state) => state.templateId);
  const setTemplateId = useAppliedTemplateStore((state) => state.setTemplateId);
  const template = findReportTemplate(templateId);
  if (!template) return null;

  return (
    <div className="flex items-center gap-3 rounded-xl border border-info/30 bg-info/10 px-3 py-2 text-xs">
      <LayoutTemplate className="size-4 shrink-0 text-info" />
      <p className="min-w-0 flex-1">
        <span className="font-semibold">Modelo “{template.title}”</span> ·{" "}
        {TEMPLATE_PERIOD_LABELS[template.period]}. Ajuste os filtros se quiser e
        use <span className="font-semibold">Salvar relatório</span> para
        guardar.
      </p>
      <Button
        variant="ghost"
        size="icon"
        className="size-6"
        aria-label="Fechar aviso"
        onClick={() => setTemplateId(null)}
      >
        <X className="size-3.5" />
      </Button>
    </div>
  );
}
