"use client";

import { useState } from "react";
import { FileSignature } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { GUIDE_ANCHORS } from "@/features/astro-guides/lib/anchors";
import { useForgeSettings, useForgeTemplates, useUpdateForgeClosingSettings } from "@/features/forge/hooks/use-forge";

// Radix Select não aceita valor vazio: "none" representa "sem escolha".
const NONE = "none";

type ClosingValues = {
  defaultContractTemplateId: string | null;
};

/** Fechamento da proposta (spec 0159): modelo de contrato do aceite. Tags e avisos ficam em "Quando a proposta muda". */
export function ClosingSettingsCard() {
  const { data } = useForgeSettings();
  const settings = data?.settings;
  if (!settings) return null;
  return (
    <ClosingSettingsForm
      key={settings.defaultContractTemplateId ?? NONE}
      initialValues={{ defaultContractTemplateId: settings.defaultContractTemplateId }}
    />
  );
}

function ClosingSettingsForm({ initialValues }: { initialValues: ClosingValues }) {
  const { data: templatesData } = useForgeTemplates();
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

        <Button type="button" onClick={handleSave} disabled={updateClosing.isPending} className="w-full">
          {updateClosing.isPending ? "Salvando..." : "Salvar fechamento"}
        </Button>
      </CardContent>
    </Card>
  );
}
