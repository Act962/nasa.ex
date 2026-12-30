import "server-only";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { Prisma } from "@/generated/prisma/client";
import prisma from "@/lib/prisma";
import { resolvePublicOrigin } from "@/lib/public-origin";
import { logActivity } from "@/features/admin/lib/activity-logger";
import { notifyForgeProposalsChanged } from "@/features/astro/actions/forge/proposal-events";
import { summarizeProposalTotals } from "@/features/forge/lib/proposal-look";
import { createForgeContractRecord, readSigners, updateForgeContractRecord } from "@/features/forge/server/contract-commands";
import { createForgeProposalRecord, updateForgeProposalRecord, type ProposalLineInput } from "@/features/forge/server/proposal-commands";
import {
  canManageForgeAutomation,
  forgeEventRuleInputSchema,
  listForgeEventRuleRecords,
  loadForgeNoticeNumbers,
  saveForgeEventRuleRecord,
  saveForgeNoticeNumbersRecord,
} from "@/features/forge/server/event-rule-commands";
import { FORGE_EVENT_KEYS, FORGE_EVENT_META, PROPOSAL_EVENT_VARIABLES } from "@/features/forge/lib/proposal-events";
import { loadMemberPhones } from "@/features/attendance-flows/server/entry-contact";
import { isOrgActionAllowed, resolveOrgPermissions } from "@/features/permissions/server/resolve-org-permissions";
import { FORGE_SCOPE, type ExternalAiCaller } from "../access-tokens";
import { createScopedToolRunner } from "./tool-runner";

// Forge pelo MCP (spec 0158): CRUD completo de produtos, propostas, contratos e modelos, com as regras e efeitos da tela.

const PROPOSALS_APP = "forge";
const CONTRACTS_APP = "forge-contracts";
const LIST_LIMIT = 100;
const NOT_FOUND = "Não encontrado, ou você não tem acesso ao Forge nesta empresa.";
const CONFIRM_REQUIRED = "Apagar não tem volta: mostre o item ao usuário e chame de novo com confirm: true depois do \"sim\" dele.";

const PROPOSAL_STATUSES = ["RASCUNHO", "ENVIADA", "VISUALIZADA", "APROVADA", "PAGA", "EXPIRADA", "CANCELADA"] as const;
const CONTRACT_STATUSES = ["PENDENTE_ASSINATURA", "ATIVO", "ENCERRADO", "CANCELADO"] as const;

type ForgeApp = typeof PROPOSALS_APP | typeof CONTRACTS_APP;
type ForgeAction = "view" | "create" | "edit" | "delete";
const ACTION_LABEL: Record<ForgeAction, string> = { view: "ver", create: "criar", edit: "editar", delete: "apagar" };
const APP_LABEL: Record<ForgeApp, string> = { forge: "produtos e propostas", "forge-contracts": "contratos" };

const runForgeTool = createScopedToolRunner({ scope: FORGE_SCOPE, appName: "ao Forge", rateLimitKey: "mcp-forge" });

async function listCallerOrganizationIds(caller: ExternalAiCaller): Promise<string[]> {
  const memberships = await prisma.member.findMany({ where: { userId: caller.userId }, select: { organizationId: true } });
  return memberships
    .map((membership) => membership.organizationId)
    .filter((organizationId) => caller.credential !== "key" || caller.organizationIds.includes(organizationId));
}

async function isAllowed(caller: ExternalAiCaller, organizationId: string, app: ForgeApp, action: ForgeAction): Promise<boolean> {
  if (caller.credential === "key" && !caller.organizationIds.includes(organizationId)) return false;
  return isOrgActionAllowed(await resolveOrgPermissions(caller.userId, organizationId), app, action);
}

/** O app aparece para quem vê produtos e propostas ou contratos em alguma empresa. Para no primeiro "sim". */
export async function hasAnyForgeAccess(userId: string): Promise<boolean> {
  const memberships = await prisma.member.findMany({ where: { userId }, select: { organizationId: true } });
  for (const membership of memberships) {
    const permissions = await resolveOrgPermissions(userId, membership.organizationId);
    if (isOrgActionAllowed(permissions, PROPOSALS_APP, "view") || isOrgActionAllowed(permissions, CONTRACTS_APP, "view")) return true;
  }
  return false;
}

async function assertAllowed(caller: ExternalAiCaller, organizationId: string, app: ForgeApp, action: ForgeAction) {
  if (!(await isAllowed(caller, organizationId, app, "view"))) throw new Error(NOT_FOUND);
  if (action !== "view" && !(await isAllowed(caller, organizationId, app, action))) {
    throw new Error(`Seu papel nesta empresa não permite ${ACTION_LABEL[action]} ${APP_LABEL[app]} no Forge.`);
  }
}

async function visibleOrganizationIds(caller: ExternalAiCaller, app: ForgeApp): Promise<string[]> {
  const organizationIds = await listCallerOrganizationIds(caller);
  const allowed = await Promise.all(organizationIds.map((organizationId) => isAllowed(caller, organizationId, app, "view")));
  return organizationIds.filter((_, index) => allowed[index]);
}

async function logForgeActivity(caller: ExternalAiCaller, organizationId: string, params: { action: string; label: string; resource: string; resourceId: string }) {
  const actor = await prisma.user.findUniqueOrThrow({ where: { id: caller.userId }, select: { id: true, name: true, email: true, image: true } });
  await logActivity({
    organizationId,
    userId: actor.id,
    userName: actor.name,
    userEmail: actor.email,
    userImage: actor.image,
    appSlug: "forge",
    action: params.action,
    actionLabel: `${params.label} (via ${caller.label})`,
    resource: params.resource,
    resourceId: params.resourceId,
    metadata: { via: caller.label },
  }).catch((error: unknown) => console.warn("[mcp/forge] activity log failed", error));
}

const publicProposalUrl = (token: string) => `${resolvePublicOrigin()}/proposta/${token}`;
const signerUrl = (token: string) => `${resolvePublicOrigin()}/contrato/${token}`;
const formatBrl = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const toNumber = (value: Prisma.Decimal | null | undefined) => (value == null ? 0 : Number(value));


