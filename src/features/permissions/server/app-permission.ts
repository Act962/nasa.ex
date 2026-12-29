import "server-only";
import prisma from "@/lib/prisma";
import {
  appKeyOf,
  isFullAccessRole,
  resolveAppPermissions,
  resolvePermissionsWithResources,
  type AppPermissions,
  type PermissionAction,
} from "../lib/app-permission-catalog";
import { loadMemberAppOverride, loadMemberAppOverrides } from "./member-overrides";

// Mesma regra da matriz em Configurações → Permissões: Master sempre pode;
// demais usam a exceção da pessoa, o override do papel na org ou o padrão do papel.
export async function getUserAppPermissions(
  organizationId: string,
  userId: string,
  key: string,
): Promise<AppPermissions | null> {
  const member = await prisma.member.findFirst({
    where: { organizationId, userId },
    select: { role: true },
  });
  if (!member) return null;
  if (isFullAccessRole(member.role)) return resolveAppPermissions(member.role, key, null);
  // Recurso (`tracking:leads`) herda do app: lê as duas chaves de uma vez (spec 0201, RF-10).
  const keys = [...new Set([key, appKeyOf(key)])];
  const [memberRows, roleRows] = await Promise.all([
    prisma.memberAppPermission.findMany({ where: { organizationId, userId, appKey: { in: keys } }, select: PERMISSION_ROW_SELECT }),
    prisma.orgPermission.findMany({ where: { organizationId, role: member.role, appKey: { in: keys } }, select: PERMISSION_ROW_SELECT }),
  ]);
  return resolvePermissionsWithResources(member.role, key, { member: toPermissionMap(memberRows), role: toPermissionMap(roleRows) });
}

const PERMISSION_ROW_SELECT = { appKey: true, canView: true, canCreate: true, canEdit: true, canDelete: true, canApprove: true, canPay: true } as const;

function toPermissionMap(rows: ({ appKey: string } & AppPermissions)[]): Record<string, AppPermissions> {
  return Object.fromEntries(rows.map(({ appKey, ...permissions }) => [appKey, permissions]));
}

export async function hasAppPermission(
  organizationId: string,
  userId: string,
  appKey: string,
  action: PermissionAction,
): Promise<boolean> {
  const permissions = await getUserAppPermissions(organizationId, userId, appKey);
  return !!permissions?.[action];
}

/** Permissões de vários apps com duas consultas no total (o papel e os overrides), em vez de duas por app. */
export async function getUserPermissionsForApps(
  organizationId: string,
  userId: string,
  appKeys: readonly string[],
): Promise<Record<string, AppPermissions> | null> {
  const member = await prisma.member.findFirst({
    where: { organizationId, userId },
    select: { role: true },
  });
  if (!member) return null;
  const overrides = await prisma.orgPermission.findMany({
    where: { organizationId, role: member.role, appKey: { in: [...appKeys] } },
    select: { appKey: true, canView: true, canCreate: true, canEdit: true, canDelete: true, canApprove: true, canPay: true },
  });
  const overrideByApp = new Map(overrides.map(({ appKey, ...override }) => [appKey, override]));
  // Exceção da pessoa vence a do papel, como em getUserAppPermissions (spec 0152, RF-3).
  if (!isFullAccessRole(member.role)) {
    const memberOverrides = await loadMemberAppOverrides(organizationId, userId);
    for (const appKey of appKeys) if (memberOverrides[appKey]) overrideByApp.set(appKey, memberOverrides[appKey]);
  }
  return Object.fromEntries(appKeys.map((appKey) => [appKey, resolveAppPermissions(member.role, appKey, overrideByApp.get(appKey) ?? null)]));
}

