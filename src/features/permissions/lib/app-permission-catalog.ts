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
    key: "play",
    label: "Órbita Play",
    icon: "🎡",
    actionHints: {
      canView: "Ver os jogos, o estoque de prêmios e quem ganhou",
      canCreate: "Criar jogos de prêmio",
      canEdit: "Editar visual, prêmios, senha do totem e vincular aparelhos",
      canDelete: "Excluir jogos",
    },
  },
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

// Master e Moderador podem tudo e gerenciam permissões (spec 0201, RF-1). Não recebem exceção.
export const FULL_ACCESS_ROLES: ReadonlySet<string> = new Set(["owner", "moderador"]);

export function isFullAccessRole(role: string | null | undefined): boolean {
  return !!role && FULL_ACCESS_ROLES.has(role);
}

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
  moderador: { canView: true,  canCreate: true,  canEdit: true,  canDelete: true,  canApprove: true,  canPay: true  },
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
// Tracking entra aqui na spec 0201 (Etapa 2): a tela não conferia a matriz, e Adm e Single moviam, editavam e
// excluíam leads como participantes do funil. Começar liberado evita tirar isso de alguém no deploy.
const PREVIOUSLY_UNRESTRICTED_APPS = new Set(["nerp", "comments", "nasa-pages", "astro", "space-station", "tracking", "workspace", "etiquetas"]);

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
  if (isFullAccessRole(role)) return { ...DEFAULT_PERMISSIONS.owner };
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
  if (isFullAccessRole(role)) return { ...DEFAULT_PERMISSIONS.owner };
  return override ?? getDefaultAppPermissions(role, appKey);
}

/**
 * "Pelo MCP: só consultar" (spec 0201, RF-6): linha em MemberAppPermission com esta chave e
 * criar/editar/excluir desligados. Sem a linha, a IA pode o que a pessoa pode.
 */
export const MCP_READ_ONLY_KEY = "mcp";

// ── Recursos dentro dos apps (spec 0201, Etapa 2) ────────────────────────────
// Chave `app:recurso`, nas mesmas tabelas de permissão. Sem exceção própria, o recurso segue o app.

export type AppResourceDefinition = {
  key: string;
  label: string;
  description: string;
  /** Ações que fazem sentido neste recurso; as outras ficam como no app. */
  actions: PermissionAction[];
  /**
   * A tela não conferia nada aqui antes da spec 0201: sem exceção configurada (no recurso ou no app), o recurso
   * começa liberado para Adm e Single, para ninguém perder acesso no deploy.
   */
  isOpenByDefault?: boolean;
};

export const RESOURCES_BY_APP: Record<string, AppResourceDefinition[]> = {
  tracking: [
    { key: "tracking:funis", label: "Funis", description: "Criar, renomear, configurar e arquivar funis", actions: ["canCreate", "canEdit", "canDelete"] },
    { key: "tracking:leads", label: "Leads", description: "Criar, importar, editar dados, anotar, etiquetar e encerrar leads", actions: ["canCreate", "canEdit"] },
    { key: "tracking:mover-lead", label: "Mover lead", description: "Arrastar o lead entre colunas e funis", actions: ["canEdit"] },
    { key: "tracking:excluir-lead", label: "Excluir e arquivar lead", description: "Mandar para a lixeira, arquivar e juntar leads duplicados", actions: ["canDelete"] },
    { key: "tracking:colunas", label: "Colunas", description: "Criar, renomear, reordenar e apagar colunas do funil", actions: ["canCreate", "canEdit", "canDelete"] },
    { key: "tracking:participantes", label: "Participantes do funil", description: "Pôr e tirar pessoas de um funil", actions: ["canEdit"] },
    { key: "tracking:exportar", label: "Exportar leads", description: "Baixar a planilha de leads", actions: ["canView"] },
  ],
  workspace: [
    { key: "workspace:workspaces", label: "Workspaces", description: "Criar, renomear, configurar e apagar workspaces e pastas", actions: ["canCreate", "canEdit", "canDelete"] },
    { key: "workspace:acoes", label: "Ações", description: "Criar e editar ações, checklist, anexos, responsáveis e tags da ação", actions: ["canCreate", "canEdit"] },
    { key: "workspace:mover-acao", label: "Mover ação", description: "Arrastar a ação entre colunas e workspaces", actions: ["canEdit"] },
    { key: "workspace:excluir-acao", label: "Excluir e arquivar ação", description: "Apagar e arquivar ações", actions: ["canDelete"] },
    { key: "workspace:colunas", label: "Colunas", description: "Criar, renomear, reordenar e apagar colunas", actions: ["canCreate", "canEdit", "canDelete"] },
    { key: "workspace:tags", label: "Tags", description: "Criar, renomear e apagar tags do workspace", actions: ["canCreate", "canEdit", "canDelete"] },
    { key: "workspace:membros", label: "Membros", description: "Pôr e tirar pessoas de um workspace", actions: ["canEdit"] },
    { key: "workspace:compartilhar", label: "Compartilhar", description: "Compartilhar ações com outras empresas e aceitar compartilhamentos", actions: ["canEdit"] },
  ],
  chat: [
    { key: "chat:responder", label: "Responder", description: "Enviar, editar e encaminhar mensagens nas conversas", actions: ["canCreate", "canEdit"], isOpenByDefault: true },
    { key: "chat:atender-ligacao", label: "Atender ligação", description: "Receber o toque e atender ligações do WhatsApp oficial no Órbita", actions: ["canCreate"], isOpenByDefault: true },
    { key: "chat:iniciar", label: "Iniciar conversa", description: "Abrir conversa nova por número ou importar conversas", actions: ["canCreate"], isOpenByDefault: true },
    { key: "chat:apagar-mensagem", label: "Apagar mensagem", description: "Apagar mensagem enviada", actions: ["canDelete"], isOpenByDefault: true },
    { key: "chat:respostas-rapidas", label: "Respostas rápidas", description: "Criar, editar e apagar respostas rápidas do funil", actions: ["canCreate", "canEdit", "canDelete"], isOpenByDefault: true },
    { key: "chat:encerrar", label: "Encerrar atendimento", description: "Encerrar o atendimento e mudar o estado da conversa", actions: ["canEdit"], isOpenByDefault: true },
    { key: "chat:exportar", label: "Exportar conversa", description: "Baixar o histórico da conversa", actions: ["canView"], isOpenByDefault: true },
  ],
  formularios: [
    { key: "formularios:formularios", label: "Formulários", description: "Criar, editar e apagar formulários", actions: ["canCreate", "canEdit", "canDelete"], isOpenByDefault: true },
    { key: "formularios:publicar", label: "Publicar", description: "Publicar, tirar do ar e mostrar no Space", actions: ["canEdit"], isOpenByDefault: true },
    { key: "formularios:respostas", label: "Respostas", description: "Preencher para um lead, corrigir, etiquetar e cancelar respostas", actions: ["canCreate", "canEdit", "canDelete"], isOpenByDefault: true },
  ],
};

