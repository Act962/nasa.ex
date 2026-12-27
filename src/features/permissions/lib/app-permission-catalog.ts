// Catálogo único de apps/módulos da matriz de Permissões (Configurações →
// Permissões). Importável no cliente: sem dependência de servidor.

export type PermissionAction = "canView" | "canCreate" | "canEdit" | "canDelete" | "canApprove" | "canPay";
export type ExtendedPermissionAction = Extract<PermissionAction, "canApprove" | "canPay">;

export type AppPermissions = Record<PermissionAction, boolean>;

export type AppPermissionDefinition = {
  key: string;
  label: string;
  icon: string;
  // O que cada ação libera neste app — vira dica na matriz.
  actionHints?: Partial<Record<PermissionAction, string>>;
};

export const ALL_APPS: AppPermissionDefinition[] = [
  // Core
  { key: "tracking",              label: "Tracking / CRM",          icon: "🎯" },
  { key: "tracking-automacoes",   label: "Tracking (Automações)",   icon: "⚡" },
  {
    key: "etiquetas",
    label: "Etiquetas",
    icon: "🏷️",
    actionHints: {
      canView: "Sem efeito: quem usa o CRM ou o chat sempre vê e aplica as etiquetas que já existem",
      canCreate: "Criar etiquetas e grupos de etiquetas",
      canEdit: "Renomear, descrever, agrupar e juntar etiquetas",
      canDelete: "Arquivar e excluir etiquetas",
    },
  },
  { key: "contatos",              label: "Contatos",                icon: "👥" },
  {
    key: "lead-produtos",
    label: "Lead · Produtos/Serviços",
    icon: "🛍️",
    actionHints: {
      canView: "Ver a aba Produtos/Serviços nos Detalhes do lead",
      canEdit: "Enviar o valor negociado de pedidos do Catálogo online",
    },
  },
  { key: "formularios",           label: "Formulários",             icon: "📋" },
  // Comunicação
  { key: "chat",                  label: "Chat / Atendimento",      icon: "💬" },
  { key: "linnker",               label: "Linnker",                 icon: "🔗" },
  { key: "campanhas",             label: "Campanhas",               icon: "📣" },
  { key: "flowastro",             label: "FlowAstro",               icon: "🔀" },
  { key: "astro-chat",            label: "Astro Chat (site)",       icon: "🗨️" },
  { key: "trafego",               label: "trafeGO",                 icon: "📈" },
  {
    key: "webhooks",
    label: "Webhooks",
    icon: "🪝",
    actionHints: {
      canView: "Ver destinos e o histórico de entregas",
      canCreate: "Cadastrar destinos e enviar evento de teste",
      canEdit: "Alterar destinos, ver e trocar o segredo, reenviar entregas",
      canDelete: "Apagar destinos",
    },
  },
  // Propostas & Contratos
  { key: "forge",                 label: "Forge / Propostas",       icon: "📄" },
  { key: "forge-contracts",       label: "Contratos",               icon: "✍️" },
  // Agenda & Planejamento
  { key: "spacetime",             label: "SpaceTime / Agenda",      icon: "📅" },
  {
    key: "nasa-planner",
    label: "Planner",
    icon: "🗓️",
    actionHints: { canApprove: "Aprovar conteúdos e pedir ajustes", canEdit: "Programar, reprogramar e publicar" },
  },
  // Workspace
  { key: "workspace",             label: "Workspace",               icon: "🏢" },
  { key: "workspace-automacoes",  label: "Workspace (Automações)",  icon: "⚙️" },
  // Financeiro
  {
    key: "financeiro",
    label: "Financeiro",
    icon: "💰",
    actionHints: { canApprove: "Aprovar/recusar pagamentos", canPay: "Marcar pagamentos como pagos" },
  },
  // Vendas & Fidelidade
  {
    key: "catalogo-online",
    label: "Catálogo online (NERP)",
    icon: "🛒",
    actionHints: {
      canView: "Ver a integração NERP e os pedidos do catálogo",
      canEdit: "Conectar o NERP e configurar trackings, WhatsApp e Asaas",
      canDelete: "Desconectar a integração NERP",
    },
  },
  {
    key: "star-friends",
    label: "STAR FRIENDS",
    icon: "🌟",
    actionHints: {
      canView: "Ver o programa, saldos, participantes e histórico",
      canCreate: "Resgatar prêmios pelo consultor/chat e lançar stars",
      canEdit: "Instalar, configurar regras e editar a lista de troca",
      canDelete: "Retirar stars e cancelar resgates aprovados (estorno)",
      canApprove: "Aprovar, recusar e marcar como entregues os resgates pendentes",
    },
  },
  // Apps da loja
  {
    key: "nerp",
    label: "NERP · ERP",
    icon: "🧾",
    actionHints: {
      canView: "Ver produtos, estoque, vendas, clientes e dashboards do NERP",
      canCreate: "Cadastrar produtos, categorias, vendas e clientes no NERP",
      canEdit: "Editar dados do NERP (preços, estoque, configurações)",
      canDelete: "Excluir registros no NERP",
    },
  },
  {
    key: "comments",
    label: "Comments",
    icon: "💭",
    actionHints: {
      canView: "Ver automações, gatilhos e sorteios de comentários",
      canCreate: "Criar automações, palavras-chave e sorteios",
      canEdit: "Editar automações, integrações e notificações",
      canDelete: "Excluir automações e desconectar o Comments",
    },
  },
  {
    key: "nasa-pages",
    label: "NASA Pages",
    icon: "🌐",
    actionHints: {
      canView: "Ver páginas, versões e analytics",
      canCreate: "Criar, duplicar e publicar páginas",
      canEdit: "Editar páginas, domínios e subpáginas",
      canDelete: "Excluir páginas",
    },
  },
  {
    key: "astro",
    label: "Astro (copiloto)",
    icon: "🤖",
    actionHints: {
      canView: "Usar o chat do Astro dentro do Órbita",
      canEdit: "Alterar configurações e conhecimento do Astro",
      canDelete: "Excluir conversas e conhecimento do Astro",
    },
  },
  {
    key: "space-station",
    label: "Space Station",
    icon: "🛰️",
    actionHints: {
      canView: "Ver as estações e a página da empresa",
      canCreate: "Criar estação e pedir acesso",
      canEdit: "Editar estação, módulos e modo de acesso",
    },
  },
  {
    key: "orbita-station",
    label: "Órbita Station 3D",
    icon: "🪐",
    actionHints: {
      canView: "Entrar na estação 3D da empresa e ver os colegas",
      canEdit: "Trocar o modelo da estação e o nome das salas",
    },
  },
  // Gamificação
  { key: "stars",                 label: "Stars",                   icon: "⭐" },
  { key: "space-points",          label: "Space Points",            icon: "🏅" },
  // Análise & Navegação
  { key: "insights",              label: "Insights",                icon: "📊" },
  { key: "insights-layout",       label: "Insights · Layout",       icon: "🧩" },
  { key: "nasa-route",            label: "ÓRBITA Route",            icon: "🗺️" },
  // Infra
  { key: "integrations",          label: "Satélites",               icon: "🛰️" },
  { key: "explorer",              label: "ÓRBITA Explorer",         icon: "🚀" },
  { key: "nbox",                  label: "NBox",                    icon: "📦" },
  {
    key: "ponto",
    label: "Ponto",
    icon: "🕒",
    actionHints: {
      canView: "Marcar o próprio ponto e ver as próprias marcações",
      canEdit: "Ver a equipe, configurar diária e regras, corrigir marcações e ver o relatório com valores",
    },
  },
];

