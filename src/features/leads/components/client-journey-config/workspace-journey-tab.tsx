"use client";

import Link from "next/link";
import { ExternalLinkIcon } from "lucide-react";
import { ORPCError } from "@orpc/client";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useClientJourneyConfig, useSetJourneyBoardFlag, useUpdateJourneyBoard } from "../../hooks/use-client-journey-config";
import { journeyBoardHref, journeyConfigHref } from "../../lib/client-journey-include";
import { SenderField } from "./sender-field";
import { StagesTab } from "./stages-tab";

// Aba "Acompanhamento" nas configurações do Workspace (spec 0193, RF-23): as mesmas peças da tela Configurar,
// só com o que manda mensagem e o checklist de cada coluna.

export function WorkspaceJourneyTab({ workspaceId }: { workspaceId: string }) {
  const { config, error, isLoading } = useClientJourneyConfig(workspaceId);
  const setBoardFlag = useSetJourneyBoardFlag();
  const updateBoard = useUpdateJourneyBoard();

  if (isLoading) return <p className="text-sm text-muted-foreground">Carregando…</p>;
  if (error instanceof ORPCError && error.code === "NOT_FOUND") {
    return (
      <div className="max-w-prose space-y-3">
        <h3 className="text-lg font-semibold">Usar este quadro para acompanhar clientes</h3>
        <p className="text-sm text-muted-foreground">
          Cada coluna vira uma etapa com checklist próprio. Ao colocar um cliente, o card dele nasce pronto, e concluir um item pode avisar o cliente pelo WhatsApp. As
          tarefas que já estão aqui continuam iguais.
        </p>
        <Button type="button" disabled={setBoardFlag.isPending} onClick={() => setBoardFlag.mutate({ workspaceId, isClientJourney: true })}>
          Usar como acompanhamento
        </Button>
      </div>
    );
  }
  if (error || !config) return <p className="text-sm text-muted-foreground">{error?.message ?? "Não foi possível abrir a configuração."}</p>;

  return (
    <div className="@container space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-lg font-semibold">Acompanhamento de clientes</h3>
          <p className="text-sm text-muted-foreground">O checklist de cada coluna e a mensagem que o cliente recebe ao concluir um item.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href={journeyBoardHref(workspaceId)}>
              Ver clientes
              <ExternalLinkIcon />
            </Link>
          </Button>
          <Button asChild variant="ghost" size="sm">
            <Link href={journeyConfigHref(workspaceId)}>Todas as configurações</Link>
          </Button>
        </div>
      </div>
      <div className="max-w-xl">
        <SenderField
          trackings={config.trackings}
          value={config.board.senderTrackingId}
          isDisabled={updateBoard.isPending}
          onChange={(senderTrackingId) => updateBoard.mutate({ workspaceId, senderTrackingId }, { onSuccess: () => toast.success("Número que envia atualizado") })}
        />
      </div>
      {/* Aqui o fundo já é o de cartão: a borda separa a etapa do resto da janela. */}
      <div className="[&_section]:border">
        <StagesTab config={config} />
      </div>
    </div>
  );
}
