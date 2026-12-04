import "server-only";

import { getUserAppPermissions } from "@/features/permissions/server/app-permission";

// Custo e margem são dado comercial sensível: só quem tem "Editar" no Forge vê (spec 0161, RF-11).
export async function canSeeForgeCost(organizationId: string, userId: string): Promise<boolean> {
  const permissions = await getUserAppPermissions(organizationId, userId, "forge");
  return !!permissions?.canEdit;
}

export function toMoneyStringOrNull(value: { toString(): string } | null | undefined): string | null {
  return value == null ? null : value.toString();
}
