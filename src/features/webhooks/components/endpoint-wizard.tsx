"use client";

// Cadastro e edição de um destino em tela cheia, em passos, no estilo do Stripe (spec 0176, RF-2).
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeftIcon, ArrowRightIcon, CheckIcon, ChevronRightIcon, SearchIcon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { GUIDE_ANCHORS } from "@/features/astro-guides/lib/anchors";
import { GUIDE_RESULT_KINDS } from "@/features/astro-guides/lib/result-kinds";
import { emitTourResult } from "@/features/tour/store";
import { WEBHOOK_EVENTS, WEBHOOK_SIGNATURE_HEADER, groupWebhookEventsByModule, type WebhookEventType } from "../lib/events";
import { isWebhookEventType, subjectOfEvent, type WebhookSubject } from "@/modules/webhooks/domain/event-catalog";
import { useCreateWebhookEndpoint, useUpdateWebhookEndpoint, useWebhookEndpoint, useWebhookTrackingOptions } from "../hooks/use-webhooks";
import { ToneBadge } from "./webhook-badges";

type EditableEndpoint = { id: string; name: string; url: string; events: string[]; trackingId: string | null };

const STEPS = [
  { title: "Selecionar eventos", hint: "O que vai ser enviado" },
  { title: "Configurar destino", hint: "Para onde vai" },
  { title: "Revisar", hint: "Conferir e salvar" },
] as const;

const WHOLE_COMPANY = "__all__";
const EVENT_LABEL_BY_TYPE = new Map(WEBHOOK_EVENTS.map((definition) => [definition.type as string, definition.label]));

export function EndpointWizardPage({ endpointId }: { endpointId?: string }) {
  const { data: endpoint, isLoading } = useWebhookEndpoint(endpointId ?? "", Boolean(endpointId));
  if (endpointId && isLoading) return <WizardShell title="Editar destino" closeHref={`/webhooks/${endpointId}`} />;
  if (endpointId && !endpoint) {
    return (
      <WizardShell title="Editar destino" closeHref="/webhooks">
        <p className="py-20 text-center text-sm text-muted-foreground">Destino não encontrado.</p>
      </WizardShell>
    );
  }
  return (
    <EndpointWizard
      endpoint={endpoint ? { id: endpoint.id, name: endpoint.name, url: endpoint.url, events: endpoint.events, trackingId: endpoint.trackingId } : undefined}
    />
  );
}

function WizardShell({ title, closeHref, children }: { title: string; closeHref: string; children?: React.ReactNode }) {
  const router = useRouter();
  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") router.push(closeHref);
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [closeHref, router]);

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-background">
      <header className="flex h-14 shrink-0 items-center gap-3 border-b px-4">
        <Button variant="ghost" size="icon" className="size-8" asChild aria-label="Fechar">
          <Link href={closeHref}>
            <XIcon className="size-4" />
          </Link>
        </Button>
        <span className="h-5 w-px bg-border" />
        <h1 className="text-sm font-semibold">{title}</h1>
      </header>
      {children}
    </div>
  );
}

