"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  CornerUpLeft,
  Copy,
  ExternalLink,
  Phone,
  Plus,
  Trash2,
  Variable,
} from "lucide-react";
import { OrbitaSpinner } from "@/components/orbita-spinner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { GUIDE_ANCHORS } from "@/features/astro-guides/lib/anchors";
import { GUIDE_RESULT_KINDS } from "@/features/astro-guides/lib/result-kinds";
import { emitTourResult } from "@/features/tour/store";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  DEFAULT_TEMPLATE_LANGUAGE,
  HEADER_MEDIA_ACCEPT,
  TEMPLATE_CATEGORIES,
  TEMPLATE_LANGUAGES,
  TEMPLATE_LIMITS,
  type TemplateCategory,
} from "../../lib/template-constants";
import {
  countVariables,
  extractVariableNumbers,
} from "../../lib/build-template-components";
import type { TemplateDraft } from "../../lib/parse-template-components";
import {
  cleanHeaderText,
  findTemplateIssues,
  groupButtons,
  renumberVariables,
  type TemplateField,
  type TemplateFix,
  type TemplateIssue,
} from "../../lib/template-rules";
import type { CreateTemplateInput } from "../../schema/template-schemas";
import {
  useCreateTemplate,
  useUpdateTemplate,
  useUploadTemplateSample,
} from "../../hooks/use-templates";
import { TemplateBodyEditor } from "./template-body-editor";
import { TemplateIssues } from "./template-issues";
import {
  WhatsAppPreview,
  type PreviewButton,
  type PreviewHeader,
} from "./whatsapp-preview";

type HeaderState =
  | { type: "NONE" }
  | { type: "TEXT"; text: string; example: string }
  | {
      type: "IMAGE" | "VIDEO" | "DOCUMENT";
      handle: string | null;
      fileName: string | null;
      previewUrl: string | null;
      uploading: boolean;
    }
  | { type: "LOCATION" };

type ButtonState =
  | { type: "QUICK_REPLY"; text: string }
  | { type: "URL"; text: string; urlType: "STATIC" | "DYNAMIC"; url: string; example: string }
  | { type: "PHONE_NUMBER"; text: string; phoneNumber: string }
  | { type: "COPY_CODE"; example: string };

const HEADER_OPTIONS = [
  { value: "NONE", label: "Nenhum" },
  { value: "TEXT", label: "Texto" },
  { value: "IMAGE", label: "Imagem" },
  { value: "VIDEO", label: "Vídeo" },
  { value: "DOCUMENT", label: "Documento" },
  { value: "LOCATION", label: "Localização" },
] as const;

/** Exemplo de cada variável pelo número dela: apagar {{1}} não troca o exemplo de {{2}}. */
type ExamplesByNumber = Record<number, string>;

function toExamplesByNumber(text: string, examples: string[]): ExamplesByNumber {
  return Object.fromEntries(
    extractVariableNumbers(text).map((number, index) => [number, examples[index] ?? ""]),
  );
}

function renderWithExamples(text: string, examples: ExamplesByNumber): string {
  return text.replace(/\{\{\s*(\d+)\s*\}\}/g, (token, number) => {
    const value = examples[Number(number)];
    return value?.trim() ? value : token;
  });
}

function toHeaderState(header: TemplateDraft["header"]): HeaderState {
  if ("sampleUrl" in header) {
    return { type: header.type, handle: null, fileName: null, previewUrl: header.sampleUrl, uploading: false };
  }
  return header;
}

