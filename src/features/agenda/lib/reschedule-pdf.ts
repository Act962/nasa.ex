import dayjs from "dayjs";
import { jsPDF } from "jspdf";
import { toPdfSafeText } from "@/features/tracking-chat/lib/export-conversation";

// PDF da conferência de atendimento (spec 0192, RF-14): substitui o PDF montado à mão todo dia.

export const RESCHEDULE_REASON_LABELS = {
  RETURN_DUE: "Retorno indicado",
  NO_SHOW: "Faltou",
  CANCELLED: "Desmarcou",
  NO_NEXT: "Sem próxima sessão",
} as const;

export interface ReschedulePdfItem {
  reason: keyof typeof RESCHEDULE_REASON_LABELS;
  happenedAt: Date | string;
  suggestedDate: Date | string | null;
  note: string | null;
  lead: { name: string; phone: string | null };
  agenda: { name: string };
}

export function downloadReschedulePdf(items: ReschedulePdfItem[], organizationName: string) {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 40;
  let cursorY = 50;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text(toPdfSafeText(`Conferência de atendimento · ${organizationName}`), marginX, cursorY);
  cursorY += 16;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(125, 125, 125);
  doc.text(`Gerado em ${dayjs().format("DD/MM/YYYY HH:mm")} · ${items.length} pessoas a reagendar`, marginX, cursorY);
  doc.setTextColor(33, 33, 33);
  cursorY += 20;

  const groups = (Object.keys(RESCHEDULE_REASON_LABELS) as ReschedulePdfItem["reason"][])
    .map((reason) => ({ reason, rows: items.filter((item) => item.reason === reason) }))
    .filter((group) => group.rows.length > 0);

  for (const group of groups) {
    if (cursorY > pageHeight - 80) {
      doc.addPage();
      cursorY = 50;
    }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.text(toPdfSafeText(`${RESCHEDULE_REASON_LABELS[group.reason]} (${group.rows.length})`), marginX, cursorY);
    cursorY += 14;
    doc.setFontSize(9);
    for (const row of group.rows) {
      const when = dayjs(row.happenedAt).format("DD/MM");
      const suggestion = row.suggestedDate ? ` · retorno ${dayjs(row.suggestedDate).format("DD/MM")}` : "";
      const line = toPdfSafeText(`${row.lead.name} · ${row.agenda.name} · ${when}${suggestion}${row.lead.phone ? ` · ${row.lead.phone}` : ""}`);
      const noteLines = row.note ? doc.splitTextToSize(toPdfSafeText(`Obs.: ${row.note}`), pageWidth - marginX * 2 - 12) : [];
      if (cursorY + 12 + noteLines.length * 11 > pageHeight - 40) {
        doc.addPage();
        cursorY = 50;
      }
      doc.setFont("helvetica", "normal");
      doc.text(doc.splitTextToSize(line, pageWidth - marginX * 2)[0] ?? "", marginX, cursorY);
      cursorY += 12;
      if (noteLines.length > 0) {
        doc.setTextColor(125, 125, 125);
        doc.text(noteLines, marginX + 12, cursorY);
        doc.setTextColor(33, 33, 33);
        cursorY += noteLines.length * 11;
      }
    }
    cursorY += 10;
  }

  if (groups.length === 0) doc.text("Ninguém a reagendar no período.", marginX, cursorY);
  doc.save(`conferencia-atendimento-${dayjs().format("YYYY-MM-DD")}.pdf`);
}
