import prisma from "@/lib/prisma";

// Menu salvo na aba Botões do funil, como o bloco Enviar mensagem o usa. Lido pela produção e pelo teste do fluxo no
// editor (spec 0178), para os dois mostrarem o mesmo menu.

export interface PresetMenu {
  bodyText: string;
  footerText?: string;
  buttons: { text: string; id: string; tagId?: string }[];
  menuFormat: "BUTTON" | "LIST";
  listButton?: string;
}

/** `null` quando o menu não existe ou está desativado. Com `organizationId`, só aceita menu de um funil da empresa. */
export async function loadPresetMenu(presetId: string, organizationId?: string): Promise<PresetMenu | null> {
  const preset = await prisma.aiButtonPreset.findFirst({
    where: { id: presetId, isActive: true, ...(organizationId ? { tracking: { organizationId } } : {}) },
    select: { bodyText: true, footerText: true, buttons: true, menuFormat: true, listButton: true },
  });
  if (!preset) return null;
  const rawButtons: unknown = preset.buttons;
  const buttons = Array.isArray(rawButtons)
    ? rawButtons
        .filter((button): button is Record<string, unknown> => typeof button === "object" && button !== null)
        .map((button) => ({
          text: typeof button.text === "string" ? button.text : "",
          id: typeof button.id === "string" ? button.id : "",
          tagId: typeof button.tagId === "string" ? button.tagId : undefined,
        }))
        .filter((button) => button.text && button.id)
    : [];
  return {
    bodyText: preset.bodyText ?? "",
    footerText: preset.footerText ?? undefined,
    buttons,
    menuFormat: preset.menuFormat === "LIST" ? "LIST" : "BUTTON",
    listButton: preset.listButton ?? undefined,
  };
}
