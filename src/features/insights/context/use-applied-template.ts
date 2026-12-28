"use client";

import { create } from "zustand";

interface AppliedTemplateState {
  templateId: string | null;
  setTemplateId: (templateId: string | null) => void;
}

/** Modelo aberto agora na Visão Geral (não persiste: some ao recarregar, como o aviso). */
export const useAppliedTemplateStore = create<AppliedTemplateState>()(
  (set) => ({
    templateId: null,
    setTemplateId: (templateId) => set({ templateId }),
  }),
);
