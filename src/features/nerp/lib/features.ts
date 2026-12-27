// Funcionalidades do NERP que a empresa escolhe trazer para o ÓRBITA (spec 0199).

export const NERP_FEATURE_KEYS = ["products", "stocks", "customers", "sales", "catalog", "ranking", "dashboard"] as const;
export type NerpFeatureKey = (typeof NERP_FEATURE_KEYS)[number];

export type NerpFeatureDef = {
  key: NerpFeatureKey;
  label: string;
  description: string;
  /** Liga junto (RF-2). */
  requires?: NerpFeatureKey[];
};

export const NERP_FEATURES: readonly NerpFeatureDef[] = [
  { key: "products", label: "Produtos e categorias", description: "Cadastro de produtos, preços e categorias." },
  { key: "stocks", label: "Estoque", description: "Entradas, saídas e saldo dos produtos.", requires: ["products"] },
  { key: "customers", label: "Clientes", description: "Clientes do NERP e importação da carteira do ERP." },
  { key: "sales", label: "Vendas", description: "Pedidos de venda e aprovação dos setores.", requires: ["products"] },
  { key: "catalog", label: "Catálogo online", description: "Loja online, pedidos e integração com o funil.", requires: ["products"] },
  { key: "ranking", label: "Ranking de equipes", description: "Metas e ranking de vendas por equipe." },
  { key: "dashboard", label: "Dashboard", description: "Números de vendas e estoque do NERP." },
];

const FEATURE_KEY_SET: ReadonlySet<string> = new Set(NERP_FEATURE_KEYS);

/** Completa as dependências e tira valores desconhecidos (RF-2, CB-5). */
export function withNerpFeatureDependencies(keys: readonly string[]): NerpFeatureKey[] {
  const selected = new Set(keys.filter((key): key is NerpFeatureKey => FEATURE_KEY_SET.has(key)));
  for (const feature of NERP_FEATURES) {
    if (selected.has(feature.key)) for (const required of feature.requires ?? []) selected.add(required);
  }
  return NERP_FEATURE_KEYS.filter((key) => selected.has(key));
}

/** Lê a escolha guardada. Ausente ou vazia = tudo ligado (RF-9). */
export function readEnabledNerpFeatures(raw: unknown): NerpFeatureKey[] {
  if (!Array.isArray(raw)) return [...NERP_FEATURE_KEYS];
  const keys = withNerpFeatureDependencies(raw.filter((value): value is string => typeof value === "string"));
  return keys.length > 0 ? keys : [...NERP_FEATURE_KEYS];
}

export function isNerpFeatureEnabled(enabled: readonly NerpFeatureKey[], key: NerpFeatureKey): boolean {
  return enabled.includes(key);
}

/** Tela do menu do NERP → funcionalidade. Telas fora daqui aparecem sempre. */
export const NERP_ROUTE_FEATURES: Readonly<Record<string, NerpFeatureKey>> = {
  "/nerp/dashboard": "dashboard",
  "/nerp/products": "products",
  "/nerp/categories": "products",
  "/nerp/catalog-settings": "catalog",
  "/nerp/stocks": "stocks",
  "/nerp/customer": "customers",
  "/nerp/sales": "sales",
  "/nerp/ranking": "ranking",
};

export function nerpFeatureForPath(pathname: string): NerpFeatureKey | null {
  const match = Object.keys(NERP_ROUTE_FEATURES).find((href) => pathname === href || pathname.startsWith(`${href}/`));
  return match ? NERP_ROUTE_FEATURES[match] : null;
}

export function nerpFeatureLabel(key: NerpFeatureKey): string {
  return NERP_FEATURES.find((feature) => feature.key === key)?.label ?? key;
}
