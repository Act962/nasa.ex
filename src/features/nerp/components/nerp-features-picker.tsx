"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { GUIDE_ANCHORS } from "@/features/astro-guides/lib/anchors";
import { NERP_FEATURES, withNerpFeatureDependencies, type NerpFeatureKey } from "@/features/nerp/lib/features";
import { useNerpConnection, useSaveNerpFeatures } from "@/features/nerp/hooks/use-nerp-connection";
import { useOrgRole } from "@/hooks/use-org-role";

// Escolha das funcionalidades do NERP que vão para a empresa (spec 0199, RF-3 e RF-4).

const CHOOSE_PARAM = "nerp_choose_features";

export function NerpFeaturesPicker({ showButton = true }: { showButton?: boolean }) {
  const conn = useNerpConnection();
  const { isMaster, isAdmin } = useOrgRole();
  const canManage = isMaster || isAdmin;
  const saveFeatures = useSaveNerpFeatures();
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const [isOpen, setIsOpen] = useState(false);
  const [selected, setSelected] = useState<NerpFeatureKey[]>(conn.enabledFeatures);

  const isConnected = conn.connected && conn.isActive;

  // Depois da primeira conexão, o callback devolve com ?nerp_choose_features=1 (RF-3).
  useEffect(() => {
    if (isConnected && canManage && searchParams.get(CHOOSE_PARAM) === "1") setIsOpen(true);
  }, [isConnected, canManage, searchParams]);

  useEffect(() => {
    if (isOpen) setSelected(conn.enabledFeatures);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  if (!isConnected || !canManage) return null;

  const close = () => {
    setIsOpen(false);
    if (searchParams.get(CHOOSE_PARAM)) {
      const params = new URLSearchParams(searchParams.toString());
      params.delete(CHOOSE_PARAM);
      router.replace(params.size ? `${pathname}?${params}` : pathname);
    }
  };

  const toggle = (key: NerpFeatureKey, isChecked: boolean) => {
    if (isChecked) {
      setSelected(withNerpFeatureDependencies([...selected, key]));
      return;
    }
    // Desligar Produtos desliga o que depende dele (RF-2).
    const dependents = NERP_FEATURES.filter((feature) => feature.requires?.includes(key)).map((feature) => feature.key);
    setSelected(selected.filter((selectedKey) => selectedKey !== key && !dependents.includes(selectedKey)));
  };

  const save = () => {
    saveFeatures.mutate(
      { enabledFeatures: selected },
      {
        onSuccess: () => {
          toast.success("Funcionalidades do NERP salvas.");
          close();
        },
        onError: (error) => toast.error(error.message || "Não foi possível salvar."),
      },
    );
  };

  return (
    <>
      {showButton && (
        <Button
          variant="outline"
          size="sm"
          data-guide={GUIDE_ANCHORS.nerpFeaturesButton.id}
          onClick={() => setIsOpen(true)}
        >
          <SlidersHorizontal className="size-4" />
          Escolher funcionalidades
        </Button>
      )}

      <Dialog open={isOpen} onOpenChange={(open) => (open ? setIsOpen(true) : close())}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>O que do NERP vai para a empresa?</DialogTitle>
            <DialogDescription>
              O que ficar desmarcado some do menu e não pode ser aberto. Dá para mudar depois na Visão geral do NERP.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-1" data-guide={GUIDE_ANCHORS.nerpFeaturesList.id}>
            {NERP_FEATURES.map((feature) => (
              <label
                key={feature.key}
                className="flex items-start gap-2.5 rounded-xl px-2 py-2 hover:bg-accent/40 cursor-pointer"
              >
                <Checkbox
                  className="mt-0.5"
                  checked={selected.includes(feature.key)}
                  onCheckedChange={(checked) => toggle(feature.key, checked === true)}
                />
                <span className="flex flex-col">
                  <span className="text-sm font-medium">{feature.label}</span>
                  <span className="text-xs text-muted-foreground">
                    {feature.description}
                    {feature.requires?.length ? " Liga Produtos junto." : ""}
                  </span>
                </span>
              </label>
            ))}
          </div>

          <DialogFooter>
            <Button variant="ghost" onClick={close}>
              Cancelar
            </Button>
            <Button onClick={save} disabled={selected.length === 0 || saveFeatures.isPending}>
              {selected.length === 0 ? "Escolha ao menos uma" : "Salvar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
