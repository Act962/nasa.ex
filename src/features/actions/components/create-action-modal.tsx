import { ACTION_RECURRENCES } from "../lib/action-recurrence";
import { RecurrenceField } from "./recurrence-field";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useCreateTask } from "../hooks/use-tasks";
import { useSuspenseColumnsByWorkspace } from "@/features/workspace/hooks/use-workspace";
import { z } from "zod";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DatePicker } from "./data-picker";
import dayjs from "dayjs";
import { useQuery } from "@tanstack/react-query";
import { orpc } from "@/lib/orpc";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { CheckIcon, UserPlusIcon, XIcon } from "lucide-react";
import { useWorkspaceMembers } from "@/features/workspace/hooks/use-workspace";
import { authClient } from "@/lib/auth-client";
import { QuoteClientPicker, type QuoteClient } from "@/features/forge/components/quotes/quote-client-picker";
import { ShareTargetsField } from "./share-targets-field";
import { GUIDE_ANCHORS } from "@/features/astro-guides/lib/anchors";
import { emitTourResult } from "@/features/tour/store";
import { GUIDE_RESULT_KINDS } from "@/features/astro-guides/lib/result-kinds";
import { ActionAudioNotes } from "./audio-notes/action-audio-notes";
import { DescriptionVoiceInput } from "./audio-notes/description-voice-input";
import {
  MAX_ACTION_ATTACHMENTS_ON_CREATE,
  actionAttachmentInputSchema,
} from "../lib/audio-attachments";
import { dropRecording, releaseRecording } from "../lib/meeting-recording-store";
import { plainTextToDescriptionDoc } from "../lib/description-doc";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workspaceId: string;
  defaultColumnId?: string;
  presetPublic?: boolean;
  presetTitle?: string;
  // Pré-seleciona a data de início (vinda do clique numa data específica
  // no /calendario). A data de entrega é setada pra +1 dia.
  presetStartDate?: Date;
  // Chamado após `prisma.action.create` resolver com sucesso. Recebe o id
  // do action recém-criado pra fluxos como abrir ViewActionModal e
  // destacar a seção de Visualização Pública.
  onCreated?: (actionId: string) => void;
  /** Override do startDate default (hoje 00h). Útil ao criar a partir do calendário. */
  defaultStartDate?: Date;
  /** Override do dueDate default (amanhã 00h). Útil ao criar a partir do calendário. */
  defaultDueDate?: Date;
}

type WorkspaceMemberOption = {
  user: {
    id: string;
    name: string | null;
    image: string | null;
    email: string;
  };
};

const formSchema = z.object({
  title: z.string().min(1, "Título é obrigatório"),
  description: z.string().optional(),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]),
  dueDate: z.date().optional(),
  startDate: z.date().optional(),
  recurrence: z.enum(ACTION_RECURRENCES).nullable().optional(),
  recurrenceEndsAt: z.date().nullable().optional(),
  workspaceId: z.string().min(1, "Workspace é obrigatório"),
  columnId: z.string().min(1, "Coluna é obrigatória"),
  orgProjectId: z.string().optional(),
  isPublic: z.boolean().optional(),
  participantIds: z.array(z.string()).optional(),
  targetOrgIds: z.array(z.string()).optional(),
  attachments: z
    .array(actionAttachmentInputSchema)
    .max(MAX_ACTION_ATTACHMENTS_ON_CREATE, "Limite de 10 áudios")
    .optional(),
});

type FormValues = z.infer<typeof formSchema>;

