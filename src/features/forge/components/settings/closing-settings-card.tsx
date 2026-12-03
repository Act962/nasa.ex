"use client";

import { useState } from "react";
import { FileSignature } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useTags } from "@/features/tags/hooks/use-tags";
import { GUIDE_ANCHORS } from "@/features/astro-guides/lib/anchors";
import { useForgeSettings, useForgeTemplates, useUpdateForgeClosingSettings } from "@/features/forge/hooks/use-forge";

// Radix Select não aceita valor vazio: "none" representa "sem escolha".
const NONE = "none";

type ClosingValues = {
  defaultContractTemplateId: string | null;
  proposalAcceptedTagId: string | null;
  proposalRejectedTagId: string | null;
  contractSignedTagId: string | null;
};

const TAG_FIELDS: { key: Exclude<keyof ClosingValues, "defaultContractTemplateId">; label: string; hint: string }[] = [
  { key: "proposalAcceptedTagId", label: "Tag quando o cliente aceita", hint: "Aplicada ao lead no \"Aceitar e assinar\"." },
  { key: "proposalRejectedTagId", label: "Tag quando o cliente recusa", hint: "Aplicada ao lead no \"Não tenho interesse\"." },
  { key: "contractSignedTagId", label: "Tag quando o contrato é assinado", hint: "Aplicada quando todos assinam." },
];

/** Fechamento da proposta (spec 0159): modelo de contrato do aceite e tags que avisam o funil. */
export function ClosingSettingsCard() {
  const { data } = useForgeSettings();
  const settings = data?.settings;
  if (!settings) return null;
  return (
    <ClosingSettingsForm
      key={[
        settings.defaultContractTemplateId,
        settings.proposalAcceptedTagId,
        settings.proposalRejectedTagId,
        settings.contractSignedTagId,
      ].join("|")}
      initialValues={{
        defaultContractTemplateId: settings.defaultContractTemplateId,
        proposalAcceptedTagId: settings.proposalAcceptedTagId,
        proposalRejectedTagId: settings.proposalRejectedTagId,
        contractSignedTagId: settings.contractSignedTagId,
      }}
    />
  );
}

function ClosingSettingsForm({ initialValues }: { initialValues: ClosingValues }) {
  const { data: templatesData } = useForgeTemplates();
  const { tags } = useTags();
  const updateClosing = useUpdateForgeClosingSettings();
  const [values, setValues] = useState<ClosingValues>(initialValues);

  const setField = (key: keyof ClosingValues, value: string) =>
    setValues((current) => ({ ...current, [key]: value === NONE ? null : value }));

  const handleSave = () => {
    updateClosing.mutate(values, {
      onSuccess: () => toast.success("Fechamento da proposta salvo"),
      onError: (error) => toast.error(error instanceof Error ? error.message : "Não foi possível salvar"),
    });
  };

  const templates = templatesData?.templates ?? [];

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <FileSignature className="size-4 text-info" /> Fechamento da proposta
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-1.5" data-guide={GUIDE_ANCHORS.forgeClosingDefaultTemplate.id}>
          <Label>Modelo de contrato padrão</Label>
          <Select
            value={values.defaultContractTemplateId ?? NONE}
            onValueChange={(value) => setField("defaultContractTemplateId", value)}
          >
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>Nenhum (usa a descrição da proposta)</SelectItem>
              {templates.map((template) => (
                <SelectItem key={template.id} value={template.id}>
                  {template.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">
            Contrato gerado quando o cliente aceita. A proposta pode escolher outro modelo.
          </p>
        </div>

        <div className="space-y-4" data-guide={GUIDE_ANCHORS.forgeClosingTags.id}>
        {TAG_FIELDS.map((field) => (
          <div key={field.key} className="space-y-1.5">
            <Label>{field.label}</Label>
            <Select value={values[field.key] ?? NONE} onValueChange={(value) => setField(field.key, value)}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>Nenhuma</SelectItem>
                {tags.map((tag) => (
                  <SelectItem key={tag.id} value={tag.id}>
                    {tag.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">{field.hint}</p>
          </div>
        ))}
        </div>

        <p className="text-xs text-muted-foreground">
          Os fluxos &quot;Lead com Tag&quot; dessas tags começam sozinhos quando o evento acontece.
        </p>

        <Button type="button" onClick={handleSave} disabled={updateClosing.isPending} className="w-full">
          {updateClosing.isPending ? "Salvando..." : "Salvar fechamento"}
        </Button>
      </CardContent>
    </Card>
  );
}
