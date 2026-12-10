"use client";
/* eslint-disable orbita/no-hardcoded-color -- imita as cores do WhatsApp, não o tema do app */

// Celular do simulador (spec 0178): conversa com o fluxo como cliente, com a cara do WhatsApp, sem enviar nada de verdade.
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowLeftIcon,
  CameraIcon,
  CheckCheckIcon,
  ExternalLinkIcon,
  FastForwardIcon,
  FileTextIcon,
  ListIcon,
  PaperclipIcon,
  RotateCcwIcon,
  SendHorizontalIcon,
  SmileIcon,
  TimerOffIcon,
  VariableIcon,
  XIcon,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useConstructUrl } from "@/hooks/use-construct-url";
import { cn } from "@/lib/utils";
import { DEFAULT_SIMULATED_NAME, type SimulatedButton, type SimulationEvent } from "../../lib/simulation";
import type { SimulationState } from "../../server/simulator/run-simulation";
import { useSimulateAttendanceFlow } from "../../hooks/use-attendance-flows";

type ChatItem =
  | { id: string; from: "client"; text: string; time: string; isPhoto?: boolean }
  | { id: string; from: "flow"; event: SimulationEvent; time: string };

type SimulationStepInput =
  | { kind: "start"; leadName: string; firstMessage: string }
  | { kind: "reply"; state: SimulationState; text: string; clickedId?: string; hasMedia?: boolean }
  | { kind: "skipWait"; state: SimulationState };