function EndpointWizard({ endpoint }: { endpoint?: EditableEndpoint }) {
  const router = useRouter();
  const isEditing = Boolean(endpoint);
  const closeHref = endpoint ? `/webhooks/${endpoint.id}` : "/webhooks";
  const createEndpoint = useCreateWebhookEndpoint();
  const updateEndpoint = useUpdateWebhookEndpoint();
  const [stepIndex, setStepIndex] = useState(0);
  const [selectedEvents, setSelectedEvents] = useState<Set<string>>(new Set(endpoint?.events ?? []));
  const [name, setName] = useState(endpoint?.name ?? "");
  const [url, setUrl] = useState(endpoint?.url ?? "");
  const [trackingId, setTrackingId] = useState<string | null>(endpoint?.trackingId ?? null);
  const trackingOptions = useWebhookTrackingOptions();
  const trackingName = trackingOptions.data?.find((tracking) => tracking.id === trackingId)?.name;

  const isUrlFilled = /^https:\/\/\S+\.\S+/.test(url.trim());
  const canContinue = stepIndex === 0 ? selectedEvents.size > 0 : stepIndex === 1 ? name.trim() !== "" && isUrlFilled : true;
  const isPending = createEndpoint.isPending || updateEndpoint.isPending;

  const handleSave = () => {
    const events = [...selectedEvents] as WebhookEventType[];
    const input = { name: name.trim(), url: url.trim(), events, trackingId };
    if (endpoint) {
      updateEndpoint.mutate(
        { endpointId: endpoint.id, ...input },
        {
          onSuccess: () => {
            toast.success("Destino atualizado");
            router.push(closeHref);
          },
          onError: (error) => toast.error(error.message),
        },
      );
      return;
    }
    createEndpoint.mutate(input, {
      onSuccess: (created) => {
        toast.success("Destino criado. Envie um evento de teste para conferir.");
        emitTourResult({ kind: GUIDE_RESULT_KINDS.webhookEndpointCreated, href: `/webhooks/${created.id}` });
        router.push(`/webhooks/${created.id}`);
      },
      onError: (error) => toast.error(error.message),
    });
  };

  const isLastStep = stepIndex === STEPS.length - 1;

  return (
    <WizardShell title={isEditing ? "Editar destino" : "Adicionar destino"} closeHref={closeHref}>
      <div className="flex min-h-0 flex-1 justify-center overflow-hidden">
        <div className="grid min-h-0 w-full max-w-6xl grid-cols-1 gap-10 px-6 md:grid-cols-[220px_1fr]">
          <Stepper stepIndex={stepIndex} onSelect={(index) => index < stepIndex && setStepIndex(index)} />

          <div className="flex min-h-0 flex-col">
            <div className="min-h-0 flex-1 overflow-y-auto py-10 pr-1">
              {stepIndex === 0 && <EventsStep selectedEvents={selectedEvents} onChange={setSelectedEvents} />}
              {stepIndex === 1 && (
                <DestinationStep
                  name={name}
                  url={url}
                  trackingId={trackingId}
                  trackingOptions={trackingOptions.data ?? []}
                  firstEvent={[...selectedEvents][0]}
                  onNameChange={setName}
                  onUrlChange={setUrl}
                  onTrackingChange={setTrackingId}
                />
              )}
              {stepIndex === 2 && (
                <ReviewStep
                  name={name}
                  url={url}
                  scope={trackingId ? `Só o funil “${trackingName ?? "…"}”` : "Toda a empresa"}
                  events={[...selectedEvents]}
                  onEdit={setStepIndex}
                />
              )}
            </div>

            <footer className="flex shrink-0 items-center justify-between border-t py-4">
              <Button variant="link" className="px-0 text-muted-foreground" asChild>
                <Link href={closeHref}>Cancelar</Link>
              </Button>
              <div className="flex items-center gap-2">
                {stepIndex > 0 && (
                  <Button variant="outline" onClick={() => setStepIndex(stepIndex - 1)}>
                    <ArrowLeftIcon className="size-4" />
                    Voltar
                  </Button>
                )}
                {isLastStep ? (
                  <Button onClick={handleSave} disabled={isPending}>
                    {isEditing ? "Salvar alterações" : "Criar destino"}
                  </Button>
                ) : (
                  <Button onClick={() => setStepIndex(stepIndex + 1)} disabled={!canContinue}>
                    Continuar
                    <ArrowRightIcon className="size-4" />
                  </Button>
                )}
              </div>
            </footer>
          </div>
        </div>
      </div>
    </WizardShell>
  );
}

