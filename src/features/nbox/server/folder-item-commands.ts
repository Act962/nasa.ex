import "server-only";

import prisma from "@/lib/prisma";
import { logActivity } from "@/features/admin/lib/activity-logger";
import {
  canViewRestrictedNBox,
  isCompanyDocumentFile,
  loadFolderRestriction,
} from "@/features/nbox/server/can-view-restricted-nbox";
import { deleteNboxObjectIfUnused, toNboxItemDto, type NboxActor } from "@/features/nbox/server/items";

// Pastas e arquivos do Nbox (spec 0171): as regras da tela e do MCP num lugar só. Quem chama confere empresa e papel.

export type NboxRuleErrorKind = "not_found" | "forbidden" | "bad_request";

export class NboxRuleError extends Error {
  constructor(
    readonly kind: NboxRuleErrorKind,
    message: string,
  ) {
    super(message);
    this.name = "NboxRuleError";
  }
}

const RESTRICTED_MESSAGE = "Pasta restrita: só administradores do financeiro.";

interface CommandContext {
  organizationId: string;
  actor: NboxActor;
  /** Nome da IA quando a ação vem pelo MCP; entra no histórico como "(via X)". */
  via?: string;
}

async function logNboxActivity(
  context: CommandContext,
  entry: { action: string; subAppSlug: string; label: string; resource: string; resourceId: string },
) {
  await logActivity({
    organizationId: context.organizationId,
    userId: context.actor.id,
    userName: context.actor.name,
    userEmail: context.actor.email,
    userImage: context.actor.image ?? null,
    appSlug: "nbox",
    subAppSlug: entry.subAppSlug,
    featureKey: entry.action,
    action: entry.action,
    actionLabel: context.via ? `${entry.label} (via ${context.via})` : entry.label,
    resource: entry.resource,
    resourceId: entry.resourceId,
    ...(context.via ? { metadata: { via: context.via } } : {}),
  });
}

async function assertCanTouchRestricted(context: CommandContext, isRestricted: boolean, message = RESTRICTED_MESSAGE) {
  if (isRestricted && !(await canViewRestrictedNBox(context.actor, context.organizationId))) throw new NboxRuleError("forbidden", message);
}

export async function createNboxFolderRecord(context: CommandContext & { name: string; parentId?: string | null; color?: string | null }) {
  const parent = await loadFolderRestriction(context.parentId, context.organizationId);
  if (context.parentId && !parent) throw new NboxRuleError("not_found", "Pasta-mãe não encontrada.");
  if (parent?.expiresAt) throw new NboxRuleError("bad_request", "Transferência não tem subpastas.");
  await assertCanTouchRestricted(context, parent?.isRestricted === true);

  const folder = await prisma.nBoxFolder.create({
    data: {
      name: context.name,
      parentId: context.parentId ?? null,
      color: context.color ?? null,
      // Subpasta de pasta restrita nasce restrita, senão vazaria o conteúdo.
      isRestricted: parent?.isRestricted ?? false,
      organizationId: context.organizationId,
      createdById: context.actor.id,
    },
  });
  await logNboxActivity(context, { action: "nbox.folder.created", subAppSlug: "nbox-folders", label: `Criou a pasta "${folder.name}" no NBox`, resource: folder.name, resourceId: folder.id });
  return folder;
}

export async function updateNboxFolderRecord(context: CommandContext & { folderId: string; name?: string; color?: string }) {
  const current = await loadFolderRestriction(context.folderId, context.organizationId);
  if (!current) throw new NboxRuleError("not_found", "Pasta não encontrada.");
  if (current.expiresAt) throw new NboxRuleError("bad_request", "Transferência se altera na seção Transferências.");
  if (current.systemKey && context.name !== undefined) throw new NboxRuleError("forbidden", "Pasta do sistema não pode ser renomeada.");
  await assertCanTouchRestricted(context, current.isRestricted);

  const folder = await prisma.nBoxFolder.update({
    where: { id: context.folderId, organizationId: context.organizationId },
    data: {
      ...(context.name !== undefined && { name: context.name }),
      ...(context.color !== undefined && { color: context.color }),
    },
  });
  await logNboxActivity(context, { action: "nbox.folder.updated", subAppSlug: "nbox-folders", label: `Atualizou a pasta "${folder.name}" no NBox`, resource: folder.name, resourceId: folder.id });
  return folder;
}

