"use client";

// Lista de destinos do App Webhooks (spec 0176, RF-9), no estilo do painel de webhooks do Stripe.
import { useRouter } from "next/navigation";
import { MoreHorizontalIcon, PlusIcon, WebhookIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { GUIDE_ANCHORS } from "@/features/astro-guides/lib/anchors";
import { WEBHOOK_EVENT_TYPES, WEBHOOK_MAX_CONSECUTIVE_FAILURES } from "../lib/events";
import { useDeleteWebhookEndpoint, useUpdateWebhookEndpoint, useWebhookEndpoints } from "../hooks/use-webhooks";
import { DeliverySparkline, EndpointStateBadge, formatDurationMs } from "./webhook-badges";

type EndpointRow = NonNullable<ReturnType<typeof useWebhookEndpoints>["data"]>[number];

function describeEvents(events: string[]): string {
  if (events.length === WEBHOOK_EVENT_TYPES.length) return `Todos (${events.length})`;
  return `${events.length} ${events.length === 1 ? "evento" : "eventos"}`;
}

function formatErrorRate(errorRate: number | null): string {
  if (errorRate === null) return "—";
  return `${Math.round(errorRate * 100)}%`;
}

export function WebhookEndpointList() {
  const router = useRouter();
  const { data: endpoints, isLoading } = useWebhookEndpoints();
  const updateEndpoint = useUpdateWebhookEndpoint();
  const deleteEndpoint = useDeleteWebhookEndpoint();

  const toggleActive = (endpoint: EndpointRow) =>
    updateEndpoint.mutate(
      { endpointId: endpoint.id, isActive: !endpoint.isActive },
      { onSuccess: () => toast.success(endpoint.isActive ? "Destino desativado" : "Destino ativado"), onError: (error) => toast.error(error.message) },
    );

  const remove = (endpoint: EndpointRow) => {
    if (!window.confirm(`Apagar o destino "${endpoint.name}"? O histórico de entregas dele também é apagado.`)) return;
    deleteEndpoint.mutate({ endpointId: endpoint.id }, { onSuccess: () => toast.success("Destino apagado"), onError: (error) => toast.error(error.message) });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold">Webhooks</h1>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Envie os eventos da sua empresa para o n8n, Make, Zapier ou qualquer sistema. A cada lead novo, agendamento, proposta, contrato ou formulário
            respondido, mandamos um POST com os dados.
          </p>
        </div>
        <Button data-guide={GUIDE_ANCHORS.webhooksAddEndpoint.id} onClick={() => router.push("/webhooks/new")}>
          <PlusIcon className="size-4" />
          Adicionar destino
        </Button>
      </div>

      {isLoading ? (
        <div className="space-y-2">
          {[0, 1, 2].map((index) => (
            <Skeleton key={index} className="h-14 w-full" />
          ))}
        </div>
      ) : !endpoints || endpoints.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed px-6 py-14 text-center">
          <div className="flex size-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <WebhookIcon className="size-5" />
          </div>
          <div>
            <p className="font-medium">Nenhum destino ainda</p>
            <p className="max-w-md text-sm text-muted-foreground">
              Cole a URL do webhook do seu n8n (ou de outro sistema) e escolha quais eventos ele deve receber.
            </p>
          </div>
          <Button onClick={() => router.push("/webhooks/new")}>
            <PlusIcon className="size-4" />
            Adicionar destino
          </Button>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/30 text-left text-xs text-muted-foreground">
                <th className="px-4 py-2.5 font-medium">Destino</th>
                <th className="px-3 py-2.5 font-medium" />
                <th className="px-3 py-2.5 font-medium">Ouvindo</th>
                <th className="px-3 py-2.5 font-medium">Escopo</th>
                <th className="px-3 py-2.5 font-medium">Entregas (7 dias)</th>
                <th className="px-3 py-2.5 font-medium">Tempo médio</th>
                <th className="px-3 py-2.5 font-medium">Taxa de erro</th>
                <th className="w-12 px-3 py-2.5" />
              </tr>
            </thead>
            <tbody>
              {endpoints.map((endpoint) => (
                <tr key={endpoint.id} onClick={() => router.push(`/webhooks/${endpoint.id}`)} className="cursor-pointer border-b last:border-b-0 hover:bg-muted/40">
                  <td className="max-w-md px-4 py-3">
                    <p className="truncate font-medium">{endpoint.name}</p>
                    <p className="truncate font-mono text-xs text-muted-foreground">{endpoint.url}</p>
                  </td>
                  <td className="px-3 py-3">
                    <EndpointStateBadge endpoint={{ ...endpoint, errorRate: endpoint.stats.errorRate }} />
                  </td>
                  <td className="whitespace-nowrap px-3 py-3">{describeEvents(endpoint.events)}</td>
                  <td className="max-w-48 truncate px-3 py-3">{endpoint.trackingName ? `Funil “${endpoint.trackingName}”` : "Toda a empresa"}</td>
                  <td className="px-3 py-3">
                    {endpoint.stats.total > 0 ? (
                      <div className="flex items-center gap-2">
                        <DeliverySparkline daily={endpoint.stats.daily} />
                        <span className="text-xs tabular-nums text-muted-foreground">{endpoint.stats.total}</span>
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground">Sem entregas</span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 tabular-nums">{formatDurationMs(endpoint.stats.avgDurationMs)}</td>
                  <td className={`whitespace-nowrap px-3 py-3 tabular-nums ${endpoint.stats.errorRate && endpoint.stats.errorRate >= 0.5 ? "text-destructive" : ""}`}>
                    {formatErrorRate(endpoint.stats.errorRate)}
                  </td>
                  <td className="px-3 py-3" onClick={(event) => event.stopPropagation()}>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" className="size-8" aria-label="Ações do destino">
                          <MoreHorizontalIcon className="size-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => router.push(`/webhooks/${endpoint.id}`)}>Ver entregas</DropdownMenuItem>
                        <DropdownMenuItem onClick={() => toggleActive(endpoint)}>{endpoint.isActive ? "Desativar" : "Ativar"}</DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem variant="destructive" onClick={() => remove(endpoint)}>
                          Apagar
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="text-xs text-muted-foreground">
        Falhou? Tentamos de novo em 1 min, 5 min, 30 min, 2 h, 6 h e 24 h. Depois de {WEBHOOK_MAX_CONSECUTIVE_FAILURES} entregas seguidas sem
        sucesso, o destino é desligado sozinho.
      </p>

    </div>
  );
}
