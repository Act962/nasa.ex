"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, Info, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { authClient } from "@/lib/auth-client";
import { useSendingNumbers } from "../../hooks/use-sending-numbers";
import { useTemplateDraft } from "../../hooks/use-templates";
import type { TemplateDraft } from "../../lib/parse-template-components";
import { TEMPLATE_LIMITS } from "../../lib/template-constants";
import { buildInChatUrl, resolveTemplatePreset } from "../../lib/template-presets";
import { TemplateBuilder } from "./template-builder";

export interface SourceTemplate {
  mode: "edit" | "duplicate";
  templateId: string;
  templateName: string;
}

const COPY_SUFFIX = "_copia";

function toCopy(draft: TemplateDraft): TemplateDraft {
  return { ...draft, name: draft.name.slice(0, TEMPLATE_LIMITS.name - COPY_SUFFIX.length) + COPY_SUFFIX };
}

/** Resolve o número de origem e o ponto de partida (vazio, modelo pronto, cópia ou edição) e monta o builder. */
export function NewTemplateView({
  trackingId,
  presetId,
  source,
}: {
  trackingId?: string;
  presetId?: string;
  source?: SourceTemplate;
}) {
  const { data: numbers, isLoading } = useSendingNumbers();
  const { data: organization, isPending: isOrganizationPending } = authClient.useActiveOrganization();
  const number = numbers?.find((item) => item.trackingId === trackingId);
  const existing = useTemplateDraft(
    source && trackingId && number
      ? { trackingId, templateId: source.templateId, templateName: source.templateName }
      : null,
  );

  if (isLoading || (presetId && isOrganizationPending) || existing.isLoading) {
    return (
      <div className="flex justify-center py-16">
        <Spinner />
      </div>
    );
  }

  if (!trackingId || !number) {
    return (
      <Unavailable
        title="Selecione um número primeiro"
        description="Escolha o número WhatsApp Oficial (Meta) na tela de Modelos para criar um modelo vinculado à conta certa."
      />
    );
  }
  if (source && !existing.data) {
    return (
      <Unavailable
        title="Não foi possível abrir este modelo"
        description={existing.error?.message ?? "Tente de novo em instantes."}
        trackingId={trackingId}
      />
    );
  }

  const isEditing = source?.mode === "edit";
  if (isEditing && !existing.data?.isEditable) {
    return (
      <Unavailable
        title="Este modelo não pode ser editado agora"
        description="A Meta só deixa editar modelo aprovado, rejeitado ou pausado. Se estiver em análise, espere a resposta."
        trackingId={trackingId}
      />
    );
  }

  const inChatUrl =
    organization?.slug && typeof window !== "undefined"
      ? buildInChatUrl(window.location.origin, organization.slug)
      : null;
  const preset = resolveTemplatePreset(presetId, inChatUrl);
  const isApproved = existing.data?.status === "APPROVED";
  const existingDraft = existing.data?.draft;
  const initialDraft = existingDraft
    ? isEditing
      ? existingDraft
      : toCopy(existingDraft)
    : preset?.draft;

  return (
    <div className="flex flex-col gap-4">
      <div>
        <Button asChild variant="ghost" size="sm" className="-ml-2 w-fit">
          <Link href={`/flowastro/campanhas/templates?trackingId=${trackingId}`}>
            <ArrowLeft className="size-4" /> Modelos
          </Link>
        </Button>
        <h1 className="mt-1 text-2xl font-semibold">{isEditing ? "Editar modelo" : "Novo modelo"}</h1>
      </div>
      {preset && (
        <Notice icon={<Sparkles className="mt-0.5 size-4 shrink-0 text-success" />}>
          Modelo <strong>{preset.label}</strong> já preenchido. Mantenha o texto informativo: oferta, cupom ou
          &quot;renove&quot; fazem a Meta reclassificar como Marketing, que custa bem mais.
        </Notice>
      )}
      {isEditing && isApproved && (
        <Notice icon={<Info className="mt-0.5 size-4 shrink-0 text-warning" />}>
          Este modelo volta para análise da Meta. Campanhas, fluxos e lembretes que o usam podem não sair até a
          nova aprovação; se mudar a quantidade de variáveis, revise-os. A Meta limita as edições de modelo
          aprovado: 1 por dia e 10 em 30 dias.
        </Notice>
      )}
      {source?.mode === "duplicate" && (
        <Notice icon={<Info className="mt-0.5 size-4 shrink-0 text-info" />}>
          Mude o texto antes de enviar: a Meta recusa um modelo com o mesmo corpo e rodapé de outro.
        </Notice>
      )}
      <TemplateBuilder
        trackingId={trackingId}
        trackingName={number.trackingName}
        initialDraft={initialDraft}
        editing={isEditing && source ? { templateId: source.templateId, isApproved } : undefined}
      />
    </div>
  );
}

function Notice({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-start gap-2 rounded-lg border bg-muted/40 p-3 text-sm">
      {icon}
      <p>{children}</p>
    </div>
  );
}

function Unavailable({
  title,
  description,
  trackingId,
}: {
  title: string;
  description: string;
  trackingId?: string;
}) {
  const query = trackingId ? `?trackingId=${trackingId}` : "";
  return (
    <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed py-16 text-center">
      <p className="font-medium">{title}</p>
      <p className="max-w-md text-sm text-muted-foreground">{description}</p>
      <Button asChild variant="outline">
        <Link href={`/flowastro/campanhas/templates${query}`}>
          <ArrowLeft className="size-4" /> Voltar para Modelos
        </Link>
      </Button>
    </div>
  );
}
