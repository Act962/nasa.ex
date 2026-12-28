// Texto único de recusa por permissão (spec 0201): servidor, MCP e navegador usam o mesmo, e o navegador reconhece por ele.
export const PERMISSION_DENIED_MESSAGE = "Você não tem autorização para executar esse recurso. Contate o gestor da sua empresa.";

export function isPermissionDeniedError(error: unknown): boolean {
  return error instanceof Error && error.message === PERMISSION_DENIED_MESSAGE;
}
