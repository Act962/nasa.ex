"use client";

import { useState } from "react";
import Link from "next/link";
import { Copy, LayoutTemplate, MoreHorizontal, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { GUIDE_ANCHORS } from "@/features/astro-guides/lib/anchors";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useSendingNumbers } from "../../hooks/use-sending-numbers";
import { useDeleteTemplate, useTemplates } from "../../hooks/use-templates";
import { languageLabel } from "../../lib/template-constants";
import { describeRejection } from "../../lib/template-rejection";
import { PageHeader } from "../page-header";
import { TemplateStatusBadge } from "./template-status-badge";

type Template = NonNullable<ReturnType<typeof useTemplates>["data"]>["templates"][number];

const ALL = "ALL";

const QUALITY_LABEL: Record<string, string> = {
  GREEN: "Qualidade alta",
  YELLOW: "Qualidade média",
  RED: "Qualidade baixa",
};

function templateFormHref(trackingId: string, template: Template, mode: "edit" | "duplicate"): string {
  const query = new URLSearchParams({
    trackingId,
    mode,
    templateId: template.id,
    templateName: template.name,
  });
  return `/flowastro/campanhas/templates/new?${query}`;
}

export function TemplatesList({ initialTrackingId }: { initialTrackingId?: string }) {
  const { data: numbers, isLoading: loadingNumbers } = useSendingNumbers();
  const [selected, setSelected] = useState<string | undefined>(initialTrackingId);

  const trackingId = selected ?? numbers?.[0]?.trackingId;
  const { data, isLoading, error } = useTemplates(trackingId);

  const [search, setSearch] = useState("");
  const [category, setCategory] = useState(ALL);
  const [status, setStatus] = useState(ALL);
  const [templateToDelete, setTemplateToDelete] = useState<Template | null>(null);
  const deleteTemplate = useDeleteTemplate();

  const searchTerm = search.trim().toLowerCase();
  const visibleTemplates = (data?.templates ?? []).filter(
    (template) =>
      (category === ALL || template.category === category) &&
      (status === ALL || template.status === status) &&
      (!searchTerm || `${template.name} ${template.bodyText}`.toLowerCase().includes(searchTerm)),
  );

  function confirmDelete() {
    if (!templateToDelete || !trackingId) return;
    deleteTemplate.mutate(
      { trackingId, templateId: templateToDelete.id, templateName: templateToDelete.name },
      {
        onSuccess: () => {
          toast.success("Modelo excluído");
          setTemplateToDelete(null);
        },
        onError: (deleteError) =>
          toast.error(deleteError.message || "Não foi possível excluir o modelo"),
      },
    );
  }

  const hasNumbers = !!numbers && numbers.length > 0;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={LayoutTemplate}
        title="Modelos"
        description="Templates de marketing e utilidade aprovados pela Meta."
        action={
          trackingId ? (
            <Button asChild data-guide={GUIDE_ANCHORS.whatsappTemplateNewButton.id}>
              <Link href={`/flowastro/campanhas/templates/new?trackingId=${trackingId}`}>
                <Plus className="size-4" /> Novo modelo
              </Link>
            </Button>
          ) : undefined
        }
      />

      {hasNumbers && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-muted-foreground">Número:</span>
          <Select value={trackingId} onValueChange={setSelected}>
            <SelectTrigger className="w-52">
              <SelectValue placeholder="Selecione um número" />
            </SelectTrigger>
            <SelectContent>
              {numbers?.map((number) => (
                <SelectItem key={number.trackingId} value={number.trackingId}>
                  {number.trackingName}
                  {number.phoneNumber ? ` · ${number.phoneNumber}` : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="relative min-w-44 flex-1">
            <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar por nome ou texto"
              aria-label="Buscar modelo"
              className="pl-9"
            />
          </div>
          <Select value={category} onValueChange={setCategory}>
            <SelectTrigger className="w-40" aria-label="Categoria">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Toda categoria</SelectItem>
              <SelectItem value="MARKETING">Marketing</SelectItem>
              <SelectItem value="UTILITY">Utilidade</SelectItem>
            </SelectContent>
          </Select>
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger className="w-36" aria-label="Status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Todo status</SelectItem>
              <SelectItem value="APPROVED">Aprovado</SelectItem>
              <SelectItem value="PENDING">Em análise</SelectItem>
              <SelectItem value="REJECTED">Rejeitado</SelectItem>
              <SelectItem value="PAUSED">Pausado</SelectItem>
            </SelectContent>
          </Select>
        </div>
      )}

      {loadingNumbers || (trackingId && isLoading) ? (
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      ) : !hasNumbers ? (
        <EmptyNumbers />
      ) : error ? (
        <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
          Não foi possível carregar os modelos deste número.
          <br />
          {error.message}
        </div>
      ) : !data || data.templates.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed py-16 text-center">
          <LayoutTemplate className="size-8 text-muted-foreground" />
          <div>
            <p className="font-medium">Nenhum modelo ainda</p>
            <p className="text-sm text-muted-foreground">
              Crie seu primeiro modelo de marketing ou utilidade para disparar
              campanhas.
            </p>
          </div>
          <Button asChild>
            <Link href={`/flowastro/campanhas/templates/new?trackingId=${trackingId}`}>
              <Plus className="size-4" /> Novo modelo
            </Link>
          </Button>
        </div>
      ) : visibleTemplates.length === 0 ? (
        <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
          Nenhum modelo com esses filtros.
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {visibleTemplates.map((template) => (
            <div
              key={template.id}
              className="flex flex-col gap-2 rounded-lg border p-4"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="truncate font-medium">{template.name}</p>
                    <CategoryBadge category={template.category} />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {languageLabel(template.language)}
                    {template.qualityScore && QUALITY_LABEL[template.qualityScore]
                      ? ` · ${QUALITY_LABEL[template.qualityScore]}`
                      : ""}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <TemplateStatusBadge status={template.status} />
                  {trackingId && (
                    <TemplateActions
                      trackingId={trackingId}
                      template={template}
                      onDelete={() => setTemplateToDelete(template)}
                    />
                  )}
                </div>
              </div>
              <p className="line-clamp-3 whitespace-pre-wrap text-sm text-muted-foreground">
                {template.bodyText || "—"}
              </p>
              {template.buttonLabels.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {template.buttonLabels.map((label, index) => (
                    <Badge key={index} variant="outline" className="font-normal">
                      {label}
                    </Badge>
                  ))}
                </div>
              )}
              {template.rejectedReason && (
                <div className="mt-auto flex flex-col items-start gap-2 rounded-lg bg-destructive/10 p-3 text-sm">
                  <p>
                    <strong>Por que foi rejeitado:</strong> {describeRejection(template.rejectedReason)}
                  </p>
                  {trackingId && template.isEditable && (
                    <Button asChild size="sm" variant="outline">
                      <Link href={templateFormHref(trackingId, template, "edit")}>Corrigir e reenviar</Link>
                    </Button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <AlertDialog
        open={templateToDelete !== null}
        onOpenChange={(isOpen) => {
          if (!isOpen && !deleteTemplate.isPending) setTemplateToDelete(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir o modelo {templateToDelete?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              Ele sai da Meta e não dá para desfazer. Campanhas, fluxos e lembretes que o usam param de enviar.
              {templateToDelete?.status === "APPROVED" &&
                " A Meta também bloqueia o uso deste nome por 30 dias."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteTemplate.isPending}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleteTemplate.isPending}
              onClick={(event) => {
                event.preventDefault();
                confirmDelete();
              }}
            >
              {deleteTemplate.isPending ? "Excluindo…" : "Excluir modelo"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function TemplateActions({
  trackingId,
  template,
  onDelete,
}: {
  trackingId: string;
  template: Template;
  onDelete: () => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="size-7" aria-label={`Ações do modelo ${template.name}`}>
          <MoreHorizontal className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {template.isEditable && (
          <DropdownMenuItem asChild>
            <Link href={templateFormHref(trackingId, template, "edit")}>
              <Pencil className="size-4" /> Editar
            </Link>
          </DropdownMenuItem>
        )}
        {template.isSupported && (
          <DropdownMenuItem asChild>
            <Link href={templateFormHref(trackingId, template, "duplicate")}>
              <Copy className="size-4" /> Duplicar
            </Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuItem variant="destructive" onSelect={onDelete}>
          <Trash2 className="size-4" /> Excluir
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function CategoryBadge({ category }: { category: string }) {
  const label =
    category === "MARKETING"
      ? "Marketing"
      : category === "UTILITY"
        ? "Utilidade"
        : category === "AUTHENTICATION"
          ? "Autenticação"
          : category;
  const className =
    category === "UTILITY"
      ? "border-0 bg-info/15 text-info dark:bg-info/20 dark:text-info"
      : "border-0 bg-info/15 text-info dark:bg-info/20 dark:text-info";
  return (
    <Badge className={`shrink-0 text-[10px] ${className}`}>{label}</Badge>
  );
}

function EmptyNumbers() {
  return (
    <div className="rounded-md border border-dashed p-6 text-sm text-muted-foreground">
      Nenhum número WhatsApp Oficial (Meta) configurado nesta organização. O
      número da API Oficial fica dentro de um{" "}
      <Link href="/tracking" className="font-medium text-foreground underline">
        tracking
      </Link>
      : abra as configurações do tracking → aba{" "}
      <span className="font-medium text-foreground">Integrações</span>, crie uma
      instância escolhendo{" "}
      <span className="font-medium text-foreground">API Oficial</span> e conclua
      com <span className="font-medium text-foreground">Conectar via Meta</span>.
    </div>
  );
}