function toButtonState(button: TemplateDraft["buttons"][number]): ButtonState {
  return button.type === "URL" ? { ...button, example: button.example ?? "" } : button;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result);
      resolve(result.slice(result.indexOf(",") + 1));
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export function TemplateBuilder({
  trackingId,
  trackingName,
  initialDraft,
  editing,
}: {
  trackingId: string;
  trackingName: string;
  initialDraft?: TemplateDraft | null;
  /** Presente ao editar um modelo que já está na Meta. */
  editing?: { templateId: string; isApproved: boolean };
}) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [category, setCategory] = useState<TemplateCategory>(initialDraft?.category ?? "MARKETING");
  const [name, setName] = useState(initialDraft?.name ?? "");
  const [language, setLanguage] = useState<string>(initialDraft?.language ?? DEFAULT_TEMPLATE_LANGUAGE);
  const [header, setHeader] = useState<HeaderState>(() =>
    initialDraft ? toHeaderState(initialDraft.header) : { type: "NONE" },
  );
  const [bodyText, setBodyText] = useState(initialDraft?.bodyText ?? "");
  const [bodyExamples, setBodyExamples] = useState<ExamplesByNumber>(() =>
    initialDraft ? toExamplesByNumber(initialDraft.bodyText, initialDraft.bodyExamples) : {},
  );
  const [footer, setFooter] = useState(initialDraft?.footer ?? "");
  const [buttons, setButtons] = useState<ButtonState[]>(() =>
    (initialDraft?.buttons ?? []).map(toButtonState),
  );
  const [submitted, setSubmitted] = useState(false);

  const createTemplate = useCreateTemplate(trackingId);
  const updateTemplate = useUpdateTemplate();
  const uploadSample = useUploadTemplateSample();
  const isSaving = createTemplate.isPending || updateTemplate.isPending;

  function changeHeaderType(type: string) {
    if (type === "TEXT") setHeader({ type: "TEXT", text: "", example: "" });
    else if (type === "IMAGE" || type === "VIDEO" || type === "DOCUMENT")
      setHeader({ type, handle: null, fileName: null, previewUrl: null, uploading: false });
    else if (type === "LOCATION") setHeader({ type: "LOCATION" });
    else setHeader({ type: "NONE" });
  }

  async function handleMediaFile(file: File) {
    if (header.type !== "IMAGE" && header.type !== "VIDEO" && header.type !== "DOCUMENT")
      return;
    const format = header.type;
    const previewUrl = URL.createObjectURL(file);
    setHeader({ type: format, handle: null, fileName: file.name, previewUrl, uploading: true });
    try {
      const base64 = await fileToBase64(file);
      const result = await uploadSample.mutateAsync({
        trackingId,
        format,
        base64,
        mimetype: file.type,
        filename: file.name,
      });
      setHeader({ type: format, handle: result.handle, fileName: file.name, previewUrl, uploading: false });
      toast.success("Amostra enviada");
    } catch (error) {
      setHeader({ type: format, handle: null, fileName: null, previewUrl: null, uploading: false });
      toast.error(
        error instanceof Error ? error.message : "Falha ao enviar a amostra",
      );
    }
  }

  function addButton(type: ButtonState["type"]) {
    setButtons((current) => {
      if (current.length >= TEMPLATE_LIMITS.maxButtons) return current;
      if (type === "QUICK_REPLY") return [...current, { type, text: "" }];
      if (type === "URL")
        return [...current, { type, text: "", urlType: "STATIC", url: "", example: "" }];
      if (type === "PHONE_NUMBER")
        return [...current, { type, text: "", phoneNumber: "" }];
      return [...current, { type: "COPY_CODE", example: "" }];
    });
  }

  function updateButton(index: number, patch: Partial<ButtonState>) {
    setButtons((current) =>
      current.map((button, buttonIndex) =>
        buttonIndex === index ? ({ ...button, ...patch } as ButtonState) : button,
      ),
    );
  }

  function removeButton(index: number) {
    setButtons((current) => current.filter((_, buttonIndex) => buttonIndex !== index));
  }

  function moveButton(index: number, offset: -1 | 1) {
    setButtons((current) => {
      const next = [...current];
      [next[index], next[index + offset]] = [next[index + offset], next[index]];
      return next;
    });
  }

  function applyFix(action: TemplateFix) {
    if (action === "clean-header" && header.type === "TEXT") {
      setHeader({ ...header, text: cleanHeaderText(header.text) });
    }
    if (action === "renumber-body") {
      const renumbered = renumberVariables(bodyText);
      setBodyText(renumbered.text);
      setBodyExamples(
        Object.fromEntries(
          renumbered.order.map((oldNumber, index) => [index + 1, bodyExamples[oldNumber] ?? ""]),
        ),
      );
    }
    if (action === "group-buttons") setButtons(groupButtons);
  }

  const urlButtonCount = buttons.filter((button) => button.type === "URL").length;
  const phoneButtonCount = buttons.filter(
    (button) => button.type === "PHONE_NUMBER",
  ).length;
  const copyButtonCount = buttons.filter(
    (button) => button.type === "COPY_CODE",
  ).length;

  const input = useMemo<CreateTemplateInput>(() => {
    const schemaHeader: CreateTemplateInput["header"] =
      header.type === "TEXT"
        ? { type: "TEXT", text: header.text, example: header.example || undefined }
        : header.type === "IMAGE" || header.type === "VIDEO" || header.type === "DOCUMENT"
          ? { type: header.type, handle: header.handle ?? "" }
          : header.type === "LOCATION"
            ? { type: "LOCATION" }
            : { type: "NONE" };

    return {
      name,
      language,
      category,
      header: schemaHeader,
      body: {
        text: bodyText,
        examples: extractVariableNumbers(bodyText).map((number) => bodyExamples[number] ?? ""),
      },
      footer: footer.trim() || undefined,
      buttons: buttons.map((button) => ({ ...button })) as CreateTemplateInput["buttons"],
    };
  }, [name, language, category, header, bodyText, bodyExamples, footer, buttons]);

  const issues = useMemo(() => findTemplateIssues(input), [input]);
  const blockingCount = issues.filter((issue) => issue.kind !== "warning").length;

  /** O que falta preencher só aparece depois da primeira tentativa de envio. */
  function issuesOf(...fields: TemplateField[]): TemplateIssue[] {
    return issues.filter(
      (issue) => fields.includes(issue.field) && (submitted || issue.kind !== "missing"),
    );
  }
  const hasError = (...fields: TemplateField[]) =>
    issuesOf(...fields).some((issue) => issue.kind !== "warning");

  const previewHeader = useMemo<PreviewHeader>(() => {
    if (header.type === "TEXT")
      return {
        kind: "text",
        text: renderWithExamples(header.text, { 1: header.example }),
      };
    if (header.type === "IMAGE" || header.type === "VIDEO" || header.type === "DOCUMENT")
      return { kind: "media", format: header.type, fileName: header.fileName, previewUrl: header.previewUrl };
    if (header.type === "LOCATION") return { kind: "location" };
    return { kind: "none" };
  }, [header]);

  const previewButtons = useMemo<PreviewButton[]>(
    () =>
      buttons.map((button) => ({
        type: button.type,
        label: button.type === "COPY_CODE" ? "Copiar código" : button.text,
      })),
    [buttons],
  );

  function handleSubmit() {
    setSubmitted(true);
    if (blockingCount > 0) {
      toast.error("Corrija os campos marcados antes de enviar.");
      return;
    }
    const callbacks = {
      onSuccess: () => {
        toast.success("Modelo enviado para análise da Meta");
        emitTourResult({ kind: GUIDE_RESULT_KINDS.whatsappTemplateSubmitted });
        router.push(`/flowastro/campanhas/templates?trackingId=${trackingId}`);
      },
      onError: (error: { message?: string }) => {
        toast.error(error.message || "Não foi possível enviar o modelo", { duration: 12_000 });
      },
    };
    if (editing) {
      updateTemplate.mutate(
        { trackingId, templateId: editing.templateId, templateName: name, changes: input },
        callbacks,
      );
    } else {
      createTemplate.mutate({ trackingId, ...input }, callbacks);
    }
  }

  const bodyVariables = extractVariableNumbers(bodyText);
  const headerHasVariable = header.type === "TEXT" && countVariables(header.text) === 1;

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
      <div className="flex flex-col gap-6">
        {/* Categoria + número */}
        <section className="flex flex-col gap-3 rounded-lg border p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Categoria</h2>
            <span className="text-sm text-muted-foreground">
              via {trackingName}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {TEMPLATE_CATEGORIES.map((option) => (
              <button
                key={option.value}
                type="button"
                disabled={editing?.isApproved}
                onClick={() => setCategory(option.value)}
                className={cn(
                  "disabled:cursor-not-allowed disabled:opacity-60 rounded-lg border p-3 text-left transition-colors",
                  category === option.value
                    ? "border-primary bg-primary/5 ring-1 ring-primary"
                    : "hover:bg-muted/50",
                )}
              >
                <span className="text-sm font-medium">{option.label}</span>
              </button>
            ))}
          </div>
          <p className="text-sm text-muted-foreground">
            {TEMPLATE_CATEGORIES.find((option) => option.value === category)
              ?.description}
            {editing?.isApproved && " A Meta não deixa trocar a categoria de um modelo aprovado."}
          </p>
        </section>

        {/* Nome + idioma */}
        <section className="flex flex-col gap-4 rounded-lg border p-4">
          <h2 className="text-sm font-semibold">Nome e idioma do modelo</h2>
          <div className="grid gap-4 sm:grid-cols-[1fr_200px]">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="template-name">Nome</Label>
              <Input
                id="template-name"
                value={name}
                onChange={(event) =>
                  setName(
                    event.target.value.toLowerCase().replace(/[^a-z0-9_]+/g, "_"),
                  )
                }
                placeholder="promo_julho"
                maxLength={TEMPLATE_LIMITS.name}
                disabled={Boolean(editing)}
                aria-invalid={hasError("name")}
                data-guide={GUIDE_ANCHORS.whatsappTemplateName.id}
              />
              <span className="text-xs text-muted-foreground">
                {editing
                  ? "Nome e idioma não mudam depois de criado."
                  : "Só minúsculas, números e underscore."}
              </span>
              <TemplateIssues issues={issuesOf("name")} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label>Idioma</Label>
              <Select value={language} onValueChange={setLanguage} disabled={Boolean(editing)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TEMPLATE_LANGUAGES.map((option) => (
                    <SelectItem key={option.code} value={option.code}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </section>

        {/* Conteúdo */}
        <section className="flex flex-col gap-5 rounded-lg border p-4">
          <h2 className="text-sm font-semibold">Conteúdo</h2>

          {/* Header */}
          <div className="flex flex-col gap-2">
            <Label>Cabeçalho · opcional</Label>
            <Select value={header.type} onValueChange={changeHeaderType}>
              <SelectTrigger className="w-full sm:w-56">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {HEADER_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {header.type === "TEXT" && (
              <div className="flex flex-col gap-2">
                <Input
                  value={header.text}
                  onChange={(event) =>
                    setHeader({ ...header, text: event.target.value })
                  }
                  placeholder="Título do cabeçalho"
                  maxLength={TEMPLATE_LIMITS.headerText}
                  aria-label="Texto do cabeçalho"
                  aria-invalid={hasError("header")}
                />
                <TemplateIssues issues={issuesOf("header")} onFix={applyFix} />
                <div className="flex items-center justify-between">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-xs"
                    disabled={headerHasVariable}
                    onClick={() =>
                      setHeader({ ...header, text: `${header.text}{{1}}` })
                    }
                  >
                    <Variable className="size-3.5" /> Adicionar variável
                  </Button>
                  <span className="text-xs text-muted-foreground">
                    {header.text.length}/{TEMPLATE_LIMITS.headerText}
                  </span>
                </div>
                <span className="text-xs text-muted-foreground">
                  Só texto simples: sem emoji, negrito ou quebra de linha.
                </span>
                {headerHasVariable && (
                  <div className="flex flex-col gap-1.5">
                    <Label className="text-xs">Exemplo de {"{{1}}"}</Label>
                    <Input
                      value={header.example}
                      onChange={(event) =>
                        setHeader({ ...header, example: event.target.value })
                      }
                      placeholder="Ex: João"
                      aria-invalid={hasError("headerExample")}
                    />
                    <TemplateIssues issues={issuesOf("headerExample")} />
                  </div>
                )}
              </div>
            )}

            {(header.type === "IMAGE" ||
              header.type === "VIDEO" ||
              header.type === "DOCUMENT") && (
              <div className="flex flex-col gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  className="hidden"
                  accept={HEADER_MEDIA_ACCEPT[header.type]}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) handleMediaFile(file);
                    event.target.value = "";
                  }}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-fit"
                  disabled={header.uploading}
                  onClick={() => fileInputRef.current?.click()}
                >
                  {header.uploading ? (
                    <OrbitaSpinner className="size-4 " />
                  ) : (
                    <Plus className="size-4" />
                  )}
                  {header.fileName ? "Trocar amostra" : "Enviar amostra"}
                </Button>
                {header.fileName && (
                  <span className="text-xs text-muted-foreground">
                    {header.fileName}
                    {header.handle ? " · pronto" : ""}
                  </span>
                )}
                <span className="text-xs text-muted-foreground">
                  {header.previewUrl && !header.handle && !header.uploading
                    ? "A Meta pede a amostra de novo a cada envio. Escolha o arquivo outra vez."
                    : "A amostra é usada só na análise da Meta."}
                </span>
                <TemplateIssues issues={issuesOf("header")} />
              </div>
            )}
          </div>

          {/* Body */}
          <div className="flex flex-col gap-2">
            <Label htmlFor="template-body">Corpo</Label>
            <div data-guide={GUIDE_ANCHORS.whatsappTemplateBody.id}>
              <TemplateBodyEditor
                id="template-body"
                value={bodyText}
                onChange={setBodyText}
                isInvalid={hasError("body")}
              />
            </div>
            <TemplateIssues issues={issuesOf("body")} onFix={applyFix} />

            {bodyVariables.length > 0 && (
              <div className="flex flex-col gap-2 rounded-2xl bg-muted/50 p-4">
                <div>
                  <p className="text-sm font-medium">Exemplo de cada variável</p>
                  <p className="text-xs text-muted-foreground">
                    A Meta usa só para analisar. O cliente não recebe.
                  </p>
                </div>
                {bodyVariables.map((number) => (
                  <div key={number} className="flex items-center gap-3">
                    <span className="shrink-0 rounded bg-info/20 px-1.5 text-sm text-info">
                      {`{{${number}}}`}
                    </span>
                    <Input
                      value={bodyExamples[number] ?? ""}
                      onChange={(event) =>
                        setBodyExamples((current) => ({ ...current, [number]: event.target.value }))
                      }
                      placeholder="Ex.: Ana"
                      aria-label={`Exemplo da variável ${number}`}
                      aria-invalid={hasError("bodyExamples") && !bodyExamples[number]?.trim()}
                    />
                  </div>
                ))}
                <TemplateIssues issues={issuesOf("bodyExamples")} />
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="template-footer">Rodapé · opcional</Label>
            <Input
              id="template-footer"
              value={footer}
              onChange={(event) => setFooter(event.target.value)}
              placeholder="Uma linha curta no fim da mensagem"
              maxLength={TEMPLATE_LIMITS.footerText}
              aria-invalid={hasError("footer")}
            />
            <span className="self-end text-xs text-muted-foreground">
              {footer.length}/{TEMPLATE_LIMITS.footerText}
            </span>
            <TemplateIssues issues={issuesOf("footer")} />
          </div>
        </section>

        {/* Botões */}
        <section className="flex flex-col gap-3 rounded-lg border p-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold">Botões · opcional</h2>
              <p className="text-xs text-muted-foreground">
                Até {TEMPLATE_LIMITS.maxButtons} botões pra respostas rápidas ou
                chamadas para ação.
              </p>
            </div>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={buttons.length >= TEMPLATE_LIMITS.maxButtons}
                >
                  <Plus className="size-4" /> Adicionar botão
                  <ChevronDown className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => addButton("QUICK_REPLY")}>
                  <CornerUpLeft className="size-4" /> Resposta rápida
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={urlButtonCount >= TEMPLATE_LIMITS.maxUrlButtons}
                  onSelect={() => addButton("URL")}
                >
                  <ExternalLink className="size-4" /> Acessar site
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={phoneButtonCount >= TEMPLATE_LIMITS.maxPhoneButtons}
                  onSelect={() => addButton("PHONE_NUMBER")}
                >
                  <Phone className="size-4" /> Ligar
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={copyButtonCount >= TEMPLATE_LIMITS.maxCopyCodeButtons}
                  onSelect={() => addButton("COPY_CODE")}
                >
                  <Copy className="size-4" /> Copiar código da oferta
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          {buttons.length > 0 && (
            <div className="flex flex-col gap-3">
              {buttons.map((button, index) => (
                <ButtonEditor
                  key={index}
                  button={button}
                  onChange={(patch) => updateButton(index, patch)}
                  onRemove={() => removeButton(index)}
                  onMoveUp={index > 0 ? () => moveButton(index, -1) : undefined}
                  onMoveDown={index < buttons.length - 1 ? () => moveButton(index, 1) : undefined}
                  issues={issuesOf(`button-${index}`)}
                />
              ))}
            </div>
          )}

          <TemplateIssues issues={issuesOf("buttons")} onFix={applyFix} />

          {buttons.length > 3 && (
            <p className="rounded-md bg-muted/50 p-2.5 text-xs text-muted-foreground">
              Você adicionou mais de 3 botões. Todos entram numa lista de botões;
              os 2 primeiros também aparecem direto na mensagem.
            </p>
          )}
        </section>

        <div className="flex flex-wrap items-center justify-end gap-2">
          {submitted && blockingCount > 0 && (
            <span className="mr-2 text-sm text-destructive">
              Falta corrigir {blockingCount} {blockingCount === 1 ? "ponto" : "pontos"}
            </span>
          )}
          <Button
            type="button"
            variant="outline"
            onClick={() => router.push(`/flowastro/campanhas/templates?trackingId=${trackingId}`)}
          >
            Cancelar
          </Button>
          <Button
            type="button"
            onClick={handleSubmit}
            disabled={isSaving}
            data-guide={GUIDE_ANCHORS.whatsappTemplateSubmit.id}
          >
            {isSaving && (
              <OrbitaSpinner className="size-4 " />
            )}
            Enviar para análise
          </Button>
        </div>
      </div>

      {/* Preview */}
      <div className="lg:sticky lg:top-4 lg:self-start">
        <div className="flex flex-col gap-3 rounded-lg border p-4">
          <h2 className="text-sm font-semibold">Prévia do modelo</h2>
          <WhatsAppPreview
            header={previewHeader}
            body={renderWithExamples(bodyText, bodyExamples)}
            footer={footer.trim() || undefined}
            buttons={previewButtons}
          />
        </div>
      </div>
    </div>
  );
}