export const CreateActionModal = ({
  open,
  onOpenChange,
  workspaceId,
  defaultColumnId,
  presetPublic,
  presetTitle,
  presetStartDate,
  onCreated,
  defaultStartDate,
  defaultDueDate,
}: Props) => {
  const initialStart = presetStartDate
    ? dayjs(presetStartDate).startOf("day").toDate()
    : dayjs().startOf("day").toDate();
  const initialDue = presetStartDate
    ? dayjs(presetStartDate).add(1, "day").startOf("day").toDate()
    : dayjs().add(1, "day").startOf("day").toDate();

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      workspaceId,
      priority: "MEDIUM",
      title: presetTitle ?? "",
      description: "",
      startDate: defaultStartDate ?? initialStart,
      dueDate:
        defaultDueDate ??
        (defaultStartDate
          ? dayjs(defaultStartDate).endOf("day").toDate()
          : initialDue),
      columnId: defaultColumnId ?? "",
      isPublic: presetPublic ?? false,
      participantIds: [],
      targetOrgIds: [],
      attachments: [],
    },
  });

  // Sincroniza presetTitle quando muda (ex: navegação com novo ?title=).
  useEffect(() => {
    if (presetTitle && !form.formState.isDirty) {
      form.setValue("title", presetTitle);
    }
  }, [presetTitle, form]);

  // Sincroniza presetStartDate quando muda.
  useEffect(() => {
    if (presetStartDate && !form.formState.isDirty) {
      form.setValue(
        "startDate",
        dayjs(presetStartDate).startOf("day").toDate(),
      );
      form.setValue(
        "dueDate",
        dayjs(presetStartDate).add(1, "day").startOf("day").toDate(),
      );
    }
  }, [presetStartDate, form]);
  // Re-sincroniza datas se o prop mudar (cada click numa data abre o modal
  // com defaults novos).
  useEffect(() => {
    if (open && defaultStartDate) {
      form.setValue("startDate", defaultStartDate);
      form.setValue(
        "dueDate",
        defaultDueDate ?? dayjs(defaultStartDate).endOf("day").toDate(),
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, defaultStartDate?.getTime(), defaultDueDate?.getTime()]);

  const createAction = useCreateTask();
  const [isAudioBusy, setIsAudioBusy] = useState(false);
  const isPublicAction = form.watch("isPublic") ?? false;

  // Gravações já enviadas, mas de uma ação que ainda não existe: a cópia do aparelho
  // só sai quando a ação é criada (url do anexo → id da gravação).
  const draftRecordingsRef = useRef(new Map<string, string>());
  const isMountedRef = useRef(true);
  useEffect(() => {
    const draftRecordings = draftRecordingsRef.current;
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      draftRecordings.forEach((recordingId) => void releaseRecording(recordingId));
      draftRecordings.clear();
    };
  }, []);
  const dropDraftRecording = (url: string) => {
    const recordingId = draftRecordingsRef.current.get(url);
    if (!recordingId) return;
    draftRecordingsRef.current.delete(url);
    void dropRecording(recordingId);
  };
  const { data } = useSuspenseColumnsByWorkspace(workspaceId);
  const { data: projectsData } = useQuery(
    orpc.orgProjects.list.queryOptions({ input: {} }),
  );
  const projects = projectsData?.projects ?? [];

  const columns = data.columns;

  // Quadro de acompanhamento (spec 0193, RF-24): o card pode nascer ligado a um cliente, com o checklist da jornada.
  const canChooseClient = data.isClientJourney && !presetPublic;
  const [client, setClient] = useState<QuoteClient | null>(null);
  const chooseClient = (nextClient: QuoteClient | null) => {
    const currentTitle = form.getValues("title").trim();
    // O nome do cliente vira o título, sem apagar o que a pessoa já escreveu.
    if (nextClient && (!currentTitle || currentTitle === client?.name)) {
      form.setValue("title", nextClient.name, { shouldDirty: true, shouldValidate: true });
    }
    setClient(nextClient);
  };

  const { data: session } = authClient.useSession();
  const currentUserId = session?.user?.id;
  const { members } = useWorkspaceMembers(workspaceId);
  const selectableMembers = (members as WorkspaceMemberOption[]).filter(
    (m) => m.user.id !== currentUserId,
  );

  useEffect(() => {
    if (columns.length > 0 && !form.getValues("columnId")) {
      form.setValue("columnId", defaultColumnId ?? columns[0].id);
    }
  }, [columns, defaultColumnId, form]);

  const onSubmit = (values: FormValues) => {
    if (isAudioBusy) return;
    createAction.mutate(
      {
        ...values,
        leadId: canChooseClient ? client?.id : undefined,
        description: plainTextToDescriptionDoc(values.description ?? ""),
      },
      {
        onSuccess: (result) => {
          values.attachments?.forEach((audio) => dropDraftRecording(audio.url));
          form.reset();
          setClient(null);
          if (result.action.leadId) toast.success("Cliente colocado no acompanhamento, com o checklist");
          emitTourResult({ kind: GUIDE_RESULT_KINDS.actionCreated });
          // Quando há `onCreated`, deixamos o caller decidir o que fazer:
          // ele tipicamente fecha a modal E atualiza a URL atomicamente
          // (ex: setar actionId+highlight numa única navegação). Evita
          // race condition entre `onOpenChange(false)` e `onCreated`.
          if (onCreated && result?.action?.id) {
            onCreated(result.action.id);
          } else {
            onOpenChange(false);
          }
        },
        onError: (error) => toast.error(error.message),
      },
    );
  };

  const isPending = createAction.isPending;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-125 flex max-h-[90vh] flex-col overflow-hidden">
        <DialogHeader className="shrink-0">
          <DialogTitle>
            {presetPublic ? "Criar evento público 🚀" : "Criar uma nova ação"}
          </DialogTitle>
          <DialogDescription>
            {presetPublic
              ? "Este evento será exibido no Calendário Público da ÓRBITA. Depois de criar, você pode adicionar cidade, categoria e link de inscrição no painel lateral."
              : "Preencha os campos abaixo para criar uma nova ação no seu workspace."}
          </DialogDescription>
        </DialogHeader>

        <form
          onSubmit={form.handleSubmit(onSubmit)}
          className="flex min-h-0 flex-1 flex-col"
        >
          <FieldGroup className="min-h-0 flex-1 overflow-y-auto px-1 py-1 scroll-cols-tracking">
            {canChooseClient && (
              <Field>
                <FieldLabel>Para qual cliente? (opcional)</FieldLabel>
                {/* Enter na busca do cliente não pode enviar o formulário da ação. */}
                <div onKeyDown={(event) => event.key === "Enter" && event.target instanceof HTMLInputElement && event.preventDefault()}>
                  <QuoteClientPicker value={client} onChange={chooseClient} emptyHint="O card já nasce com o checklist do acompanhamento." />
                </div>
              </Field>
            )}

            <Field>
              <FieldLabel>Título</FieldLabel>
              <Input
                placeholder="Ex: Finalizar relatório"
                data-guide={GUIDE_ANCHORS.actionCreateTitle.id}
                {...form.register("title")}
                disabled={isPending}
              />
              <FieldError errors={[form.formState.errors.title]} />
            </Field>

            <Field>
              <FieldLabel>Descrição (opcional)</FieldLabel>
              <Textarea
                placeholder="Adicione mais detalhes sobre esta ação"
                {...form.register("description")}
                disabled={isPending}
                className="max-h-32 resize-none overflow-y-auto"
              />
              <Controller
                control={form.control}
                name="attachments"
                render={({ field }) => {
                  const audios = field.value ?? [];
                  return (
                    <div className="space-y-2">
                      {/* Evento público nasce publicado: a reunião não pode ir para lá. */}
                      {!isPublicAction && <DescriptionVoiceInput
                        scopeKey={`new-action:${workspaceId}`}
                        onAudioAttached={async (audio, recordingId) => {
                          if (recordingId && !isMountedRef.current) {
                            await releaseRecording(recordingId);
                            return "draft";
                          }
                          if (recordingId) draftRecordingsRef.current.set(audio.url, recordingId);
                          field.onChange([...(form.getValues("attachments") ?? []), audio]);
                          return "draft";
                        }}
                        onTranscribed={(text) => {
                          const currentDescription = form.getValues("description")?.trim();
                          form.setValue(
                            "description",
                            currentDescription ? `${currentDescription}\n${text}` : text,
                            { shouldDirty: true },
                          );
                        }}
                        onBusyChange={setIsAudioBusy}
                        disabled={isPending || audios.length >= MAX_ACTION_ATTACHMENTS_ON_CREATE}
                      />}
                      <ActionAudioNotes
                        audios={audios}
                        onRemove={(url) => {
                          dropDraftRecording(url);
                          field.onChange(audios.filter((audio) => audio.url !== url));
                        }}
                        disabled={isPending}
                      />
                    </div>
                  );
                }}
              />
              <FieldError errors={[form.formState.errors.description]} />
              <FieldError errors={[form.formState.errors.attachments]} />
            </Field>

            <Field>
              <FieldLabel>Compartilhar com empresas (opcional)</FieldLabel>
              <Controller
                control={form.control}
                name="targetOrgIds"
                render={({ field }) => (
                  <ShareTargetsField
                    value={field.value ?? []}
                    onChange={field.onChange}
                    disabled={isPending}
                  />
                )}
              />
            </Field>

            <div className="grid grid-cols-2 gap-4">
              <Field>
                <FieldLabel>Prioridade</FieldLabel>
                <Controller
                  control={form.control}
                  name="priority"
                  render={({ field }) => (
                    <Select
                      onValueChange={field.onChange}
                      defaultValue={field.value}
                      disabled={isPending}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Selecione a prioridade" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="LOW">
                          <div className="size-2 rounded-full bg-success mr-2" />
                          Baixa
                        </SelectItem>
                        <SelectItem value="MEDIUM">
                          <div className="size-2 rounded-full bg-warning mr-2" />
                          Média
                        </SelectItem>
                        <SelectItem value="HIGH">
                          <div className="size-2 rounded-full bg-warning mr-2" />
                          Alta
                        </SelectItem>
                        <SelectItem value="URGENT">
                          <div className="size-2 rounded-full bg-destructive mr-2" />
                          Urgente
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                />
                <FieldError errors={[form.formState.errors.priority]} />
              </Field>

              <Field>
                <FieldLabel>Status (Coluna)</FieldLabel>
                <Controller
                  control={form.control}
                  name="columnId"
                  render={({ field }) => (
                    <Select
                      onValueChange={field.onChange}
                      value={field.value}
                      disabled={isPending}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Selecione a coluna" />
                      </SelectTrigger>
                      <SelectContent>
                        {columns.map((column) => (
                          <SelectItem key={column.id} value={column.id}>
                            {column.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
                <FieldError errors={[form.formState.errors.columnId]} />
              </Field>
            </div>

            <Field>
              <FieldLabel>Projetos/Clientes (opcional)</FieldLabel>
              <Controller
                control={form.control}
                name="orgProjectId"
                render={({ field }) => (
                  <Select
                    onValueChange={(v) =>
                      field.onChange(v === "none" ? undefined : v)
                    }
                    value={field.value ?? "none"}
                    disabled={isPending}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Selecione um projeto/cliente" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Sem projeto</SelectItem>
                      {projects.map((project) => (
                        <SelectItem key={project.id} value={project.id}>
                          {project.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </Field>

            <Field>
              <FieldLabel>Participantes (opcional)</FieldLabel>
              <Controller
                control={form.control}
                name="participantIds"
                render={({ field }) => {
                  const selected = field.value ?? [];
                  const toggle = (userId: string) => {
                    const next = selected.includes(userId)
                      ? selected.filter((id) => id !== userId)
                      : [...selected, userId];
                    field.onChange(next);
                  };
                  const selectedMembers = selectableMembers.filter((m) =>
                    selected.includes(m.user.id),
                  );
                  return (
                    <div className="space-y-2">
                      {selectedMembers.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {selectedMembers.map((m) => (
                            <div
                              key={m.user.id}
                              className="flex items-center gap-1.5 rounded-full border bg-muted/50 pl-1 pr-2 py-0.5"
                            >
                              <Avatar className="size-5">
                                <AvatarImage src={m.user.image ?? undefined} />
                                <AvatarFallback className="text-[10px]">
                                  {m.user.name?.charAt(0).toUpperCase()}
                                </AvatarFallback>
                              </Avatar>
                              <span className="text-xs">{m.user.name}</span>
                              <button
                                type="button"
                                onClick={() => toggle(m.user.id)}
                                disabled={isPending}
                                className="text-muted-foreground hover:text-foreground"
                              >
                                <XIcon className="size-3" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                      <Popover>
                        <PopoverTrigger asChild>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="w-full justify-start gap-2 font-normal"
                            disabled={isPending}
                          >
                            <UserPlusIcon className="size-3.5" />
                            <span className="text-muted-foreground">
                              {selected.length === 0
                                ? "Adicionar participantes"
                                : `${selected.length} participante${selected.length > 1 ? "s" : ""} selecionado${selected.length > 1 ? "s" : ""}`}
                            </span>
                          </Button>
                        </PopoverTrigger>
                        <PopoverContent
                          className="w-[--radix-popover-trigger-width] p-0"
                          align="start"
                        >
                          <Command>
                            <CommandInput placeholder="Buscar membro..." />
                            <CommandList>
                              <CommandEmpty>
                                Nenhum membro encontrado.
                              </CommandEmpty>
                              <CommandGroup>
                                {selectableMembers.map((m) => {
                                  const checked = selected.includes(m.user.id);
                                  return (
                                    <CommandItem
                                      key={m.user.id}
                                      value={m.user.name ?? m.user.id}
                                      onSelect={() => toggle(m.user.id)}
                                    >
                                      <Avatar className="size-5 mr-2">
                                        <AvatarImage
                                          src={m.user.image ?? undefined}
                                        />
                                        <AvatarFallback className="text-[10px]">
                                          {m.user.name?.charAt(0).toUpperCase()}
                                        </AvatarFallback>
                                      </Avatar>
                                      <span className="flex-1 truncate">
                                        {m.user.name}
                                      </span>
                                      {checked && (
                                        <CheckIcon className="size-3.5 text-primary shrink-0" />
                                      )}
                                    </CommandItem>
                                  );
                                })}
                              </CommandGroup>
                            </CommandList>
                          </Command>
                        </PopoverContent>
                      </Popover>
                    </div>
                  );
                }}
              />
            </Field>

            <div className="grid grid-cols-2 gap-4">
              <Field>
                <FieldLabel>Data de início</FieldLabel>
                <Controller
                  control={form.control}
                  name="startDate"
                  render={({ field }) => (
                    <DatePicker
                      value={field.value}
                      onChange={field.onChange}
                      placeholder="Início"
                    />
                  )}
                />
                <FieldError errors={[form.formState.errors.startDate]} />
              </Field>

              <Field>
                <FieldLabel>Data de entrega</FieldLabel>
                <Controller
                  control={form.control}
                  name="dueDate"
                  render={({ field }) => (
                    <DatePicker
                      value={field.value}
                      onChange={field.onChange}
                      placeholder="Entrega"
                    />
                  )}
                />
                <FieldError errors={[form.formState.errors.dueDate]} />
              </Field>
            </div>

            <Field>
              <FieldLabel>Repetir</FieldLabel>
              <RecurrenceField
                recurrence={form.watch("recurrence")}
                endsAt={form.watch("recurrenceEndsAt")}
                hasDueDate={Boolean(form.watch("dueDate"))}
                onChange={({ recurrence, recurrenceEndsAt }) => {
                  form.setValue("recurrence", recurrence);
                  form.setValue("recurrenceEndsAt", recurrenceEndsAt);
                }}
              />
            </Field>
          </FieldGroup>

          <DialogFooter className="mt-4 shrink-0 pt-4">
            <Button
              type="button"
              variant="ghost"
              onClick={() => onOpenChange(false)}
              disabled={isPending}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={isPending || isAudioBusy}
              data-guide={GUIDE_ANCHORS.actionCreateSubmit.id}
            >
              {isPending && <Spinner className="size-4 mr-2" />}
              Criar ação
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