function Stepper({ stepIndex, onSelect }: { stepIndex: number; onSelect: (index: number) => void }) {
  return (
    <nav className="hidden pt-10 md:block" aria-label="Passos">
      <ol>
        {STEPS.map((step, index) => {
          const isDone = index < stepIndex;
          const isCurrent = index === stepIndex;
          return (
            <li key={step.title} className="relative flex gap-3 pb-7 last:pb-0">
              {index < STEPS.length - 1 && (
                <span className={cn("absolute left-[9px] top-6 h-[calc(100%-20px)] w-px", isDone ? "bg-primary" : "border-l border-dashed")} />
              )}
              <button
                type="button"
                disabled={!isDone}
                onClick={() => onSelect(index)}
                className={cn(
                  "relative z-10 mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border-2 bg-background",
                  isCurrent && "border-primary",
                  isDone && "border-primary bg-primary text-primary-foreground",
                  !isCurrent && !isDone && "border-dashed border-muted-foreground/40",
                )}
              >
                {isDone && <CheckIcon className="size-3" strokeWidth={3} />}
              </button>
              <div>
                <p className={cn("text-sm", isCurrent ? "font-medium text-primary" : isDone ? "text-foreground" : "text-muted-foreground")}>{step.title}</p>
                <p className="text-xs text-muted-foreground">{step.hint}</p>
              </div>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function StepHeading({ title, description }: { title: string; description: string }) {
  return (
    <div className="mb-6">
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{description}</p>
    </div>
  );
}

function EventsStep({ selectedEvents, onChange }: { selectedEvents: Set<string>; onChange: (next: Set<string>) => void }) {
  const [tab, setTab] = useState<"all" | "selected">("all");
  const [search, setSearch] = useState("");
  const [openModules, setOpenModules] = useState<Set<string>>(() => new Set(groupWebhookEventsByModule().map((group) => group.module)));

  const groups = useMemo(() => {
    const term = search.trim().toLocaleLowerCase("pt-BR");
    return groupWebhookEventsByModule()
      .map((group) => ({
        ...group,
        events: group.events.filter(
          (definition) =>
            (tab === "all" || selectedEvents.has(definition.type)) &&
            (!term ||
              definition.type.includes(term) ||
              definition.label.toLocaleLowerCase("pt-BR").includes(term) ||
              group.module.toLocaleLowerCase("pt-BR").includes(term)),
        ),
      }))
      .filter((group) => group.events.length > 0);
  }, [search, tab, selectedEvents]);

  const visibleTypes = groups.flatMap((group) => group.events.map((definition) => definition.type as string));
  const selectedVisible = visibleTypes.filter((type) => selectedEvents.has(type)).length;

  const setMany = (types: string[], isChecked: boolean) => {
    const next = new Set(selectedEvents);
    for (const type of types) {
      if (isChecked) next.add(type);
      else next.delete(type);
    }
    onChange(next);
  };

  const toggleModule = (module: string) =>
    setOpenModules((current) => {
      const next = new Set(current);
      if (next.has(module)) next.delete(module);
      else next.add(module);
      return next;
    });

  return (
    <div data-guide={GUIDE_ANCHORS.webhooksEvents.id}>
      <StepHeading
        title="Selecionar eventos"
        description="Escolha o que acontece na ÓRBITA que deve avisar o seu sistema. A cada evento, mandamos um POST com os dados completos do lead, prontos para usar no n8n."
      />

      <div className="mb-4 flex gap-6 border-b text-sm">
        {(
          [
            ["all", "Todos os eventos", WEBHOOK_EVENTS.length],
            ["selected", "Selecionados", selectedEvents.size],
          ] as const
        ).map(([value, label, count]) => (
          <button
            key={value}
            type="button"
            onClick={() => setTab(value)}
            className={cn(
              "-mb-px flex items-center gap-2 border-b-2 pb-2.5 transition-colors",
              tab === value ? "border-primary font-medium text-primary" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {label}
            <span className={cn("rounded-full px-1.5 py-px text-[11px] tabular-nums", tab === value ? "bg-primary/10" : "bg-muted")}>{count}</span>
          </button>
        ))}
      </div>

      <div className="relative mb-3">
        <SearchIcon className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Encontre o evento por nome ou descrição…" className="h-10 pl-9" />
      </div>

      {groups.length === 0 ? (
        <p className="rounded-lg border border-dashed py-10 text-center text-sm text-muted-foreground">
          {tab === "selected" ? "Nenhum evento selecionado ainda." : "Nenhum evento com esse nome."}
        </p>
      ) : (
        <>
          <label className="flex cursor-pointer items-center gap-2.5 px-3 py-3 text-sm font-medium">
            <Checkbox
              checked={selectedVisible === visibleTypes.length ? true : selectedVisible > 0 ? "indeterminate" : false}
              onCheckedChange={(checked) => setMany(visibleTypes, checked === true)}
            />
            Selecionar tudo
          </label>

          <div className="divide-y overflow-hidden rounded-xl border">
            {groups.map((group) => {
              const isOpen = openModules.has(group.module) || search.trim() !== "";
              const groupTypes = group.events.map((definition) => definition.type as string);
              const selectedInGroup = groupTypes.filter((type) => selectedEvents.has(type)).length;
              return (
                <div key={group.module}>
                  <div className="flex items-center gap-2.5 px-3 py-3 hover:bg-muted/30">
                    <Checkbox
                      checked={selectedInGroup === groupTypes.length ? true : selectedInGroup > 0 ? "indeterminate" : false}
                      onCheckedChange={(checked) => setMany(groupTypes, checked === true)}
                      aria-label={`Selecionar ${group.module}`}
                    />
                    <button type="button" onClick={() => toggleModule(group.module)} className="flex flex-1 items-center gap-1.5 text-left text-sm font-medium">
                      <ChevronRightIcon className={cn("size-4 text-muted-foreground transition-transform", isOpen && "rotate-90")} />
                      {group.module}
                    </button>
                    <span className="text-xs tabular-nums text-muted-foreground">
                      {selectedInGroup > 0 ? `${selectedInGroup} de ${groupTypes.length}` : `${groupTypes.length} ${groupTypes.length === 1 ? "evento" : "eventos"}`}
                    </span>
                  </div>
                  {isOpen && (
                    <div className="pb-1.5">
                      {group.events.map((definition) => {
                        const isChecked = selectedEvents.has(definition.type);
                        return (
                          <label
                            key={definition.type}
                            className={cn("ml-9 mr-2 flex cursor-pointer items-center gap-3 rounded-md px-3 py-2 hover:bg-muted/40", isChecked && "bg-primary/5")}
                          >
                            <Checkbox checked={isChecked} onCheckedChange={(checked) => setMany([definition.type], checked === true)} />
                            <span className="min-w-0 flex-1">
                              <span className="block font-mono text-xs">{definition.type}</span>
                              <span className="block text-xs text-muted-foreground">{definition.label}</span>
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
      <p className="mt-4 text-xs text-muted-foreground">Em breve: ganho e perda do lead, mensagens do chat e tarefas do Workspace.</p>
    </div>
  );
}

function DestinationStep(props: {
  name: string;
  url: string;
  trackingId: string | null;
  trackingOptions: { id: string; name: string }[];
  firstEvent?: string;
  onNameChange: (value: string) => void;
  onUrlChange: (value: string) => void;
  onTrackingChange: (value: string | null) => void;
}) {
  const isHttp = /^http:\/\//i.test(props.url.trim());
  return (
    <div>
      <StepHeading title="Configurar destino" description="Informe o endereço que vai receber os eventos. No n8n, é a URL de produção do nó Webhook, com método POST." />
      <div className="grid gap-8 lg:grid-cols-[1fr_360px]">
        <div className="space-y-5">
          <div className="space-y-1.5">
            <Label htmlFor="webhook-name">Nome</Label>
            <Input id="webhook-name" value={props.name} maxLength={80} onChange={(event) => props.onNameChange(event.target.value)} placeholder="Ex.: n8n — Leads FCS" className="h-10" />
            <p className="text-xs text-muted-foreground">Só para você reconhecer na lista.</p>
          </div>

          <div className="space-y-1.5" data-guide={GUIDE_ANCHORS.webhooksEndpointUrl.id}>
            <Label htmlFor="webhook-url">URL do destino</Label>
            <Input
              id="webhook-url"
              value={props.url}
              onChange={(event) => props.onUrlChange(event.target.value)}
              placeholder="https://n8n.suaempresa.com/webhook/..."
              className="h-10 font-mono text-xs"
            />
            <p className={cn("text-xs", isHttp ? "text-destructive" : "text-muted-foreground")}>
              {isHttp ? "Use https: endereços sem cadeado não são aceitos." : "Só endereços https e públicos."}
            </p>
          </div>

          <div className="space-y-2">
            <Label>De onde vêm os eventos</Label>
            <div className="grid gap-2 sm:grid-cols-2">
              {[
                { isSelected: props.trackingId === null, title: "Toda a empresa", hint: "Eventos de todos os funis", onClick: () => props.onTrackingChange(null) },
                {
                  isSelected: props.trackingId !== null,
                  title: "Um funil",
                  hint: "Só os leads de um funil",
                  onClick: () => props.trackingId === null && props.onTrackingChange(props.trackingOptions[0]?.id ?? null),
                },
              ].map((option) => (
                <button
                  key={option.title}
                  type="button"
                  onClick={option.onClick}
                  className={cn(
                    "rounded-lg border px-3 py-2.5 text-left transition-colors",
                    option.isSelected ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:bg-muted/40",
                  )}
                >
                  <p className="text-sm font-medium">{option.title}</p>
                  <p className="text-xs text-muted-foreground">{option.hint}</p>
                </button>
              ))}
            </div>
            {props.trackingId !== null && (
              <Select value={props.trackingId} onValueChange={props.onTrackingChange}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Escolha o funil" />
                </SelectTrigger>
                <SelectContent>
                  {props.trackingOptions.map((tracking) => (
                    <SelectItem key={tracking.id} value={tracking.id}>
                      {tracking.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>
        </div>

        <PayloadPreview eventType={props.firstEvent ?? "lead.created"} />
      </div>
    </div>
  );
}

const SAMPLE_LEAD = {
  id: "lead_…",
  name: "Maria Souza",
  email: "maria@exemplo.com",
  phone: "5586999999999",
  tracking: { id: "trk_…", name: "Comercial" },
  status: { id: "st_…", name: "Novo lead" },
  responsible: { id: "usr_…", name: "Ana", email: "ana@empresa.com" },
  tags: [{ id: "tag_…", name: "Instagram" }],
  url: "https://…/contatos/lead_…",
};

// Exemplo resumido do corpo por tipo de registro; o envio real traz todos os campos.
const SAMPLE_DATA_BY_SUBJECT: Record<WebhookSubject, Record<string, unknown>> = {
  lead: { lead: SAMPLE_LEAD, change: { from: { id: "st_…", name: "Novo lead" }, to: { id: "st_…", name: "Em negociação" } } },
  appointment: {
    appointment: {
      id: "apt_…",
      title: "Avaliação",
      status: "CONFIRMED",
      startsAt: "2026-12-10T13:00:00.000Z",
      endsAt: "2026-12-10T13:30:00.000Z",
      durationMinutes: 30,
      professional: { id: "usr_…", name: "Dra. Paula" },
      agenda: { id: "agd_…", name: "Consultas", bookingUrl: "https://…" },
    },
    lead: SAMPLE_LEAD,
  },
  proposal: {
    proposal: {
      id: "prp_…",
      number: 42,
      title: "Plano anual",
      status: "ENVIADA",
      items: [{ product: { id: "prd_…", name: "Consultoria" }, quantity: 1, unitValue: 1500, discount: 0, total: 1500 }],
      totals: { gross: 1500, discount: 0, total: 1500 },
      publicUrl: "https://…/proposta/…",
    },
    lead: SAMPLE_LEAD,
    change: { fromStatus: "RASCUNHO", toStatus: "ENVIADA" },
  },
  contract: {
    contract: {
      id: "ctr_…",
      number: 7,
      status: "ATIVO",
      value: 1500,
      signers: [{ name: "Maria Souza", email: "maria@exemplo.com", signedAt: "2026-12-08T14:30:00.000Z" }],
      isFullySigned: true,
    },
    proposal: { id: "prp_…", number: 42, title: "Plano anual" },
    lead: SAMPLE_LEAD,
  },
  form_response: {
    form: {
      id: "frm_…",
      name: "Pré-cadastro",
      responseId: "rsp_…",
      answers: [{ field: "Qual seu objetivo?", fieldId: "blk_…", value: "Emagrecer" }],
      answersByField: { "Qual seu objetivo?": "Emagrecer" },
    },
    lead: SAMPLE_LEAD,
  },
  form: {
    form: {
      id: "frm_…",
      name: "Pré-cadastro",
      published: true,
      publicUrl: "https://…/submit-form/frm_…",
      fields: [{ id: "blk_…", label: "Qual seu objetivo?", type: "TextField" }],
    },
  },
};

function PayloadPreview({ eventType }: { eventType: string }) {
  const subject: WebhookSubject = isWebhookEventType(eventType) ? subjectOfEvent(eventType) : "lead";
  const example = JSON.stringify(
    {
      id: "evt_9f2c…",
      type: eventType,
      createdAt: "2026-12-08T14:32:10.000Z",
      organization: { id: "org_…", name: "Sua empresa" },
      data: { ...SAMPLE_DATA_BY_SUBJECT[subject], actorUserId: "usr_…" },
    },
    null,
    2,
  );
  return (
    <aside className="h-fit overflow-hidden rounded-xl border bg-muted/30">
      <div className="border-b px-4 py-2.5">
        <p className="text-xs font-medium">O que chega no destino</p>
        <p className="text-[11px] text-muted-foreground">POST · application/json</p>
      </div>
      <div className="space-y-0.5 border-b px-4 py-2.5 font-mono text-[11px] text-muted-foreground">
        <p>X-Orbita-Event: {eventType}</p>
        <p>X-Orbita-Delivery: dlv_…</p>
        <p>{WEBHOOK_SIGNATURE_HEADER}: t=…,v1=…</p>
      </div>
      <pre className="max-h-80 overflow-auto px-4 py-3 font-mono text-[11px] leading-relaxed">{example}</pre>
    </aside>
  );
}

function ReviewStep(props: { name: string; url: string; scope: string; events: string[]; onEdit: (stepIndex: number) => void }) {
  const rows: { label: string; stepIndex: number; value: React.ReactNode }[] = [
    { label: "Nome", stepIndex: 1, value: props.name },
    { label: "URL", stepIndex: 1, value: <span className="break-all font-mono text-xs">POST {props.url}</span> },
    { label: "Escopo", stepIndex: 1, value: props.scope },
    {
      label: `Eventos (${props.events.length})`,
      stepIndex: 0,
      value: (
        <div className="flex flex-wrap gap-1.5">
          {props.events.map((eventType) => (
            <span key={eventType} title={EVENT_LABEL_BY_TYPE.get(eventType)}>
              <ToneBadge tone="muted">
                <span className="font-mono">{eventType}</span>
              </ToneBadge>
            </span>
          ))}
        </div>
      ),
    },
  ];
  return (
    <div>
      <StepHeading title="Revisar" description="Confira antes de salvar. Depois, use “Enviar evento de teste” na página do destino para ver se chegou." />
      <dl className="divide-y rounded-xl border">
        {rows.map((row) => (
          <div key={row.label} className="grid grid-cols-[140px_1fr_auto] items-start gap-4 px-4 py-3.5 text-sm">
            <dt className="text-muted-foreground">{row.label}</dt>
            <dd className="min-w-0">{row.value}</dd>
            <button type="button" onClick={() => props.onEdit(row.stepIndex)} className="text-xs font-medium text-primary hover:underline">
              Alterar
            </button>
          </div>
        ))}
      </dl>
      <p className="mt-4 text-xs text-muted-foreground">
        Cada envio vai assinado com uma chave secreta (cabeçalho {WEBHOOK_SIGNATURE_HEADER}). Ela aparece na página do destino depois de criar.
      </p>
    </div>
  );
}