export const NASA_ROLES = ["owner", "admin", "member", "moderador"] as const;
export type NasaRole = (typeof NASA_ROLES)[number];

export const ROLE_LABELS: Record<string, string> = {
  owner: "Master",
  admin: "Adm",
  member: "Single",
  moderador: "Moderador",
};

export const ROLE_COLORS: Record<string, string> = {
  owner: "violet",
  admin: "blue",
  member: "slate",
  moderador: "orange",
};

export const DEFAULT_PERMISSIONS: Record<string, AppPermissions> = {
  owner:     { canView: true,  canCreate: true,  canEdit: true,  canDelete: true,  canApprove: true,  canPay: true  },
  admin:     { canView: true,  canCreate: true,  canEdit: true,  canDelete: false, canApprove: true,  canPay: true  },
  member:    { canView: true,  canCreate: true,  canEdit: false, canDelete: false, canApprove: false, canPay: false },
  moderador: { canView: true,  canCreate: true,  canEdit: true,  canDelete: false, canApprove: false, canPay: false },
};

// Ações além do CRUD, por app — só estes aparecem em "Ações especiais".
export const EXTENDED_ACTIONS_BY_APP: Record<string, ExtendedPermissionAction[]> = {
  financeiro: ["canApprove", "canPay"],
  "star-friends": ["canApprove"],
  "nasa-planner": ["canApprove"],
};

export const APPS_WITH_EXTENDED_ACTIONS = new Set<string>(Object.keys(EXTENDED_ACTIONS_BY_APP));

// Apps que já existiam sem nenhuma restrição por papel: começam liberados
// para todos, para o deploy não tirar acesso de ninguém. O Master restringe.
const PREVIOUSLY_UNRESTRICTED_APPS = new Set(["nerp", "comments", "nasa-pages", "astro", "space-station", "etiquetas"]);

// Apps novos que começam fechados para todos menos o Master: ele libera para a equipe quando quiser
// (Órbita Station 3D, spec 0119, D-4 — a liberação gradual por empresa substitui um feature flag).
const OWNER_ONLY_BY_DEFAULT_APPS = new Set(["orbita-station"]);

// Apps que mandam dados de leads para fora da plataforma: começam só com Master e Adm (spec 0176, RF-1).
const ADMIN_ONLY_BY_DEFAULT_APPS = new Set(["webhooks"]);

const NO_PERMISSIONS: AppPermissions = {
  canView: false,
  canCreate: false,
  canEdit: false,
  canDelete: false,
  canApprove: false,
  canPay: false,
};

const UNRESTRICTED_DEFAULT: AppPermissions = {
  canView: true,
  canCreate: true,
  canEdit: true,
  canDelete: true,
  canApprove: false,
  canPay: false,
};

export function getDefaultAppPermissions(role: string, appKey: string): AppPermissions {
  if (role === "owner") return { ...DEFAULT_PERMISSIONS.owner };
  if (PREVIOUSLY_UNRESTRICTED_APPS.has(appKey)) return { ...UNRESTRICTED_DEFAULT };
  if (OWNER_ONLY_BY_DEFAULT_APPS.has(appKey)) return { ...NO_PERMISSIONS };
  if (ADMIN_ONLY_BY_DEFAULT_APPS.has(appKey) && role !== "admin") return { ...NO_PERMISSIONS };
  return { ...(DEFAULT_PERMISSIONS[role] ?? DEFAULT_PERMISSIONS.member) };
}

export function resolveAppPermissions(
  role: string,
  appKey: string,
  override: AppPermissions | null,
): AppPermissions {
  if (role === "owner") return { ...DEFAULT_PERMISSIONS.owner };
  return override ?? getDefaultAppPermissions(role, appKey);
}