export const ALL_RESOURCES: AppResourceDefinition[] = Object.values(RESOURCES_BY_APP).flat();
const RESOURCE_KEYS = new Set(ALL_RESOURCES.map((resource) => resource.key));

const OPEN_BY_DEFAULT_RESOURCES = new Set(ALL_RESOURCES.filter((resource) => resource.isOpenByDefault).map((resource) => resource.key));

/** Padrão do papel para um recurso sem nenhuma exceção (nem no recurso nem no app). */
export function getDefaultResourcePermissions(role: string, key: string): AppPermissions {
  if (OPEN_BY_DEFAULT_RESOURCES.has(key) && !isFullAccessRole(role)) return { ...UNRESTRICTED_DEFAULT };
  return getDefaultAppPermissions(role, appKeyOf(key));
}

export function isResourceKey(key: string): boolean {
  return RESOURCE_KEYS.has(key);
}

/** App dono da chave: `tracking:leads` → `tracking`; chave de app devolve ela mesma. */
export function appKeyOf(key: string): string {
  return key.split(":")[0];
}

/**
 * Ordem de resolução (RF-10): Master/Moderador sempre → exceção da pessoa no recurso → da pessoa no app →
 * do papel no recurso → do papel no app → padrão do papel para o app.
 * Pessoa sem o "Ver" do app não tem nenhum recurso dele; as escolhas por recurso ficam guardadas para quando ele voltar.
 */
export function resolvePermissionsWithResources(
  role: string,
  key: string,
  sources: { member: Record<string, AppPermissions>; role: Record<string, AppPermissions> },
): AppPermissions {
  if (isFullAccessRole(role)) return { ...DEFAULT_PERMISSIONS.owner };
  const appKey = appKeyOf(key);
  const isResource = key !== appKey;
  if (isResource && sources.member[appKey] && !sources.member[appKey].canView) return { ...NO_PERMISSIONS };
  const configured =
    (isResource ? sources.member[key] : undefined) ??
    sources.member[appKey] ??
    (isResource ? sources.role[key] : undefined) ??
    sources.role[appKey];
  return configured ? { ...configured } : getDefaultResourcePermissions(role, key);
}

/**
 * Ligar ou desligar só o "Ver" de um app não pode mudar os recursos que herdam dele: devolve os que precisam
 * ganhar linha própria com o que valem hoje. Vazio quando a mudança não é só no "Ver".
 */
export function resourcesToKeepOnViewChange(
  role: string,
  appKey: string,
  nextAppPermissions: AppPermissions,
  roleRows: Record<string, AppPermissions>,
): { key: string; permissions: AppPermissions }[] {
  const resources = RESOURCES_BY_APP[appKey] ?? [];
  const currentAppPermissions = resolvePermissionsWithResources(role, appKey, { member: {}, role: roleRows });
  const actions = Object.keys(nextAppPermissions) as PermissionAction[];
  const isOnlyViewChange = actions.every((action) => action === "canView" || nextAppPermissions[action] === currentAppPermissions[action]);
  if (resources.length === 0 || !isOnlyViewChange) return [];
  const nextRows = { ...roleRows, [appKey]: nextAppPermissions };
  return resources
    .map((resource) => ({ key: resource.key, permissions: resolvePermissionsWithResources(role, resource.key, { member: {}, role: roleRows }) }))
    .filter(({ key, permissions }) => {
      const nextPermissions = resolvePermissionsWithResources(role, key, { member: {}, role: nextRows });
      return actions.some((action) => permissions[action] !== nextPermissions[action]);
    });
}
