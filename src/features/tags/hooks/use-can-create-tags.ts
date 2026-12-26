"use client";

import { useCheckPermission } from "@/hooks/use-check-permission";

/** Só esconde os botões: quem barra de verdade é o servidor (spec 0195). */
export function useCanCreateTags(): boolean {
  const { checkPermission } = useCheckPermission();
  return checkPermission("etiquetas", "canCreate");
}