function nowLabel(): string {
  return new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

let itemSequence = 0;
function nextItemId(): string {
  itemSequence += 1;
  return `item-${itemSequence}`;
}

interface Props {
  workflowId: string;
  /** Aviso quando o desenho na tela ainda não é o salvo (o teste usa o salvo). */
  saveWarning: string | null;
  onActiveNodeChange: (nodeId: string | null) => void;
  onClose: () => void;
}

export function FlowSimulator({ workflowId, saveWarning, onActiveNodeChange, onClose }: Props) {
  const simulate = useSimulateAttendanceFlow();
  const [leadName, setLeadName] = useState(DEFAULT_SIMULATED_NAME);
  const [items, setItems] = useState<ChatItem[]>([]);
  const [state, setState] = useState<SimulationState | null>(null);
  const [hasStarted, setHasStarted] = useState(false);
  const [hasEnded, setHasEnded] = useState(false);
  const [draft, setDraft] = useState("");
  const [variables, setVariables] = useState<Record<string, string>>({});
  const [tags, setTags] = useState<string[]>([]);
  const [openList, setOpenList] = useState<{ title: string; options: SimulatedButton[] } | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  // Cada Reiniciar abre uma conversa nova: resposta que chega da conversa anterior é descartada.
  const conversationRef = useRef(0);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [items, simulate.isPending]);

  const runStep = (step: SimulationStepInput) => {
    const conversation = conversationRef.current;
    simulate.mutate(
      { workflowId, step },
      {
        onSuccess: (result) => {
          if (conversation !== conversationRef.current) return;
          const time = nowLabel();
          setItems((current) => [...current, ...result.events.map((event) => ({ id: nextItemId(), from: "flow" as const, event, time }))]);
          setState(result.state as SimulationState | null);
          setVariables(result.variables);
          setTags(result.tags);
          setHasEnded(result.state === null);
          onActiveNodeChange(result.state?.waitingNodeId ?? null);
        },
        onError: (error) => {
          if (conversation === conversationRef.current) toast.error(error.message);
        },
      },
    );
  };

  const sendAsClient = (text: string, options: { clickedId?: string; isPhoto?: boolean } = {}) => {
    if (simulate.isPending) return;
    if (hasStarted && !state) {
      toast.info("O fluxo terminou. Toque em Reiniciar para testar de novo.");
      return;
    }
    setItems((current) => [...current, { id: nextItemId(), from: "client", text, time: nowLabel(), isPhoto: options.isPhoto }]);
    if (!hasStarted) {
      setHasStarted(true);
      runStep({ kind: "start", leadName, firstMessage: text });
      return;
    }
    if (state) runStep({ kind: "reply", state, text, clickedId: options.clickedId, hasMedia: options.isPhoto });
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const text = draft.trim();
    if (!text || simulate.isPending) return;
    setDraft("");
    sendAsClient(text);
  };

  const restart = () => {
    conversationRef.current += 1;
    setItems([]);
    setState(null);
    setHasStarted(false);
    setHasEnded(false);
    setVariables({});
    setTags([]);
    setOpenList(null);
    onActiveNodeChange(null);
  };

  const tapOption = (option: SimulatedButton) => {
    setOpenList(null);
    sendAsClient(option.text, { clickedId: option.id });
  };

  return (
    <aside className="flex w-[400px] shrink-0 flex-col gap-3 overflow-y-auto border-l border-border bg-muted/30 p-4">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm font-semibold">Testar o fluxo</p>
          <p className="text-xs text-muted-foreground">Nada vai para o WhatsApp nem para o funil.</p>
        </div>
        <Button variant="ghost" size="icon" onClick={onClose} title="Fechar o teste">
          <XIcon className="size-4" />
        </Button>
      </div>

      {saveWarning && <p className="rounded-md bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-400">{saveWarning}</p>}

      <div className="flex items-center gap-2">
        <Input value={leadName} disabled={hasStarted} onChange={(event) => setLeadName(event.target.value)} className="h-8 text-sm" placeholder="Nome do cliente" title="Nome do cliente fictício" />
        <Button variant="outline" size="sm" onClick={restart} disabled={!hasStarted}>
          <RotateCcwIcon className="size-3.5" /> Reiniciar
        </Button>
        <VariablesPopover variables={variables} tags={tags} />
      </div>

      <div className="mx-auto flex h-[640px] w-[340px] shrink-0 flex-col overflow-hidden rounded-[2.5rem] border-[10px] border-neutral-900 bg-neutral-900 shadow-xl">
        <div className="flex items-center justify-between bg-[#075E54] px-5 pb-1 pt-2 text-[11px] text-white/90">
          <span>{nowLabel()}</span>
          <span className="h-4 w-20 rounded-full bg-neutral-900" />
          <span>5G ▮</span>
        </div>
        <div className="flex items-center gap-3 bg-[#075E54] px-3 pb-2.5 text-white">
          <ArrowLeftIcon className="size-5" />
          <div className="flex size-9 items-center justify-center rounded-full bg-white/25 text-sm font-semibold">{(leadName.trim() || "C")[0]?.toUpperCase()}</div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">Sua empresa</p>
            <p className="text-[11px] text-white/80">{simulate.isPending ? "digitando…" : "online"}</p>
          </div>
        </div>

        <div ref={scrollRef} className="relative flex-1 space-y-2 overflow-y-auto bg-[#ECE5DD] px-3 py-3">
          {!hasStarted && (
            <p className="mx-auto mt-6 max-w-[240px] rounded-lg bg-[#FFF5C4] px-3 py-2 text-center text-xs text-neutral-700 shadow-sm">
              Escreva a primeira mensagem como se fosse o cliente. O fluxo começa pelo Bloco inicial, qualquer que seja a regra de entrada.
            </p>
          )}
          {items.map((item) =>
            item.from === "client" ? (
              <ClientBubble key={item.id} text={item.text} time={item.time} isPhoto={item.isPhoto} />
            ) : (
              <FlowItem key={item.id} event={item.event} time={item.time} isBusy={simulate.isPending || hasEnded} onTap={tapOption} onOpenList={setOpenList} />
            ),
          )}
          {simulate.isPending && <TypingBubble />}
          {openList && <ListSheet title={openList.title} options={openList.options} onPick={tapOption} onClose={() => setOpenList(null)} />}
        </div>

        <form onSubmit={handleSubmit} className="flex items-center gap-2 bg-[#F0F0F0] px-2 py-2">
          <div className="flex min-w-0 flex-1 items-center gap-2 rounded-full bg-white px-3 py-1.5">
            <SmileIcon className="size-5 shrink-0 text-neutral-500" />
            <input
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Mensagem"
              className="min-w-0 flex-1 bg-transparent text-sm text-neutral-900 outline-none placeholder:text-neutral-500"
            />
            <button type="button" title="Mandar uma foto (simulada)" onClick={() => sendAsClient("📷 Foto", { isPhoto: true })} disabled={!hasStarted}>
              <PaperclipIcon className="size-5 text-neutral-500" />
            </button>
            <CameraIcon className="size-5 shrink-0 text-neutral-500" />
          </div>
          <button type="submit" className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[#00A884] text-white" aria-label="Enviar">
            <SendHorizontalIcon className="size-5" />
          </button>
        </form>
      </div>

      {state && (
        <div className="flex flex-wrap justify-center gap-2">
          {state.waitKind === "TIME" ? (
            <Button variant="outline" size="sm" disabled={simulate.isPending} onClick={() => runStep({ kind: "skipWait", state })}>
              <FastForwardIcon className="size-3.5" /> Pular espera ({formatMinutes(state.timeoutMinutes)})
            </Button>
          ) : (
            <Button variant="outline" size="sm" disabled={simulate.isPending} onClick={() => runStep({ kind: "skipWait", state })} title="Como se o cliente não respondesse até o prazo do bloco">
              <TimerOffIcon className="size-3.5" /> Simular sem resposta
            </Button>
          )}
        </div>
      )}
    </aside>
  );
}

function formatMinutes(minutes: number): string {
  if (minutes >= 1440 && minutes % 1440 === 0) return `${minutes / 1440} dia(s)`;
  if (minutes >= 60 && minutes % 60 === 0) return `${minutes / 60} h`;
  return `${minutes} min`;
}

function ClientBubble({ text, time, isPhoto }: { text: string; time: string; isPhoto?: boolean }) {
  return (
    <div className="flex justify-end">
      <div className="max-w-[78%] rounded-lg rounded-tr-none bg-[#DCF8C6] px-2.5 py-1.5 text-sm text-neutral-900 shadow-sm">
        {isPhoto && <div className="mb-1 flex h-24 w-40 items-center justify-center rounded bg-neutral-300 text-xs text-neutral-600">Foto do cliente</div>}
        <p className="whitespace-pre-wrap break-words">{text}</p>
        <p className="mt-0.5 flex items-center justify-end gap-1 text-[10px] text-neutral-500">
          {time} <CheckCheckIcon className="size-3 text-sky-500" />
        </p>
      </div>
    </div>
  );
}

function TypingBubble() {
  return (
    <div className="flex">
      <div className="flex gap-1 rounded-lg rounded-tl-none bg-white px-3 py-2.5 shadow-sm">
        {[0, 150, 300].map((delay) => (
          <span key={delay} className="size-1.5 animate-bounce rounded-full bg-neutral-400" style={{ animationDelay: `${delay}ms` }} />
        ))}
      </div>
    </div>
  );
}

function MediaPreview({ media }: { media: NonNullable<Extract<SimulationEvent, { kind: "message" }>["media"]> }) {
  const url = useConstructUrl(media.url);
  if (media.type === "image") {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={url} alt="" className="mb-1 max-h-48 w-full rounded object-cover" />;
  }
  if (media.type === "video") return <video src={url} controls className="mb-1 max-h-48 w-full rounded" />;
  if (media.type === "audio") return <audio src={url} controls className="mb-1 w-full" />;
  return (
    <a href={url} target="_blank" rel="noreferrer" className="mb-1 flex items-center gap-2 rounded bg-neutral-100 px-2 py-2 text-xs text-neutral-700">
      <FileTextIcon className="size-5 text-rose-500" /> {media.fileName || "Documento"}
    </a>
  );
}

function FlowItem({
  event,
  time,
  isBusy,
  onTap,
  onOpenList,
}: {
  event: SimulationEvent;
  time: string;
  isBusy: boolean;
  onTap: (option: SimulatedButton) => void;
  onOpenList: (list: { title: string; options: SimulatedButton[] }) => void;
}) {
  if (event.kind === "notice" || event.kind === "error") {
    return (
      <p
        className={cn(
          "mx-auto max-w-[90%] rounded-md px-2.5 py-1 text-center text-[11px] shadow-sm",
          event.kind === "error" ? "bg-rose-100 text-rose-800" : "bg-[#FFF5C4] text-neutral-700",
        )}
      >
        {event.kind === "error" ? "⚠️ " : "⚙️ "}
        {event.text}
      </p>
    );
  }
  if (event.kind === "choice") {
    return (
      <div className="mx-auto max-w-[92%] rounded-md bg-[#FFF5C4] px-2.5 py-2 text-center text-[11px] text-neutral-700 shadow-sm">
        <p>{event.text}</p>
        <div className="mt-2 flex flex-wrap justify-center gap-1.5">
          {event.options.map((option) => (
            <button key={option.id} type="button" disabled={isBusy} onClick={() => onTap(option)} className="rounded-full border border-neutral-400 bg-white px-2.5 py-1 text-[11px] font-medium hover:bg-neutral-50 disabled:opacity-50">
              {option.text}
            </button>
          ))}
        </div>
      </div>
    );
  }

  const isList = event.menuFormat === "LIST";
  return (
    <div className="flex">
      <div className="max-w-[82%]">
        <div className="rounded-lg rounded-tl-none bg-white px-2.5 py-1.5 text-sm text-neutral-900 shadow-sm">
          {event.media && <MediaPreview media={event.media} />}
          {event.header && <p className="mb-0.5 font-semibold">{event.header}</p>}
          {event.text && <p className="whitespace-pre-wrap break-words">{event.text}</p>}
          {event.footer && <p className="mt-1 text-xs text-neutral-500">{event.footer}</p>}
          <p className="mt-0.5 text-right text-[10px] text-neutral-500">{time}</p>
        </div>
        {event.link && (
          <a href={event.link.url} target="_blank" rel="noreferrer" className="mt-0.5 flex items-center justify-center gap-1.5 rounded-lg bg-white py-2 text-sm font-medium text-[#027EB5] shadow-sm">
            <ExternalLinkIcon className="size-4" /> {event.link.text}
          </a>
        )}
        {event.buttons && isList && (
          <button
            type="button"
            disabled={isBusy}
            onClick={() => onOpenList({ title: event.listButton || "Ver opções", options: event.buttons ?? [] })}
            className="mt-0.5 flex w-full items-center justify-center gap-1.5 rounded-lg bg-white py-2 text-sm font-medium text-[#027EB5] shadow-sm disabled:opacity-60"
          >
            <ListIcon className="size-4" /> {event.listButton || "Ver opções"}
          </button>
        )}
        {event.buttons &&
          !isList &&
          event.buttons.map((button) => (
            <button
              key={button.id}
              type="button"
              disabled={isBusy}
              onClick={() => onTap(button)}
              className="mt-0.5 w-full rounded-lg bg-white py-2 text-sm font-medium text-[#027EB5] shadow-sm disabled:opacity-60"
            >
              {button.text}
            </button>
          ))}
      </div>
    </div>
  );
}

function ListSheet({ title, options, onPick, onClose }: { title: string; options: SimulatedButton[]; onPick: (option: SimulatedButton) => void; onClose: () => void }) {
  return (
    <div className="sticky bottom-0 left-0 right-0 z-10 -mx-3 -mb-3 rounded-t-2xl bg-white px-4 pb-4 pt-3 text-neutral-900 shadow-[0_-4px_16px_rgba(0,0,0,0.15)]">
      <div className="mb-2 flex items-center">
        <button type="button" onClick={onClose} aria-label="Fechar">
          <XIcon className="size-4 text-neutral-500" />
        </button>
        <p className="flex-1 text-center text-sm font-semibold">{title}</p>
      </div>
      <div className="max-h-64 divide-y overflow-y-auto">
        {options.map((option) => (
          <button key={option.id} type="button" onClick={() => onPick(option)} className="flex w-full flex-col items-start py-2.5 text-left hover:bg-neutral-50">
            <span className="text-sm">{option.text}</span>
            {option.description && <span className="text-xs text-neutral-500">{option.description}</span>}
          </button>
        ))}
      </div>
    </div>
  );
}

function VariablesPopover({ variables, tags }: { variables: Record<string, string>; tags: string[] }) {
  const entries = Object.entries(variables);
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" title="Variáveis e etiquetas do cliente no teste">
          <VariableIcon className="size-3.5" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 space-y-3 text-xs">
        <div>
          <p className="mb-1 font-semibold">Variáveis</p>
          {entries.length === 0 ? (
            <p className="text-muted-foreground">Nenhuma ainda.</p>
          ) : (
            entries.map(([name, value]) => (
              <p key={name} className="break-words">
                <span className="font-mono text-muted-foreground">{`{{vars.${name}}}`}</span> {value}
              </p>
            ))
          )}
        </div>
        <div>
          <p className="mb-1 font-semibold">Etiquetas</p>
          <p className={tags.length ? "" : "text-muted-foreground"}>{tags.length ? tags.join(", ") : "Nenhuma."}</p>
        </div>
      </PopoverContent>
    </Popover>
  );
}
