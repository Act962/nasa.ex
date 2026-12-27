"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Checkbox } from "@/components/ui/checkbox";
import { GUIDE_ANCHORS } from "@/features/astro-guides/lib/anchors";
import {
  RESPONSES_VISIBILITY_OPTIONS,
  type ResponsesVisibility,
} from "@/features/form/lib/responses-visibility";
import {
  useFormResponsesVisibility,
  useUpdateFormResponsesVisibility,
  useVisibilityMemberOptions,
} from "@/features/form/hooks/use-form-responses-visibility";

// "Quem vê as fichas" nas configurações do formulário (spec 0198, RF-3). Grava na hora.

export function ResponsesVisibilitySection({ formId }: { formId: string }) {
  const { data } = useFormResponsesVisibility(formId);
  const updateVisibility = useUpdateFormResponsesVisibility();
  const { data: memberData } = useVisibilityMemberOptions();
  // Mostra a escolha na hora; volta ao que veio do servidor quando a gravação termina.
  const [pending, setPending] = useState<{ visibility: ResponsesVisibility; viewerUserIds: string[] } | null>(null);
  const visibility: ResponsesVisibility = pending?.visibility ?? data?.visibility ?? "ORG_MEMBERS";
  const viewerUserIds = pending?.viewerUserIds ?? data?.viewerUserIds ?? [];

  const canManage = data?.canManage ?? false;
  const members = memberData?.members ?? [];

  const save = (nextVisibility: ResponsesVisibility, nextViewerIds: string[]) => {
    setPending({ visibility: nextVisibility, viewerUserIds: nextViewerIds });
    updateVisibility.mutate(
      { formId, visibility: nextVisibility, viewerUserIds: nextViewerIds },
      {
        onSuccess: () => toast.success("Quem vê as fichas foi salvo."),
        onError: (error) => toast.error(error.message || "Não foi possível salvar."),
        onSettled: () => setPending(null),
      },
    );
  };

  const toggleViewer = (userId: string, isChecked: boolean) => {
    const nextIds = isChecked ? [...viewerUserIds, userId] : viewerUserIds.filter((viewerId) => viewerId !== userId);
    save("SELECTED", nextIds);
  };

  return (
    <section data-guide={GUIDE_ANCHORS.formResponsesVisibility.id}>
      <h3 className="text-sm font-semibold text-muted-foreground mb-3">Quem vê as fichas</h3>
      <div className="flex flex-col gap-2">
        <span className="text-xs text-muted-foreground">
          Quem criou o formulário, o dono e os administradores sempre veem. Quem não puder ver todas continua vendo as
          fichas que cadastrou.
        </span>

        {RESPONSES_VISIBILITY_OPTIONS.map((option) => (
          <label
            key={option.value}
            className={`flex items-start gap-2.5 rounded-[18px] border p-2.5 ${
              canManage ? "cursor-pointer hover:bg-accent/40" : "opacity-60 cursor-not-allowed"
            } ${visibility === option.value ? "border-primary bg-accent/30" : ""}`}
          >
            <input
              type="radio"
              name="responsesVisibility"
              className="mt-1"
              value={option.value}
              checked={visibility === option.value}
              disabled={!canManage || updateVisibility.isPending}
              onChange={() => save(option.value, option.value === "SELECTED" ? viewerUserIds : [])}
            />
            <span className="flex flex-col">
              <span className="text-sm">{option.label}</span>
              <span className="text-xs text-muted-foreground">{option.hint}</span>
            </span>
          </label>
        ))}

        {visibility === "SELECTED" && (
          <div className="flex flex-col gap-1 rounded-[18px] border p-2.5">
            {viewerUserIds.length === 0 && (
              <span className="text-xs text-warning">Ninguém escolhido: por enquanto só os administradores veem.</span>
            )}
            {members.map((member) => (
              <label key={member.id} className="flex items-center gap-2 rounded-lg px-1 py-1 text-sm hover:bg-accent/40">
                <Checkbox
                  checked={viewerUserIds.includes(member.id)}
                  disabled={!canManage || updateVisibility.isPending}
                  onCheckedChange={(checked) => toggleViewer(member.id, checked === true)}
                />
                <Avatar className="h-5 w-5">
                  {member.image && <AvatarImage src={member.image} />}
                  <AvatarFallback className="text-[10px]">{member.name?.[0]}</AvatarFallback>
                </Avatar>
                {member.name}
              </label>
            ))}
          </div>
        )}

        {data && !canManage && (
          <span className="text-xs text-muted-foreground">
            Só quem criou o formulário, o dono ou um administrador muda esta configuração.
          </span>
        )}
      </div>
    </section>
  );
}
