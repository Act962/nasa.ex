"use client";

// Detalhe de um destino (spec 0175, RF-8): entregas, corpo enviado, resposta, reenvio, teste e segredo.
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { ArrowLeftIcon, CopyIcon, EyeIcon, EyeOffIcon, RefreshCwIcon, SendIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { GUIDE_ANCHORS } from "@/features/astro-guides/lib/anchors";
import { WEBHOOK_EVENTS, WEBHOOK_SIGNATURE_HEADER, isWebhookEventType } from "../lib/events";
import {
  useDeleteWebhookEndpoint,
  useResendWebhookDelivery,
  useRotateWebhookSecret,
  useSendWebhookTestEvent,
  useUpdateWebhookEndpoint,
  useWebhookDeliveries,
  useWebhookDelivery,
  useWebhookEndpoint,
  useWebhookSecret,
  type WebhookDeliveryFilters,
} from "../hooks/use-webhooks";
import { DeliveryStatusBadge, EndpointStateBadge, ToneBadge, formatDurationMs } from "./webhook-badges";

const ALL_EVENTS = "__all__";

function formatDateTime(value: Date | string, pattern = "dd/MM HH:mm:ss"): string {
  return format(new Date(value), pattern, { locale: ptBR });
}

function prettyJson(value: unknown): string {
  if (typeof value !== "string") return JSON.stringify(value, null, 2);
  try {
    return JSON.stringify(JSON.parse(value), null, 2);
  } catch {
    return value;
  }
}

function copyText(text: string, label: string) {
  void navigator.clipboard.writeText(text).then(() => toast.success(`${label} copiado`));
}

function SecretCard({ endpointId }: { endpointId: string }) {
  const [isRevealed, setIsRevealed] = useState(false);
  const secret = useWebhookSecret(endpointId, isRevealed);
  const rotateSecret = useRotateWebhookSecret();

  const rotate = () => {
    if (!window.confirm("Trocar o segredo? O sistema de destino precisa passar a usar o novo para conferir a assinatura.")) return;
    rotateSecret.mutate({ endpointId }, { onSuccess: () => toast.success("Segredo trocado"), onError: (error) => toast.error(error.message) });
  };

  return (
    <div className="rounded-xl border bg-card p-4">
      <h3 className="mb-2 text-sm font-semibold">Segredo de assinatura</h3>
      <div className="flex items-center gap-1.5">
        <code className="flex-1 truncate rounded-md border bg-muted/40 px-2 py-1 font-mono text-xs">
          {isRevealed ? secret.data?.secret ?? (secret.isError ? "Sem permissão" : "…") : "whsec_••••••••••••••••"}
        </code>
        <Button variant="ghost" size="icon" className="size-7" onClick={() => setIsRevealed(!isRevealed)} aria-label={isRevealed ? "Esconder" : "Mostrar"}>
          {isRevealed ? <EyeOffIcon className="size-3.5" /> : <EyeIcon className="size-3.5" />}
        </Button>
        {isRevealed && secret.data && (
          <Button variant="ghost" size="icon" className="size-7" onClick={() => copyText(secret.data.secret, "Segredo")} aria-label="Copiar segredo">
            <CopyIcon className="size-3.5" />
          </Button>
        )}
      </div>
      <p className="mt-3 text-xs text-muted-foreground">
        Todo envio leva o cabeçalho <code className="font-mono">{WEBHOOK_SIGNATURE_HEADER}: t=…,v1=…</code>. Para conferir, calcule o
        HMAC-SHA256 de <code className="font-mono">t + &quot;.&quot; + corpo</code> com o segredo e compare com o <code className="font-mono">v1</code>.
      </p>
      <Button variant="link" size="sm" className="mt-1 h-auto px-0 text-xs" onClick={rotate} disabled={rotateSecret.isPending}>
        Trocar segredo
      </Button>
    </div>
  );
}

function DeliveryDetail({ deliveryId }: { deliveryId: string }) {
  const { data: delivery, isLoading } = useWebhookDelivery(deliveryId);
  const resend = useResendWebhookDelivery();

  if (isLoading || !delivery) return <Skeleton className="m-4 h-64" />;

  const handleResend = () =>
    resend.mutate(
      { deliveryId },
      {
        onSuccess: (result) =>
          result.status === "SUCCEEDED" ? toast.success("Entregue") : toast.error(result.error ?? `O destino respondeu ${result.responseStatus ?? "com erro"}`),
        onError: (error) => toast.error(error.message),
      },
    );

  return (
    <div className="min-w-0 space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 text-sm">
          <span className="font-mono font-semibold">{delivery.eventType}</span>
          <span className="text-muted-foreground">
            {" "}
            · {delivery.eventId} · {formatDurationMs(delivery.durationMs)} · {delivery.attempts}{" "}
            {delivery.attempts === 1 ? "tentativa" : "tentativas"}
          </span>
        </div>
        <Button variant="outline" size="sm" onClick={handleResend} disabled={resend.isPending}>
          <RefreshCwIcon className={cn("size-3.5", resend.isPending && "animate-spin")} />
          Reenviar
        </Button>
      </div>
      {delivery.error && <p className="rounded-md bg-destructive/10 px-3 py-2 text-xs text-destructive">{delivery.error}</p>}
      {delivery.status === "RETRYING" && delivery.nextRetryAt && (
        <p className="text-xs text-muted-foreground">Próxima tentativa às {formatDateTime(delivery.nextRetryAt, "dd/MM HH:mm")}.</p>
      )}
      <Tabs defaultValue="sent">
        <TabsList>
          <TabsTrigger value="sent">Enviado</TabsTrigger>
          <TabsTrigger value="response">Resposta</TabsTrigger>
        </TabsList>
        <TabsContent value="sent">
          <pre className="max-h-[460px] overflow-auto rounded-lg border bg-muted/30 p-3 font-mono text-xs leading-relaxed">{prettyJson(delivery.payload)}</pre>
        </TabsContent>
        <TabsContent value="response">
          <p className="mb-2 text-xs text-muted-foreground">
            Status HTTP: <span className="font-mono">{delivery.responseStatus ?? "sem resposta"}</span>
          </p>
          <pre className="max-h-[420px] overflow-auto rounded-lg border bg-muted/30 p-3 font-mono text-xs leading-relaxed">
            {delivery.responseBody ? prettyJson(delivery.responseBody) : "(vazia)"}
          </pre>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function DeliveriesPanel({ endpointId }: { endpointId: string }) {
  const [filters, setFilters] = useState<WebhookDeliveryFilters>({ outcome: "all", eventType: null, search: "" });
  const [searchDraft, setSearchDraft] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const deliveriesQuery = useWebhookDeliveries(endpointId, filters);
  const deliveries = deliveriesQuery.data?.pages.flatMap((page) => page.deliveries) ?? [];
  const activeId = selectedId ?? deliveries[0]?.id ?? null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Select value={filters.outcome} onValueChange={(outcome) => setFilters({ ...filters, outcome: outcome as WebhookDeliveryFilters["outcome"] })}>
          <SelectTrigger className="w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todas</SelectItem>
            <SelectItem value="succeeded">Com sucesso</SelectItem>
            <SelectItem value="failed">Com falha</SelectItem>
          </SelectContent>
        </Select>
        <Select
          value={filters.eventType ?? ALL_EVENTS}
          onValueChange={(value) => setFilters({ ...filters, eventType: isWebhookEventType(value) ? value : null })}
        >
          <SelectTrigger className="w-56">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL_EVENTS}>Todos os eventos</SelectItem>
            {WEBHOOK_EVENTS.map((definition) => (
              <SelectItem key={definition.type} value={definition.type}>
                {definition.type}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Input
          value={searchDraft}
          onChange={(event) => setSearchDraft(event.target.value)}
          onKeyDown={(event) => event.key === "Enter" && setFilters({ ...filters, search: searchDraft.trim() })}
          onBlur={() => setFilters({ ...filters, search: searchDraft.trim() })}
          placeholder="Buscar pelo id da entrega ou do evento"
          className="min-w-52 flex-1"
        />
      </div>

      <div className="grid overflow-hidden rounded-xl border lg:grid-cols-[340px_1fr]">
        <div className="max-h-[620px] overflow-y-auto border-b lg:border-b-0 lg:border-r">
          {deliveriesQuery.isLoading ? (
            <div className="space-y-1 p-2">
              {[0, 1, 2, 3].map((index) => (
                <Skeleton key={index} className="h-9" />
              ))}
            </div>
          ) : deliveries.length === 0 ? (
            <p className="p-6 text-center text-sm text-muted-foreground">Nenhuma entrega ainda. Use “Enviar evento de teste” para conferir o destino.</p>
          ) : (
            <>
              {deliveries.map((delivery) => (
                <button
                  key={delivery.id}
                  type="button"
                  onClick={() => setSelectedId(delivery.id)}
                  className={cn(
                    "grid w-full grid-cols-[64px_1fr_auto] items-center gap-2 border-b px-3 py-2 text-left text-xs hover:bg-muted/40",
                    activeId === delivery.id && "bg-muted/60",
                  )}
                >
                  <DeliveryStatusBadge status={delivery.status} responseStatus={delivery.responseStatus} attempts={delivery.attempts} />
                  <span className="truncate font-mono">{delivery.eventType}</span>
                  <span className="text-muted-foreground">{formatDateTime(delivery.createdAt)}</span>
                </button>
              ))}
              {deliveriesQuery.hasNextPage && (
                <Button variant="ghost" size="sm" className="w-full rounded-none" onClick={() => deliveriesQuery.fetchNextPage()} disabled={deliveriesQuery.isFetchingNextPage}>
                  Carregar mais
                </Button>
              )}
            </>
          )}
        </div>
        <div className="min-w-0 bg-card">{activeId ? <DeliveryDetail deliveryId={activeId} /> : null}</div>
      </div>
    </div>
  );
}

export function WebhookEndpointDetail({ endpointId }: { endpointId: string }) {
  const router = useRouter();
  const { data: endpoint, isLoading, isError } = useWebhookEndpoint(endpointId);
  const sendTest = useSendWebhookTestEvent();
  const updateEndpoint = useUpdateWebhookEndpoint();
  const deleteEndpoint = useDeleteWebhookEndpoint();

  if (isLoading) return <Skeleton className="h-96 w-full" />;
  if (isError || !endpoint) {
    return (
      <div className="space-y-3 py-10 text-center">
        <p className="text-sm text-muted-foreground">Destino não encontrado.</p>
        <Button variant="outline" asChild>
          <Link href="/webhooks">Voltar para Webhooks</Link>
        </Button>
      </div>
    );
  }

  const handleTest = () =>
    sendTest.mutate(
      { endpointId },
      {
        onSuccess: (result) =>
          result.status === "SUCCEEDED"
            ? toast.success(`Evento de teste entregue (${formatDurationMs(result.durationMs)})`)
            : toast.error(result.error ?? `O destino respondeu ${result.responseStatus ?? "com erro"}`),
        onError: (error) => toast.error(error.message),
      },
    );

  const toggleActive = () =>
    updateEndpoint.mutate(
      { endpointId, isActive: !endpoint.isActive },
      { onSuccess: () => toast.success(endpoint.isActive ? "Destino desativado" : "Destino ativado"), onError: (error) => toast.error(error.message) },
    );

  const remove = () => {
    if (!window.confirm(`Apagar o destino "${endpoint.name}"? O histórico de entregas dele também é apagado.`)) return;
    deleteEndpoint.mutate(
      { endpointId },
      { onSuccess: () => { toast.success("Destino apagado"); router.push("/webhooks"); }, onError: (error) => toast.error(error.message) },
    );
  };

  const eventLabelByType = new Map(WEBHOOK_EVENTS.map((definition) => [definition.type as string, definition.label]));
  const errorRate = endpoint.stats.total > 0 ? endpoint.stats.failed / endpoint.stats.total : null;

  return (
    <div className="space-y-5">
      <Link href="/webhooks" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeftIcon className="size-3.5" />
        Webhooks
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="truncate text-xl font-semibold">{endpoint.name}</h1>
            <EndpointStateBadge endpoint={{ ...endpoint, errorRate }} />
          </div>
          <button type="button" onClick={() => copyText(endpoint.url, "Endereço")} className="mt-0.5 truncate font-mono text-xs text-muted-foreground hover:text-foreground">
            POST {endpoint.url}
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" data-guide={GUIDE_ANCHORS.webhooksSendTest.id} onClick={handleTest} disabled={sendTest.isPending}>
            <SendIcon className="size-4" />
            Enviar evento de teste
          </Button>
          <Button variant="outline" onClick={toggleActive} disabled={updateEndpoint.isPending}>
            {endpoint.isActive ? "Desativar" : "Ativar"}
          </Button>
          <Button variant="outline" onClick={() => router.push(`/webhooks/${endpointId}/edit`)}>
            Editar
          </Button>
        </div>
      </div>

      {endpoint.disabledReason && !endpoint.isActive && (
        <p className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-2.5 text-sm text-destructive">
          {endpoint.disabledReason} Confira o endereço e clique em Ativar.
        </p>
      )}

      <div className="grid gap-5 xl:grid-cols-[1fr_320px]">
        <div className="min-w-0">
          <h2 className="mb-3 text-sm font-semibold">Entregas</h2>
          <DeliveriesPanel endpointId={endpointId} />
        </div>

        <div className="space-y-4">
          <div className="rounded-xl border bg-card p-4">
            <h3 className="mb-3 text-sm font-semibold">Detalhes</h3>
            <dl className="grid grid-cols-[110px_1fr] gap-x-3 gap-y-2 text-xs">
              <dt className="text-muted-foreground">Escopo</dt>
              <dd>{endpoint.trackingName ? `Funil “${endpoint.trackingName}”` : "Toda a empresa"}</dd>
              <dt className="text-muted-foreground">Criado em</dt>
              <dd>{formatDateTime(endpoint.createdAt, "dd/MM/yyyy")}</dd>
              <dt className="text-muted-foreground">Últimos 7 dias</dt>
              <dd>
                {endpoint.stats.total} entregas
                {errorRate !== null && ` · ${Math.round(errorRate * 100)}% com erro`}
              </dd>
            </dl>
          </div>

          <div className="rounded-xl border bg-card p-4">
            <h3 className="mb-3 text-sm font-semibold">Eventos ouvidos</h3>
            <div className="flex flex-wrap gap-1.5">
              {endpoint.events.map((eventType) => (
                <span key={eventType} title={eventLabelByType.get(eventType)}>
                  <ToneBadge tone="muted">
                    <span className="font-mono">{eventType}</span>
                  </ToneBadge>
                </span>
              ))}
            </div>
          </div>

          <SecretCard endpointId={endpointId} />

          <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive" onClick={remove} disabled={deleteEndpoint.isPending}>
            Apagar destino
          </Button>
        </div>
      </div>

    </div>
  );
}
