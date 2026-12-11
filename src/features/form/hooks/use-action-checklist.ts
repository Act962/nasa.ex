"use client";

import type { FormSettings } from "@/generated/prisma/client";
import { useBuilderStore } from "@/features/form/context/builder-form-provider";
import {
  CHECKLIST_MAX_ITEMS,
  EMPTY_ACTION_TEMPLATE,
  resolveGenerateActionsConfig,
  type ChecklistItemTemplate,
} from "@/features/form/lib/generate-actions-config";
import { useWorkspaceMembers } from "@/features/workspace/hooks/use-workspace";

export function newChecklistItemId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `item-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

/**
 * Checklist modelo do "Gerar ações" (spec 0180), lido e gravado nas settings do
 * builder. Seção, opção da pergunta e tela do "Gerar ações" editam esta mesma
 * lista (D-4).
 */
export function useActionChecklist() {
  const { formData, blockLayouts, updateSettings } = useBuilderStore();
  const settings = formData?.settings ?? null;
  const config = resolveGenerateActionsConfig(
    (settings as { generateActionsConfig?: unknown } | null)?.generateActionsConfig,
  );
  const template = config.template ?? EMPTY_ACTION_TEMPLATE;
  const checklist = template.checklist;
  const { members } = useWorkspaceMembers(template.workspaceId ?? "");

  const saveChecklist = (nextChecklist: ChecklistItemTemplate[]) =>
    updateSettings({
      generateActionsConfig: {
        enabled: config.enabled,
        template: { ...template, checklist: nextChecklist.slice(0, CHECKLIST_MAX_ITEMS) },
      },
    } as unknown as Partial<FormSettings>);

  const addItem = (item: Omit<ChecklistItemTemplate, "id">) =>
    saveChecklist([...checklist, { ...item, id: newChecklistItemId() }]);

  const updateItem = (itemId: string, updates: Partial<ChecklistItemTemplate>) =>
    saveChecklist(
      checklist.map((item) => (item.id === itemId ? { ...item, ...updates } : item)),
    );

  const removeItem = (itemId: string) =>
    saveChecklist(checklist.filter((item) => item.id !== itemId));

  /** Troca o item de lugar com o vizinho do mesmo grupo (seção). */
  const moveItem = (itemId: string, direction: -1 | 1) => {
    const index = checklist.findIndex((item) => item.id === itemId);
    if (index < 0) return;
    const sectionId = checklist[index].sectionId;
    let neighbor = index + direction;
    while (
      neighbor >= 0 &&
      neighbor < checklist.length &&
      checklist[neighbor].sectionId !== sectionId
    ) {
      neighbor += direction;
    }
    if (neighbor < 0 || neighbor >= checklist.length) return;
    const reordered = [...checklist];
    [reordered[index], reordered[neighbor]] = [reordered[neighbor], reordered[index]];
    saveChecklist(reordered);
  };

  return {
    isEnabled: config.enabled,
    hasSettings: !!settings,
    hasWorkspace: !!template.workspaceId,
    checklist,
    descriptionFieldIds: template.descriptionFieldIds,
    blockLayouts,
    members: members.map((member) => ({
      id: member.user.id,
      name: member.user.name,
      image: member.user.image,
    })),
    isFull: checklist.length >= CHECKLIST_MAX_ITEMS,
    addItem,
    updateItem,
    removeItem,
    moveItem,
  };
}

export type ChecklistMember = ReturnType<typeof useActionChecklist>["members"][number];