/** Dia sem hora vira meio-dia de Brasília: meia-noite UTC aparece como o dia anterior na tela. */
function toNoonBrt<T extends string | null | undefined>(value: T): T {
  return (value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T12:00:00-03:00` : value) as T;
}

function assertDay(value: string | null | undefined, field: string) {
  if (!value) return;
  // `new Date("2026-02-31")` vira 3 de março: a data montada precisa ter o mesmo dia do texto.
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00Z`) : null;
  if (!parsed || Number.isNaN(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== value) throw new Error(`Data inválida em ${field}: use AAAA-MM-DD.`);
}

// ── Referências da mesma empresa (RF-6) ──────────────────────────────────────

async function assertLead(organizationId: string, leadId: string | null | undefined) {
  if (!leadId) return;
  const lead = await prisma.lead.findFirst({ where: { id: leadId, tracking: { organizationId } }, select: { id: true } });
  if (!lead) throw new Error("Cliente (lead) não encontrado nesta empresa. Use os ids de tracking_list_leads.");
}

async function assertMembers(organizationId: string, userIds: string[]) {
  if (userIds.length === 0) return;
  const members = await prisma.member.findMany({ where: { organizationId, userId: { in: userIds } }, select: { userId: true } });
  const memberIds = new Set(members.map((member) => member.userId));
  const outsiders = userIds.filter((userId) => !memberIds.has(userId));
  if (outsiders.length > 0) throw new Error(`Estas pessoas não são da empresa: ${outsiders.join(", ")}.`);
}

const itemSchema = z.object({
  productId: z.string(),
  quantity: z.number().positive().max(1_000_000).optional().describe("Padrão 1"),
  unitValue: z.number().min(0).max(1_000_000_000).optional().describe("Em reais; sem ele, o valor do produto"),
  discount: z.number().min(0).optional().describe("Desconto da linha em reais"),
  description: z.string().max(2000).optional(),
});

/** Itens da IA para o formato das rotas, conferindo os produtos na empresa e usando o valor do produto quando falta. */
async function toProposalLines(organizationId: string, items: z.infer<typeof itemSchema>[]): Promise<ProposalLineInput[]> {
  const productIds = [...new Set(items.map((item) => item.productId))];
  const products = await prisma.forgeProduct.findMany({ where: { organizationId, id: { in: productIds } }, select: { id: true, value: true } });
  const valueById = new Map(products.map((product) => [product.id, product.value.toString()]));
  const unknown = productIds.filter((productId) => !valueById.has(productId));
  if (unknown.length > 0) throw new Error(`Produto não encontrado nesta empresa: ${unknown.join(", ")}. Use os ids de forge_list_products.`);
  return items.map((item, order) => ({
    productId: item.productId,
    quantity: String(item.quantity ?? 1),
    unitValue: item.unitValue !== undefined ? String(item.unitValue) : (valueById.get(item.productId) ?? "0"),
    discount: item.discount !== undefined ? String(item.discount) : undefined,
    description: item.description,
    order,
  }));
}

const proposalInclude = {
  client: { select: { id: true, name: true, phone: true, email: true } },
  responsible: { select: { id: true, name: true } },
  products: { include: { product: { select: { id: true, name: true, unit: true } } }, orderBy: { order: "asc" as const } },
  contracts: { select: { id: true, number: true, status: true, signers: true } },
} satisfies Prisma.ForgeProposalInclude;

type ProposalWithItems = Prisma.ForgeProposalGetPayload<{ include: typeof proposalInclude }>;

function describeProposal(proposal: ProposalWithItems, withItems: boolean) {
  const totals = summarizeProposalTotals(
    proposal.products.map((line) => ({ quantity: toNumber(line.quantity), unitValue: toNumber(line.unitValue), discount: toNumber(line.discount) })),
    { value: toNumber(proposal.discount), type: proposal.discountType },
  );
  return {
    proposalId: proposal.id,
    number: proposal.number,
    title: proposal.title,
    status: proposal.status,
    client: proposal.client,
    responsible: proposal.responsible,
    validUntil: proposal.validUntil,
    totals: { ...totals, totalFormatted: formatBrl(totals.total) },
    discount: proposal.discount ? { value: toNumber(proposal.discount), type: proposal.discountType } : null,
    publicUrl: publicProposalUrl(proposal.publicToken),
    contracts: proposal.contracts.map((contract) => ({ contractId: contract.id, number: contract.number, status: contract.status })),
    ...(withItems
      ? {
          description: proposal.description,
          participants: proposal.participants,
          paidAt: proposal.paidAt,
          items: proposal.products.map((line) => ({
            productId: line.productId,
            name: line.product.name,
            unit: line.product.unit,
            quantity: toNumber(line.quantity),
            unitValue: toNumber(line.unitValue),
            discount: toNumber(line.discount),
            description: line.description,
          })),
        }
      : {}),
    internalPath: `/forge?tab=proposals&id=${proposal.id}`,
  };
}

async function loadProposal(caller: ExternalAiCaller, proposalId: string, action: ForgeAction) {
  const proposal = await prisma.forgeProposal.findFirst({ where: { id: proposalId, isTemplate: false }, include: proposalInclude });
  if (!proposal) throw new Error(NOT_FOUND);
  await assertAllowed(caller, proposal.organizationId, PROPOSALS_APP, action);
  return proposal;
}

const contractInclude = {
  proposal: { select: { id: true, number: true, title: true } },
  template: { select: { id: true, name: true } },
  lead: { select: { id: true, name: true, phone: true } },
} satisfies Prisma.ForgeContractInclude;

async function loadContract(caller: ExternalAiCaller, contractId: string, action: ForgeAction) {
  const contract = await prisma.forgeContract.findFirst({
    where: { id: contractId, isTemplate: false },
    include: contractInclude,
  });
  if (!contract) throw new Error(NOT_FOUND);
  await assertAllowed(caller, contract.organizationId, CONTRACTS_APP, action);
  return contract;
}

function describeContract(contract: Awaited<ReturnType<typeof loadContract>>, withContent: boolean) {
  const signers = readSigners(contract.signers);
  return {
    contractId: contract.id,
    number: contract.number,
    status: contract.status,
    value: toNumber(contract.value),
    startDate: contract.startDate,
    endDate: contract.endDate,
    proposal: contract.proposal,
    client: contract.lead,
    template: contract.template,
    signers: signers.map((signer) => ({ name: signer.name, email: signer.email, signed: Boolean(signer.signed_at), signedAt: signer.signed_at, signUrl: signerUrl(signer.token) })),
    ...(withContent ? { clientData: contract.clientData, content: contract.content } : {}),
  };
}

const signerSchema = z.object({ name: z.string().trim().min(1).max(200), email: z.string().email(), whatsapp: z.string().max(30).optional() });
const clientDataSchema = z
  .object({
    name: z.string().max(200).optional(),
    document: z.string().max(30).optional(),
    email: z.string().max(200).optional(),
    phone: z.string().max(30).optional(),
    address: z.string().max(500).optional(),
    contactName: z.string().max(200).optional(),
  })
  .optional();
/** Desconto sem tipo seria lido como reais: "10 de desconto" viraria R$ 10 em vez de 10%. */
function assertDiscountType(discount: number | null | undefined, discountType: string | null | undefined) {
  if (discount != null && discount > 0 && !discountType) throw new Error("Diga se o desconto é PERCENTUAL (%) ou FIXO (reais) em discountType.");
}

const confirmInput = z.boolean().optional().describe("true só depois de o usuário confirmar; apagar não tem volta");

export function registerForgeMcpTools(server: McpServer, caller: ExternalAiCaller) {
  // ── Produtos ───────────────────────────────────────────────────────────────

  server.registerTool(
    "forge_list_products",
    { description: "Produtos e serviços do Forge (valor em reais), com busca por nome ou SKU. Traz também as empresas.", inputSchema: { search: z.string().max(200).optional() } },
    ({ search }) =>
      runForgeTool(caller, async () => {
        const organizationIds = await visibleOrganizationIds(caller, PROPOSALS_APP);
        const [organizations, products] = await Promise.all([
          prisma.organization.findMany({ where: { id: { in: organizationIds } }, select: { id: true, name: true } }),
          prisma.forgeProduct.findMany({
            where: {
              organizationId: { in: organizationIds },
              archivedAt: null,
              ...(search ? { OR: [{ name: { contains: search, mode: "insensitive" } }, { sku: { contains: search, mode: "insensitive" } }] } : {}),
            },
            orderBy: { name: "asc" },
            take: LIST_LIMIT,
          }),
        ]);
        return {
          organizations: organizations.map((organization) => ({ organizationId: organization.id, name: organization.name })),
          products: products.map((product) => ({
            productId: product.id,
            organizationId: product.organizationId,
            name: product.name,
            sku: product.sku,
            unit: product.unit,
            value: toNumber(product.value),
            description: product.description,
          })),
        };
      }),
  );

  server.registerTool(
    "forge_create_product",
    {
      description: "Cria um produto ou serviço. SKU é único na empresa.",
      inputSchema: {
        organizationId: z.string(),
        name: z.string().trim().min(1).max(200),
        sku: z.string().trim().min(1).max(60),
        value: z.number().min(0).max(1_000_000_000).describe("Em reais"),
        unit: z.string().trim().max(20).optional().describe("Padrão un"),
        description: z.string().max(5000).optional(),
      },
    },
    (input) =>
      runForgeTool(caller, async () => {
        await assertAllowed(caller, input.organizationId, PROPOSALS_APP, "create");
        const duplicate = await prisma.forgeProduct.findFirst({ where: { organizationId: input.organizationId, sku: input.sku }, select: { id: true } });
        if (duplicate) throw new Error(`Já existe um produto com o SKU ${input.sku}.`);
        const product = await prisma.forgeProduct.create({
          data: {
            organizationId: input.organizationId,
            name: input.name,
            sku: input.sku,
            unit: input.unit || "un",
            value: String(input.value),
            description: input.description?.trim() || null,
            createdById: caller.userId,
          },
        });
        await logForgeActivity(caller, input.organizationId, { action: "forge.product.created", label: `Criou o produto "${product.name}"`, resource: product.name, resourceId: product.id });
        return { productId: product.id, name: product.name, sku: product.sku, value: toNumber(product.value) };
      }),
  );

  server.registerTool(
    "forge_update_product",
    {
      description: "Muda nome, SKU, valor, unidade ou descrição de um produto. Propostas já feitas guardam o valor da época.",
      inputSchema: {
        productId: z.string(),
        name: z.string().trim().min(1).max(200).optional(),
        sku: z.string().trim().min(1).max(60).optional(),
        value: z.number().min(0).max(1_000_000_000).optional(),
        unit: z.string().trim().max(20).optional(),
        description: z.string().max(5000).nullable().optional(),
      },
    },
    ({ productId, ...fields }) =>
      runForgeTool(caller, async () => {
        const product = await prisma.forgeProduct.findUnique({ where: { id: productId }, select: { id: true, organizationId: true, name: true } });
        if (!product) throw new Error(NOT_FOUND);
        await assertAllowed(caller, product.organizationId, PROPOSALS_APP, "edit");
        if (fields.sku) {
          const duplicate = await prisma.forgeProduct.findFirst({ where: { organizationId: product.organizationId, sku: fields.sku, id: { not: productId } }, select: { id: true } });
          if (duplicate) throw new Error(`Já existe um produto com o SKU ${fields.sku}.`);
        }
        const updated = await prisma.forgeProduct.update({
          where: { id: productId, organizationId: product.organizationId },
          data: {
            name: fields.name,
            sku: fields.sku,
            unit: fields.unit,
            value: fields.value !== undefined ? String(fields.value) : undefined,
            description: fields.description === undefined ? undefined : fields.description?.trim() || null,
          },
        });
        await logForgeActivity(caller, product.organizationId, { action: "forge.product.updated", label: `Editou o produto "${updated.name}"`, resource: updated.name, resourceId: updated.id });
        return { productId: updated.id, name: updated.name, sku: updated.sku, value: toNumber(updated.value), unit: updated.unit };
      }),
  );

  server.registerTool(
    "forge_delete_product",
    { description: "Apaga um produto que não está em nenhuma proposta. Pede confirm: true.", inputSchema: { productId: z.string(), confirm: confirmInput } },
    ({ productId, confirm }) =>
      runForgeTool(caller, async () => {
        const product = await prisma.forgeProduct.findUnique({ where: { id: productId }, select: { id: true, organizationId: true, name: true, _count: { select: { proposalProducts: true } } } });
        if (!product) throw new Error(NOT_FOUND);
        await assertAllowed(caller, product.organizationId, PROPOSALS_APP, "delete");
        if (product._count.proposalProducts > 0) throw new Error(`"${product.name}" está em ${product._count.proposalProducts} proposta(s): tire das propostas antes de apagar.`);
        if (confirm !== true) throw new Error(CONFIRM_REQUIRED);
        await prisma.forgeProduct.delete({ where: { id: productId, organizationId: product.organizationId } });
        await logForgeActivity(caller, product.organizationId, { action: "forge.product.deleted", label: `Apagou o produto "${product.name}"`, resource: product.name, resourceId: product.id });
        return { productId, deleted: true };
      }),
  );

  // ── Propostas ──────────────────────────────────────────────────────────────

  server.registerTool(
    "forge_list_proposals",
    {
      description: `Propostas (até ${LIST_LIMIT}, mais novas primeiro) com total, cliente, situação e link público.`,
      inputSchema: {
        organizationId: z.string().optional(),
        status: z.enum(PROPOSAL_STATUSES).optional(),
        clientId: z.string().optional().describe("Lead"),
        search: z.string().max(200).optional().describe("Título ou nome do cliente"),
      },
    },
    (input) =>
      runForgeTool(caller, async () => {
        const organizationIds = (await visibleOrganizationIds(caller, PROPOSALS_APP)).filter((id) => !input.organizationId || id === input.organizationId);
        const proposals = await prisma.forgeProposal.findMany({
          where: {
            organizationId: { in: organizationIds },
            isTemplate: false,
            ...(input.status ? { status: input.status } : {}),
            ...(input.clientId ? { clientId: input.clientId } : {}),
            ...(input.search ? { OR: [{ title: { contains: input.search, mode: "insensitive" } }, { client: { name: { contains: input.search, mode: "insensitive" } } }] } : {}),
          },
          include: proposalInclude,
          orderBy: { createdAt: "desc" },
          take: LIST_LIMIT,
        });
        return proposals.map((proposal) => describeProposal(proposal, false));
      }),
  );

  server.registerTool(
    "forge_get_proposal",
    { description: "A proposta inteira: itens, descontos, totais, cliente, link público e contratos.", inputSchema: { proposalId: z.string() } },
    ({ proposalId }) => runForgeTool(caller, async () => describeProposal(await loadProposal(caller, proposalId, "view"), true)),
  );

  const proposalFields = {
    title: z.string().trim().min(1).max(200),
    clientId: z.string().optional().describe("Lead do cliente (tracking_list_leads)"),
    responsibleId: z.string().optional().describe("Membro da empresa; padrão: você"),
    participants: z.array(z.string()).max(20).optional(),
    validUntil: z.string().optional().describe("AAAA-MM-DD"),
    description: z.string().max(10_000).optional(),
    discount: z.number().min(0).optional().describe("Desconto da proposta; mande junto o discountType"),
    discountType: z.enum(["PERCENTUAL", "FIXO"]).optional().describe("Obrigatório com discount: PERCENTUAL (%) ou FIXO (reais)"),
  };

  server.registerTool(
    "forge_create_proposal",
    {
      description: "Cria a proposta em rascunho, com os itens (produtos de forge_list_products). Mostre itens e total ao usuário antes. Criar cobra Stars da empresa.",
      inputSchema: { organizationId: z.string(), ...proposalFields, items: z.array(itemSchema).max(100).optional() },
    },
    (input) =>
      runForgeTool(caller, async () => {
        await assertAllowed(caller, input.organizationId, PROPOSALS_APP, "create");
        assertDay(input.validUntil, "validUntil");
        assertDiscountType(input.discount, input.discountType);
        await assertLead(input.organizationId, input.clientId);
        const responsibleId = input.responsibleId ?? caller.userId;
        await assertMembers(input.organizationId, [responsibleId, ...(input.participants ?? [])]);
        const created = await createForgeProposalRecord({
          organizationId: input.organizationId,
          userId: caller.userId,
          input: {
            title: input.title,
            clientId: input.clientId,
            responsibleId,
            participants: input.participants ?? [],
            validUntil: toNoonBrt(input.validUntil),
            description: input.description,
            discount: input.discount !== undefined ? String(input.discount) : undefined,
            discountType: input.discountType,
            products: await toProposalLines(input.organizationId, input.items ?? []),
          },
        });
        await logForgeActivity(caller, input.organizationId, { action: "forge.proposal.created", label: `Criou a proposta #${created.number} "${input.title}"`, resource: input.title, resourceId: created.id });
        await notifyForgeProposalsChanged(input.organizationId).catch(() => undefined);
        return describeProposal(await loadProposal(caller, created.id, "view"), true);
      }),
  );

  server.registerTool(
    "forge_update_proposal",
    {
      description:
        "Muda campos da proposta. Com items, troca a lista inteira de itens. Para enviar, marcar paga, cancelar ou expirar, use forge_set_proposal_status. Proposta paga não se edita.",
      inputSchema: {
        proposalId: z.string(),
        ...proposalFields,
        title: proposalFields.title.optional(),
        clientId: z.string().nullable().optional(),
        validUntil: z.string().nullable().optional(),
        description: z.string().max(10_000).nullable().optional(),
        discount: z.number().min(0).nullable().optional(),
        discountType: z.enum(["PERCENTUAL", "FIXO"]).nullable().optional(),
        items: z.array(itemSchema).max(100).optional(),
      },
    },
    ({ proposalId, ...input }) =>
      runForgeTool(caller, async () => {
        const proposal = await loadProposal(caller, proposalId, "edit");
        if (proposal.status === "PAGA") throw new Error("Proposta paga não se edita pela IA.");
        assertDay(input.validUntil, "validUntil");
        assertDiscountType(input.discount, input.discountType === undefined ? proposal.discountType : input.discountType);
        await assertLead(proposal.organizationId, input.clientId);
        await assertMembers(proposal.organizationId, [...(input.responsibleId ? [input.responsibleId] : []), ...(input.participants ?? [])]);
        await updateForgeProposalRecord({
          organizationId: proposal.organizationId,
          userId: caller.userId,
          input: {
            id: proposalId,
            title: input.title,
            clientId: input.clientId,
            responsibleId: input.responsibleId,
            participants: input.participants,
            validUntil: toNoonBrt(input.validUntil),
            description: input.description,
            discount: input.discount === undefined ? undefined : input.discount === null ? null : String(input.discount),
            discountType: input.discountType,
            products: input.items ? await toProposalLines(proposal.organizationId, input.items) : undefined,
          },
        });
        await logForgeActivity(caller, proposal.organizationId, { action: "forge.proposal.updated", label: `Editou a proposta #${proposal.number}`, resource: proposal.title, resourceId: proposal.id });
        await notifyForgeProposalsChanged(proposal.organizationId).catch(() => undefined);
        return describeProposal(await loadProposal(caller, proposalId, "view"), true);
      }),
  );

  server.registerTool(
    "forge_set_proposal_status",
    {
      description:
        "Muda a situação: ENVIADA (pronta para o cliente; cobra Stars; precisa de cliente; dispara a automação \"Proposta enviada\"), PAGA (dispara pontos, Star Friends e onboarding), CANCELADA, EXPIRADA ou de volta a RASCUNHO. Confirme com o usuário antes. Não envia mensagem: mande o publicUrl ao cliente.",
      inputSchema: { proposalId: z.string(), status: z.enum(["RASCUNHO", "ENVIADA", "PAGA", "EXPIRADA", "CANCELADA"]) },
    },
    ({ proposalId, status }) =>
      runForgeTool(caller, async () => {
        const proposal = await loadProposal(caller, proposalId, "edit");
        if (proposal.status === status) return { ...describeProposal(proposal, false), unchanged: true };
        if (proposal.status === "PAGA") throw new Error("Proposta paga não muda de situação pela IA (CB-4).");
        if (status === "ENVIADA" && proposal.products.length === 0) throw new Error("A proposta não tem itens: acrescente antes de enviar.");
        await updateForgeProposalRecord({ organizationId: proposal.organizationId, userId: caller.userId, input: { id: proposalId, status } });
        await logForgeActivity(caller, proposal.organizationId, { action: "forge.proposal.status", label: `Mudou a proposta #${proposal.number} para ${status}`, resource: proposal.title, resourceId: proposal.id });
        await notifyForgeProposalsChanged(proposal.organizationId).catch(() => undefined);
        return describeProposal(await loadProposal(caller, proposalId, "view"), false);
      }),
  );

  server.registerTool(
    "forge_delete_proposal",
    { description: "Apaga a proposta e os itens. Recusa proposta paga ou com contrato assinado (cancele). Pede confirm: true.", inputSchema: { proposalId: z.string(), confirm: confirmInput } },
    ({ proposalId, confirm }) =>
      runForgeTool(caller, async () => {
        const proposal = await loadProposal(caller, proposalId, "delete");
        if (proposal.status === "PAGA") throw new Error("Proposta paga não se apaga: ela é o registro da venda.");
        const signedContract = proposal.contracts.find((contract) => readSigners(contract.signers).some((signer) => signer.signed_at));
        if (signedContract) throw new Error(`O contrato #${signedContract.number} desta proposta já tem assinatura: cancele a proposta em vez de apagar.`);
        if (confirm !== true) throw new Error(CONFIRM_REQUIRED);
        await prisma.forgeProposal.delete({ where: { id: proposalId, organizationId: proposal.organizationId } });
        await logForgeActivity(caller, proposal.organizationId, { action: "forge.proposal.deleted", label: `Apagou a proposta #${proposal.number} "${proposal.title}"`, resource: proposal.title, resourceId: proposal.id });
        await notifyForgeProposalsChanged(proposal.organizationId).catch(() => undefined);
        return { proposalId, deleted: true };
      }),
  );

  // ── Contratos ──────────────────────────────────────────────────────────────

  server.registerTool(
    "forge_list_contracts",
    {
      description: `Contratos (até ${LIST_LIMIT}) com situação, valor, proposta e quem já assinou.`,
      inputSchema: { organizationId: z.string().optional(), status: z.enum(CONTRACT_STATUSES).optional(), proposalId: z.string().optional() },
    },
    (input) =>
      runForgeTool(caller, async () => {
        const organizationIds = (await visibleOrganizationIds(caller, CONTRACTS_APP)).filter((id) => !input.organizationId || id === input.organizationId);
        const contracts = await prisma.forgeContract.findMany({
          where: { organizationId: { in: organizationIds }, isTemplate: false, ...(input.status ? { status: input.status } : {}), ...(input.proposalId ? { proposalId: input.proposalId } : {}) },
          include: contractInclude,
          orderBy: { createdAt: "desc" },
          take: LIST_LIMIT,
        });
        return contracts.map((contract) => describeContract(contract, false));
      }),
  );

  server.registerTool(
    "forge_get_contract",
    { description: "O contrato inteiro: texto, dados do cliente, assinantes e o link de assinatura de cada um.", inputSchema: { contractId: z.string() } },
    ({ contractId }) => runForgeTool(caller, async () => describeContract(await loadContract(caller, contractId, "view"), true)),
  );

  server.registerTool(
    "forge_create_contract",
    {
      description:
        "Cria um contrato pendente de assinatura. Com proposalId, o valor padrão é o total da proposta e o assinante e o cliente padrão são o cliente dela. Com templateId, o texto padrão é o do modelo. O cliente (leadId) é quem recebe as mensagens da automação do contrato; sem ele, só a equipe é avisada. Criar cobra Stars e dispara a automação \"Contrato gerado\": confirme antes. Devolve o link de assinatura de cada assinante.",
      inputSchema: {
        organizationId: z.string(),
        proposalId: z.string().optional(),
        leadId: z.string().optional().describe("Cliente do contrato (tracking_list_leads); padrão: o cliente da proposta"),
        templateId: z.string().optional(),
        startDate: z.string().describe("AAAA-MM-DD"),
        endDate: z.string().describe("AAAA-MM-DD"),
        value: z.number().min(0).optional().describe("Em reais; padrão: total da proposta"),
        content: z.string().max(200_000).optional().describe("Texto do contrato; padrão: o do modelo"),
        signers: z.array(signerSchema).max(10).optional().describe("Padrão: o cliente da proposta (precisa de e-mail)"),
        clientData: clientDataSchema,
      },
    },
    (input) =>
      runForgeTool(caller, async () => {
        await assertAllowed(caller, input.organizationId, CONTRACTS_APP, "create");
        assertDay(input.startDate, "startDate");
        assertDay(input.endDate, "endDate");
        const proposal = input.proposalId
          ? await prisma.forgeProposal.findFirst({ where: { id: input.proposalId, organizationId: input.organizationId }, include: proposalInclude })
          : null;
        if (input.proposalId && !proposal) throw new Error("Proposta não encontrada nesta empresa.");
        const template = input.templateId
          ? await prisma.forgeContractTemplate.findFirst({ where: { id: input.templateId, organizationId: input.organizationId }, select: { id: true, content: true } })
          : null;
        if (input.templateId && !template) throw new Error("Modelo de contrato não encontrado nesta empresa.");
        await assertLead(input.organizationId, input.leadId);

        const value = input.value ?? (proposal ? describeProposal(proposal, false).totals.total : undefined);
        if (value === undefined) throw new Error("Mande o value, ou um proposalId para usar o total da proposta.");
        const signers = input.signers ?? (proposal?.client?.email ? [{ name: proposal.client.name, email: proposal.client.email, whatsapp: proposal.client.phone ?? undefined }] : []);
        if (signers.length === 0) throw new Error("Mande ao menos um assinante com e-mail (o cliente da proposta não tem e-mail).");

        const created = await createForgeContractRecord({
          organizationId: input.organizationId,
          userId: caller.userId,
          input: {
            proposalId: proposal?.id,
            leadId: input.leadId,
            templateId: template?.id,
            startDate: toNoonBrt(input.startDate),
            endDate: toNoonBrt(input.endDate),
            value: value.toFixed(2),
            content: input.content ?? template?.content ?? undefined,
            signers,
            clientData: input.clientData ?? (proposal?.client ? { name: proposal.client.name, email: proposal.client.email, phone: proposal.client.phone } : null),
          },
        });
        await logForgeActivity(caller, input.organizationId, { action: "forge.contract.created", label: `Criou o contrato #${created.number}`, resource: `Contrato #${created.number}`, resourceId: created.id });
        return describeContract(await loadContract(caller, created.id, "view"), false);
      }),
  );

  server.registerTool(
    "forge_update_contract",
    {
      description:
        "Muda o contrato. Sem assinatura: datas, valor, texto, modelo, assinantes e situação. Com alguma assinatura: só data de término e situação. Assinado por todos: só a situação (ENCERRADO ou CANCELADO). Assinantes já assinados se mantêm. O cliente (leadId) pode mudar sempre. Mudar para CANCELADO dispara a automação \"Contrato cancelado\".",
      inputSchema: {
        contractId: z.string(),
        leadId: z.string().nullable().optional().describe("Cliente do contrato (tracking_list_leads); null tira"),
        startDate: z.string().optional(),
        endDate: z.string().optional(),
        value: z.number().min(0).optional(),
        status: z.enum(CONTRACT_STATUSES).optional(),
        templateId: z.string().nullable().optional(),
        content: z.string().max(200_000).nullable().optional(),
        signers: z.array(signerSchema.extend({ token: z.string().optional().describe("Mantém um assinante existente") })).max(10).optional(),
        clientData: clientDataSchema.nullable(),
      },
    },
    ({ contractId, ...input }) =>
      runForgeTool(caller, async () => {
        const contract = await loadContract(caller, contractId, "edit");
        assertDay(input.startDate, "startDate");
        assertDay(input.endDate, "endDate");
        if (input.templateId) {
          const template = await prisma.forgeContractTemplate.findFirst({ where: { id: input.templateId, organizationId: contract.organizationId }, select: { id: true } });
          if (!template) throw new Error("Modelo de contrato não encontrado nesta empresa.");
        }
        await assertLead(contract.organizationId, input.leadId);
        try {
          await updateForgeContractRecord({
            organizationId: contract.organizationId,
            actorId: caller.userId,
            input: { id: contractId, ...input, startDate: toNoonBrt(input.startDate), endDate: toNoonBrt(input.endDate), value: input.value !== undefined ? input.value.toFixed(2) : undefined },
          });
        } catch (error) {
          throw new Error(error instanceof Error ? error.message : "Não foi possível editar o contrato.");
        }
        await logForgeActivity(caller, contract.organizationId, { action: "forge.contract.updated", label: `Editou o contrato #${contract.number}`, resource: `Contrato #${contract.number}`, resourceId: contract.id });
        return describeContract(await loadContract(caller, contractId, "view"), false);
      }),
  );

  server.registerTool(
    "forge_delete_contract",
    { description: "Apaga um contrato sem nenhuma assinatura. Com assinatura, mude a situação para CANCELADO. Pede confirm: true.", inputSchema: { contractId: z.string(), confirm: confirmInput } },
    ({ contractId, confirm }) =>
      runForgeTool(caller, async () => {
        const contract = await loadContract(caller, contractId, "delete");
        if (readSigners(contract.signers).some((signer) => signer.signed_at)) {
          throw new Error("O contrato já tem assinatura: em vez de apagar, use forge_update_contract com status CANCELADO (ou ENCERRADO).");
        }
        if (confirm !== true) throw new Error(CONFIRM_REQUIRED);
        await prisma.forgeContract.delete({ where: { id: contractId, organizationId: contract.organizationId } });
        await logForgeActivity(caller, contract.organizationId, { action: "forge.contract.deleted", label: `Apagou o contrato #${contract.number}`, resource: `Contrato #${contract.number}`, resourceId: contract.id });
        return { contractId, deleted: true };
      }),
  );

  // ── Modelos de contrato ────────────────────────────────────────────────────

  server.registerTool(
    "forge_list_contract_templates",
    { description: "Modelos de contrato, com o texto.", inputSchema: { organizationId: z.string().optional() } },
    ({ organizationId }) =>
      runForgeTool(caller, async () => {
        const organizationIds = (await visibleOrganizationIds(caller, CONTRACTS_APP)).filter((id) => !organizationId || id === organizationId);
        const templates = await prisma.forgeContractTemplate.findMany({ where: { organizationId: { in: organizationIds } }, orderBy: { name: "asc" }, take: LIST_LIMIT });
        return templates.map((template) => ({
          templateId: template.id,
          organizationId: template.organizationId,
          name: template.name,
          content: template.content,
          defaultStartDate: template.defaultStartDate,
          defaultEndDate: template.defaultEndDate,
        }));
      }),
  );

  const templateFields = {
    name: z.string().trim().min(1).max(200),
    content: z.string().min(1).max(200_000).describe("Texto do contrato"),
    defaultStartDate: z.string().nullable().optional().describe("AAAA-MM-DD"),
    defaultEndDate: z.string().nullable().optional().describe("AAAA-MM-DD"),
  };

  server.registerTool(
    "forge_create_contract_template",
    { description: "Cria um modelo de contrato.", inputSchema: { organizationId: z.string(), ...templateFields } },
    (input) =>
      runForgeTool(caller, async () => {
        await assertAllowed(caller, input.organizationId, CONTRACTS_APP, "create");
        assertDay(input.defaultStartDate, "defaultStartDate");
        assertDay(input.defaultEndDate, "defaultEndDate");
        const template = await prisma.forgeContractTemplate.create({
          data: {
            organizationId: input.organizationId,
            name: input.name,
            content: input.content,
            defaultStartDate: input.defaultStartDate ? new Date(toNoonBrt(input.defaultStartDate)) : null,
            defaultEndDate: input.defaultEndDate ? new Date(toNoonBrt(input.defaultEndDate)) : null,
            createdById: caller.userId,
          },
        });
        await logForgeActivity(caller, input.organizationId, { action: "forge.template.created", label: `Criou o modelo de contrato "${template.name}"`, resource: template.name, resourceId: template.id });
        return { templateId: template.id, name: template.name };
      }),
  );

  server.registerTool(
    "forge_update_contract_template",
    {
      description: "Muda nome, texto ou datas padrão de um modelo. Contratos já criados não mudam.",
      inputSchema: {
        templateId: z.string(),
        name: templateFields.name.optional(),
        content: templateFields.content.optional(),
        defaultStartDate: templateFields.defaultStartDate,
        defaultEndDate: templateFields.defaultEndDate,
      },
    },
    ({ templateId, ...input }) =>
      runForgeTool(caller, async () => {
        const template = await prisma.forgeContractTemplate.findUnique({ where: { id: templateId }, select: { id: true, organizationId: true, name: true } });
        if (!template) throw new Error(NOT_FOUND);
        await assertAllowed(caller, template.organizationId, CONTRACTS_APP, "edit");
        assertDay(input.defaultStartDate, "defaultStartDate");
        assertDay(input.defaultEndDate, "defaultEndDate");
        const toDate = (value: string | null | undefined) => (value === undefined ? undefined : value ? new Date(toNoonBrt(value)) : null);
        const updated = await prisma.forgeContractTemplate.update({
          where: { id: templateId, organizationId: template.organizationId },
          data: { name: input.name, content: input.content, defaultStartDate: toDate(input.defaultStartDate), defaultEndDate: toDate(input.defaultEndDate) },
        });
        await logForgeActivity(caller, template.organizationId, { action: "forge.template.updated", label: `Editou o modelo de contrato "${updated.name}"`, resource: updated.name, resourceId: updated.id });
        return { templateId: updated.id, name: updated.name };
      }),
  );

  server.registerTool(
    "forge_delete_contract_template",
    {
      description: "Apaga um modelo de contrato. Os contratos feitos com ele continuam, só perdem o vínculo com o modelo. Pede confirm: true.",
      inputSchema: { templateId: z.string(), confirm: confirmInput },
    },
    ({ templateId, confirm }) =>
      runForgeTool(caller, async () => {
        const template = await prisma.forgeContractTemplate.findUnique({ where: { id: templateId }, select: { id: true, organizationId: true, name: true } });
        if (!template) throw new Error(NOT_FOUND);
        await assertAllowed(caller, template.organizationId, CONTRACTS_APP, "delete");
        if (confirm !== true) throw new Error(CONFIRM_REQUIRED);
        await prisma.forgeContractTemplate.delete({ where: { id: templateId, organizationId: template.organizationId } });
        await logForgeActivity(caller, template.organizationId, { action: "forge.template.deleted", label: `Apagou o modelo de contrato "${template.name}"`, resource: template.name, resourceId: template.id });
        return { templateId, deleted: true };
      }),
  );

  // ── Configurações (só leitura) ─────────────────────────────────────────────

  server.registerTool(
    "forge_get_settings",
    { description: "Condições comerciais, formas de pagamento aceitas, comissão e lembrete de vencimento do Forge. Sem chaves de gateway.", inputSchema: { organizationId: z.string() } },
    ({ organizationId }) =>
      runForgeTool(caller, async () => {
        await assertAllowed(caller, organizationId, PROPOSALS_APP, "view");
        const settings = await prisma.forgeSettings.findUnique({
          where: { organizationId },
          select: { commercialTerms: true, paymentMethods: true, commissionPercentage: true, reminderDaysBefore: true, securityLevel: true, proposalTemplate: true },
        });
        return settings ?? { message: "O Forge desta empresa ainda não foi configurado." };
      }),
  );

  // ── Automação da proposta e do contrato (spec 0175) ────────────────────────

  const assertCanManageAutomation = async (organizationId: string) => {
    await assertAllowed(caller, organizationId, PROPOSALS_APP, "view");
    if (!(await canManageForgeAutomation(organizationId, caller.userId))) {
      throw new Error("Só o dono, um administrador ou um moderador da empresa muda a automação do Forge.");
    }
  };

  server.registerTool(
    "forge_get_automation",
    {
      description:
        "Tudo da aba Automação do Forge numa chamada: os 7 passos (proposta enviada, cliente abriu, aceitou, recusou; contrato gerado, assinado, cancelado) com o que cada um faz hoje (mover no funil e tag, avisar a equipe, mensagem ao cliente), os dados que entram nas mensagens ({{chave}}), os números de WhatsApp dos avisos, o modelo de contrato do aceite e as opções válidas (funis com colunas, tags, membros com e sem telefone). Leia antes de forge_update_automation_step.",
      inputSchema: { organizationId: z.string() },
    },
    ({ organizationId }) =>
      runForgeTool(caller, async () => {
        await assertAllowed(caller, organizationId, PROPOSALS_APP, "view");
        const [rules, noticeNumbers, canEdit, settings, trackings, tags, members, phonesByUser, proposalsWithoutClient, contractsWithoutClient] = await Promise.all([
          listForgeEventRuleRecords(organizationId),
          loadForgeNoticeNumbers(organizationId),
          canManageForgeAutomation(organizationId, caller.userId),
          prisma.forgeSettings.findUnique({ where: { organizationId }, select: { defaultContractTemplate: { select: { id: true, name: true } } } }),
          prisma.tracking.findMany({
            where: { organizationId },
            select: { id: true, name: true, status: { select: { id: true, name: true }, orderBy: { order: "asc" } } },
            orderBy: { name: "asc" },
          }),
          prisma.tag.findMany({ where: { organizationId, archivedAt: null }, select: { id: true, name: true, trackingId: true }, orderBy: { name: "asc" }, take: 300 }),
          prisma.member.findMany({ where: { organizationId }, select: { userId: true, role: true, user: { select: { name: true } } } }),
          loadMemberPhones({ organizationId }),
          prisma.forgeProposal.count({ where: { organizationId, clientId: null, status: { in: ["RASCUNHO", "ENVIADA", "VISUALIZADA"] } } }),
          prisma.forgeContract.count({ where: { organizationId, isTemplate: false, leadId: null, status: { in: ["PENDENTE_ASSINATURA", "ATIVO"] } } }),
        ]);
        return {
          canEdit,
          steps: rules.map((rule) => ({
            ...rule,
            label: FORGE_EVENT_META[rule.event].label,
            group: FORGE_EVENT_META[rule.event].group,
            when: FORGE_EVENT_META[rule.event].hint,
            defaultTeamMessage: FORGE_EVENT_META[rule.event].defaultTeamMessage,
            defaultLeadMessage: FORGE_EVENT_META[rule.event].defaultLeadMessage,
          })),
          messageVariables: PROPOSAL_EVENT_VARIABLES,
          noticeNumbers: {
            ...noticeNumbers,
            rule: "A mensagem ao cliente sai sempre pela conversa que ele já tem; clientTrackingId só abre conversa com quem não tem nenhuma. teamTrackingId manda os avisos da equipe. null = número do funil do lead.",
          },
          defaultContractTemplate: settings?.defaultContractTemplate ?? null,
          withoutClient: { proposals: proposalsWithoutClient, contracts: contractsWithoutClient },
          options: {
            funnels: trackings.map((tracking) => ({ trackingId: tracking.id, name: tracking.name, columns: tracking.status })),
            tags: tags.map((tag) => ({ tagId: tag.id, name: tag.name, trackingId: tag.trackingId })),
            members: members.map((member) => ({
              userId: member.userId,
              name: member.user.name,
              role: member.role,
              hasWhatsApp: (phonesByUser.get(member.userId)?.length ?? 0) > 0,
            })),
          },
        };
      }),
  );

  const stepFields = forgeEventRuleInputSchema.omit({ event: true }).partial().shape;

  server.registerTool(
    "forge_update_automation_step",
    {
      description:
        "Muda um passo da automação do Forge. Mande só o que muda; o resto fica como está. Mover no funil: trackingId + statusId (o lead só é movido dentro desse funil) e/ou tagId; null desliga. Avisar a equipe: notifyTeam, recipientUserIds (vazio = responsável da proposta), notifyByWhatsApp, notifyByEmail, teamMessage. Mensagem ao cliente: notifyLead, leadMessage (WhatsApp, consome Stars) e leadTemplate (modelo aprovado da Meta para fora da janela de 24h; ver flowastro_list_templates). Mensagens vazias usam o texto padrão; use {{chave}} de messageVariables. ANTES: mostre ao usuário o que o passo vai fazer (principalmente mensagens a clientes) e espere o sim dele.",
      inputSchema: { organizationId: z.string(), event: z.enum(FORGE_EVENT_KEYS), ...stepFields },
    },
    ({ organizationId, event, ...changes }) =>
      runForgeTool(caller, async () => {
        await assertCanManageAutomation(organizationId);
        const current = (await listForgeEventRuleRecords(organizationId)).find((rule) => rule.event === event);
        if (!current) throw new Error("Passo desconhecido.");
        const definedChanges = Object.fromEntries(Object.entries(changes).filter(([, value]) => value !== undefined));
        const next = forgeEventRuleInputSchema.parse({ ...current, ...definedChanges, event });
        if (next.statusId && !next.trackingId) throw new Error("Para mover de coluna, mande também o trackingId do funil.");
        await saveForgeEventRuleRecord(organizationId, next);
        await logForgeActivity(caller, organizationId, {
          action: "forge.automation.updated",
          label: `Mudou a automação "${FORGE_EVENT_META[event].label}"`,
          resource: FORGE_EVENT_META[event].label,
          resourceId: event,
        });
        const saved = (await listForgeEventRuleRecords(organizationId)).find((rule) => rule.event === event);
        return { ...saved, label: FORGE_EVENT_META[event].label };
      }),
  );

  server.registerTool(
    "forge_set_notice_numbers",
    {
      description:
        "Escolhe os números de WhatsApp dos avisos do Forge (ids de forge_get_automation → noticeNumbers.numbers). teamTrackingId: manda os avisos à equipe. clientTrackingId: abre conversa com cliente que ainda não tem nenhuma (quem já tem conversa recebe sempre por ela). Mande só o que muda; null volta ao número do funil do lead. Número desconectado é ignorado no envio.",
      inputSchema: {
        organizationId: z.string(),
        teamTrackingId: z.string().nullable().optional(),
        clientTrackingId: z.string().nullable().optional(),
      },
    },
    ({ organizationId, teamTrackingId, clientTrackingId }) =>
      runForgeTool(caller, async () => {
        await assertCanManageAutomation(organizationId);
        const current = await loadForgeNoticeNumbers(organizationId);
        const next = {
          teamTrackingId: teamTrackingId === undefined ? current.teamTrackingId : teamTrackingId,
          clientTrackingId: clientTrackingId === undefined ? current.clientTrackingId : clientTrackingId,
        };
        await saveForgeNoticeNumbersRecord(organizationId, next);
        await logForgeActivity(caller, organizationId, { action: "forge.automation.numbers", label: "Mudou os números dos avisos do Forge", resource: "Números dos avisos", resourceId: organizationId });
        const saved = await loadForgeNoticeNumbers(organizationId);
        const unavailable = [saved.teamTrackingId, saved.clientTrackingId].filter(
          (trackingId) => trackingId && !saved.numbers.find((number) => number.trackingId === trackingId)?.isConnected,
        );
        return { ...saved, ...(unavailable.length > 0 ? { warning: "Algum número escolhido está desconectado: enquanto isso, os avisos saem pelo número do funil do lead." } : {}) };
      }),
  );

  server.registerTool(
    "forge_set_default_contract_template",
    {
      description: "Escolhe o modelo de contrato usado quando o cliente aceita uma proposta sem modelo próprio (forge_list_contract_templates). null tira: o contrato nasce com a descrição da proposta.",
      inputSchema: { organizationId: z.string(), templateId: z.string().nullable() },
    },
    ({ organizationId, templateId }) =>
      runForgeTool(caller, async () => {
        await assertCanManageAutomation(organizationId);
        if (templateId) {
          const template = await prisma.forgeContractTemplate.findFirst({ where: { id: templateId, organizationId }, select: { id: true } });
          if (!template) throw new Error("Modelo de contrato não encontrado nesta empresa.");
        }
        await prisma.forgeSettings.upsert({
          where: { organizationId },
          update: { defaultContractTemplateId: templateId },
          create: { organizationId, defaultContractTemplateId: templateId },
        });
        await logForgeActivity(caller, organizationId, { action: "forge.automation.contract_template", label: "Mudou o modelo de contrato do aceite", resource: "Modelo do contrato", resourceId: templateId ?? organizationId });
        return { organizationId, defaultContractTemplateId: templateId };
      }),
  );
}
