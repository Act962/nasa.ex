// Quem gerencia agendas da empresa: muda os responsáveis (que podem apagar agendamentos) e apaga qualquer agendamento.
export const AGENDA_MANAGER_ROLES: readonly string[] = ["owner", "admin", "moderador"];

export function isAgendaManagerRole(role: string | null | undefined): boolean {
  return !!role && AGENDA_MANAGER_ROLES.includes(role);
}