/** O que apagar a pasta faz: pasta com subpasta não sai; os arquivos de pasta comum vão para a raiz. */
export async function describeNboxFolderDeletion(organizationId: string, folderId: string) {
  const folder = await prisma.nBoxFolder.findFirst({
    where: { id: folderId, organizationId },
    select: { id: true, name: true, isRestricted: true, systemKey: true, expiresAt: true, _count: { select: { children: true, items: true } } },
  });
  if (!folder) throw new NboxRuleError("not_found", "Pasta não encontrada.");
  if (folder.systemKey) throw new NboxRuleError("forbidden", "Pasta do sistema não pode ser excluída.");
  if (folder.expiresAt) throw new NboxRuleError("bad_request", "Transferência se encerra na seção Transferências.");
  if (folder._count.children > 0) throw new NboxRuleError("bad_request", "Esta pasta tem subpastas: apague ou esvazie as subpastas antes.");
  return { id: folder.id, name: folder.name, isRestricted: folder.isRestricted, itemCount: folder._count.items };
}

export async function deleteNboxFolderRecord(context: CommandContext & { folderId: string }) {
  const folder = await describeNboxFolderDeletion(context.organizationId, context.folderId);
  if (folder.isRestricted) {
    await assertCanTouchRestricted(context, true);
    // Os itens cairiam na raiz (onDelete: SetNull) e perderiam a restrição.
    if (folder.itemCount > 0) throw new NboxRuleError("bad_request", "Mova ou exclua os arquivos desta pasta restrita antes de apagá-la.");
  }

  await prisma.nBoxFolder.delete({ where: { id: folder.id, organizationId: context.organizationId } });
  await logNboxActivity(context, { action: "nbox.folder.deleted", subAppSlug: "nbox-folders", label: `Excluiu a pasta "${folder.name}" do NBox`, resource: folder.name, resourceId: folder.id });
  return { id: folder.id, name: folder.name, itemsMovedToRoot: folder.itemCount };
}

async function loadItemForChange(organizationId: string, itemId: string) {
  const item = await prisma.nBoxItem.findFirst({
    where: { id: itemId, organizationId },
    select: { id: true, name: true, url: true, folder: { select: { isRestricted: true, expiresAt: true } } },
  });
  if (!item) throw new NboxRuleError("not_found", "Arquivo não encontrado.");
  if (item.folder?.expiresAt) throw new NboxRuleError("bad_request", "Arquivo de transferência se altera na seção Transferências.");
  return item;
}

export async function updateNboxItemRecord(
  context: CommandContext & { itemId: string; name?: string; description?: string; folderId?: string | null; tags?: string[] },
) {
  const current = await loadItemForChange(context.organizationId, context.itemId);
  const targetFolder = context.folderId ? await loadFolderRestriction(context.folderId, context.organizationId) : null;
  if (context.folderId && !targetFolder) throw new NboxRuleError("not_found", "Pasta não encontrada.");
  if (targetFolder?.expiresAt) throw new NboxRuleError("bad_request", "Para mandar um arquivo, crie uma transferência.");
  const isMovingIntoRestricted = targetFolder?.isRestricted === true;
  await assertCanTouchRestricted(context, current.folder?.isRestricted === true || isMovingIntoRestricted, "Arquivo restrito: só administradores do financeiro.");

  const item = await prisma.nBoxItem.update({
    where: { id: context.itemId, organizationId: context.organizationId },
    data: {
      ...(context.name !== undefined && { name: context.name }),
      ...(context.description !== undefined && { description: context.description }),
      ...(context.folderId !== undefined && { folderId: context.folderId }),
      ...(context.tags !== undefined && { tags: context.tags }),
      // Item em pasta restrita nunca fica público.
      ...(isMovingIntoRestricted && { isPublic: false, publicToken: null }),
    },
  });
  await logNboxActivity(context, { action: "nbox.item.updated", subAppSlug: "nbox-items", label: `Atualizou o arquivo "${item.name}" no NBox`, resource: item.name, resourceId: item.id });
  return toNboxItemDto(item);
}

export async function deleteNboxItemRecord(context: CommandContext & { itemId: string }) {
  const item = await loadItemForChange(context.organizationId, context.itemId);
  await assertCanTouchRestricted(context, item.folder?.isRestricted === true, "Arquivo restrito: só administradores do financeiro.");
  if (await isCompanyDocumentFile(item.id, context.organizationId)) {
    throw new NboxRuleError("bad_request", "Este arquivo é um documento da empresa. Exclua pela aba Contábil › Documentos.");
  }

  await prisma.nBoxItem.delete({ where: { id: item.id, organizationId: context.organizationId } });
  // Depois do registro: se o R2 falhar, sobra um objeto órfão, nunca um item quebrado (spec 0148, RF-6).
  await deleteNboxObjectIfUnused(context.organizationId, item.url);
  await logNboxActivity(context, { action: "nbox.item.deleted", subAppSlug: "nbox-items", label: `Excluiu o arquivo "${item.name}" do NBox`, resource: item.name, resourceId: item.id });
  return { id: item.id, name: item.name };
}