function ButtonEditor({
  button,
  onChange,
  onRemove,
  onMoveUp,
  onMoveDown,
  issues,
}: {
  button: ButtonState;
  onChange: (patch: Partial<ButtonState>) => void;
  onRemove: () => void;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  issues: TemplateIssue[];
}) {
  return (
    <div className="flex flex-col gap-2 rounded-md border p-3">
      <div className="flex items-center justify-between">
        <Badge variant="secondary">{BUTTON_LABEL[button.type]}</Badge>
        <div className="flex">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-7"
            aria-label="Subir botão"
            disabled={!onMoveUp}
            onClick={onMoveUp}
          >
            <ArrowUp className="size-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-7"
            aria-label="Descer botão"
            disabled={!onMoveDown}
            onClick={onMoveDown}
          >
            <ArrowDown className="size-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-7"
            aria-label="Remover botão"
            onClick={onRemove}
          >
            <Trash2 className="size-4" />
          </Button>
        </div>
      </div>

      {button.type === "QUICK_REPLY" && (
        <Input
          value={button.text}
          onChange={(event) => onChange({ text: event.target.value })}
          placeholder="Texto do botão"
          maxLength={TEMPLATE_LIMITS.quickReplyText}
        />
      )}

      {button.type === "PHONE_NUMBER" && (
        <div className="grid gap-2 sm:grid-cols-2">
          <Input
            value={button.text}
            onChange={(event) => onChange({ text: event.target.value })}
            placeholder="Texto do botão"
            maxLength={TEMPLATE_LIMITS.phoneButtonText}
          />
          <Input
            value={button.phoneNumber}
            onChange={(event) => onChange({ phoneNumber: event.target.value })}
            placeholder="+55 11 99999-9999"
          />
        </div>
      )}

      {button.type === "COPY_CODE" && (
        <Input
          value={button.example}
          onChange={(event) => onChange({ example: event.target.value })}
          placeholder="Código de exemplo (ex: PROMO10)"
          maxLength={TEMPLATE_LIMITS.copyCodeText}
        />
      )}

      {button.type === "URL" && (
        <div className="flex flex-col gap-2">
          <div className="grid gap-2 sm:grid-cols-2">
            <Input
              value={button.text}
              onChange={(event) => onChange({ text: event.target.value })}
              placeholder="Texto do botão"
              maxLength={TEMPLATE_LIMITS.urlButtonText}
            />
            <Select
              value={button.urlType}
              onValueChange={(value) =>
                onChange({ urlType: value as "STATIC" | "DYNAMIC" })
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="STATIC">URL estática</SelectItem>
                <SelectItem value="DYNAMIC">URL dinâmica</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Input
            value={button.url}
            onChange={(event) => onChange({ url: event.target.value })}
            placeholder={
              button.urlType === "DYNAMIC"
                ? "https://site.com/promo/{{1}}"
                : "https://site.com/promo"
            }
            maxLength={TEMPLATE_LIMITS.url}
          />
          {button.urlType === "DYNAMIC" && (
            <Input
              value={button.example}
              onChange={(event) => onChange({ example: event.target.value })}
              placeholder="Exemplo do valor de {{1}} (ex: abc123)"
            />
          )}
        </div>
      )}
      <TemplateIssues issues={issues} />
    </div>
  );
}

const BUTTON_LABEL: Record<ButtonState["type"], string> = {
  QUICK_REPLY: "Resposta rápida",
  URL: "Acessar site",
  PHONE_NUMBER: "Ligar",
  COPY_CODE: "Copiar código",
};
