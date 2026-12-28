"use client";

import { toast } from "sonner";
import { isPermissionDeniedError, PERMISSION_DENIED_MESSAGE } from "./permission-denied";

const PERMISSION_TOAST_ID = "permission-denied";

/**
 * Toda ação recusada por permissão (spec 0201) mostra o mesmo aviso, em qualquer tela. Muitas telas também mostram o
 * próprio erro genérico ("Erro ao criar script"); depois que todos rodam, os avisos dessa ação saem e fica só este.
 */
export function showPermissionDeniedToast(error: unknown): void {
  if (!isPermissionDeniedError(error)) return;
  setTimeout(() => {
    toast.dismiss();
    toast.warning(PERMISSION_DENIED_MESSAGE, { id: PERMISSION_TOAST_ID, duration: 6000 });
  }, 0);
}
