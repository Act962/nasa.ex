"use client";

import Link from "next/link";
import { useState } from "react";
import { CheckCircle2, Copy, Download, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { GUIDE_ANCHORS } from "@/features/astro-guides/lib/anchors";
import { useMarkForgeQuoteSent, useSendForgeQuoteToClient } from "../../hooks/use-forge-quotes";
import { ApproveQuoteDialog, serviceOrderUrl } from "./approve-quote-dialog";

// Enviar, Aprovado, Copiar e Baixar direto do orçamento (spec 0161, RF-15; spec 0162, RF-1 e RF-8).

const SENT_STATUSES = new Set(["ENVIADA", "VISUALIZADA", "APROVADA", "PAGA"]);
const APPROVABLE_STATUSES = new Set(["RASCUNHO", "ENVIADA", "VISUALIZADA", "APROVADA"]);

interface QuoteSendActionsProps {
  proposalId: string;
  publicToken: string;
  status: string;
  hasClientPhone: boolean;
  number: number;
  executionDueDate: Date | null;
  serviceOrder: { actionId: string; workspaceId: string } | null;
  isCompact?: boolean;
}

export function QuoteSendActions({
  proposalId,
  publicToken,
  status,
  hasClientPhone,
  number,
  executionDueDate,
  serviceOrder,
  isCompact = false,
}: QuoteSendActionsProps) {
  const [isApproveOpen, setIsApproveOpen] = useState(false);
  const sendToClient = useSendForgeQuoteToClient();
  const markSent = useMarkForgeQuoteSent();
  const publicUrl = () => `${window.location.origin}/proposta/${publicToken}`;

  const handleSend = () => {
    if (!hasClientPhone) {
      toast.error("Lead sem telefone. Use \"Copiar proposta\".");
      return;
    }
    // Abre a aba antes da resposta: o navegador bloqueia janela aberta depois de um await.
    const pendingWindow = window.open("", "_blank");
    sendToClient.mutate(
      { proposalId },
      {
        onSuccess: (result) => {
          if (result.via === "chat") {
            pendingWindow?.close();
            toast.success("Proposta enviada pelo WhatsApp do Chat.");
            return;
          }
          if (result.whatsappUrl && pendingWindow) pendingWindow.location.href = result.whatsappUrl;
          else if (result.whatsappUrl) window.open(result.whatsappUrl, "_blank");
          toast.info(
            result.reason === "outside_24h_window"
              ? "Fora da janela de 24h do WhatsApp oficial: abrimos o WhatsApp com a mensagem pronta."
              : "Abrimos o WhatsApp com a mensagem pronta para você enviar.",
          );
        },
        onError: (error) => {
          pendingWindow?.close();
          toast.error(error.message || "Não foi possível enviar.");
        },
      },
    );
  };

  const handleCopy = async () => {
    await navigator.clipboard.writeText(publicUrl());
    toast.success("Link da proposta copiado.");
    if (!SENT_STATUSES.has(status)) {
      markSent.mutate({ id: proposalId, status: "ENVIADA" }, { onError: (error) => toast.warning(error.message || "Não foi possível marcar como enviada.") });
    }
  };

  const handleDownload = () => window.open(`/proposta/${publicToken}?print=1`, "_blank");

  return (
    <div className="flex gap-1.5" data-guide={GUIDE_ANCHORS.forgeQuoteSendActions.id}>
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="flex-1 gap-1.5 rounded-full border-info/60 bg-background text-info hover:bg-info/10 hover:text-info"
        onClick={handleSend}
        disabled={sendToClient.isPending}
      >
        <Send className="size-3.5" /> {isCompact ? "Enviar" : "Enviar ao cliente"}
      </Button>
      {serviceOrder ? (
        <Button
          asChild
          size="sm"
          className="flex-1 gap-1.5 rounded-full bg-success text-white hover:bg-success/90"
          title="Abrir a O.S. no Workspace"
        >
          <Link href={serviceOrderUrl(serviceOrder)}>
            <CheckCircle2 className="size-3.5" /> Aprovado
          </Link>
        </Button>
      ) : APPROVABLE_STATUSES.has(status) ? (
        <Button
          type="button"
          size="sm"
          className="flex-1 gap-1.5 rounded-full bg-info text-white hover:bg-info/90"
          onClick={() => setIsApproveOpen(true)}
          data-guide={GUIDE_ANCHORS.forgeQuoteApprove.id}
        >
          <CheckCircle2 className="size-3.5" /> Aprovar
        </Button>
      ) : null}
      <Button type="button" size="sm" variant="outline" className="gap-1.5 rounded-full" onClick={handleCopy} aria-label="Copiar proposta">
        <Copy className="size-3.5" /> {!isCompact && "Copiar"}
      </Button>
      <Button type="button" size="sm" variant="outline" className="gap-1.5 rounded-full" onClick={handleDownload} aria-label="Baixar proposta">
        <Download className="size-3.5" /> {!isCompact && "Baixar"}
      </Button>
      {isApproveOpen && (
        <ApproveQuoteDialog
          open={isApproveOpen}
          onOpenChange={setIsApproveOpen}
          proposalId={proposalId}
          number={number}
          initialDueDate={executionDueDate}
        />
      )}
    </div>
  );
}
