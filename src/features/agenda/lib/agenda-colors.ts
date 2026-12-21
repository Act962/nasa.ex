// Cor de cada agenda pela posição na lista: a mesma na lateral, na grade e no mês.

export const AGENDA_PALETTE = [
  "#7c3aed",
  "#0ea5e9",
  "#10b981",
  "#f59e0b",
  "#ef4444",
  "#ec4899",
  "#84cc16",
  "#6366f1",
  "#f97316",
  "#14b8a6",
  "#a16207",
  "#64748b",
];

export function buildAgendaColorMap(agendas: { id: string }[]): Record<string, string> {
  return Object.fromEntries(
    agendas.map((agenda, index) => [agenda.id, AGENDA_PALETTE[index % AGENDA_PALETTE.length]!]),
  );
}
