// Colunas da lista da Agenda que podem ser fixadas à esquerda (spec: lista editável da Agenda).
export const AGENDA_LIST_COLUMN_IDS = [
  "startsAt",
  "client",
  "phone",
  "email",
  "agenda",
  "specialist",
  "tracking",
  "tags",
  "procedures",
  "room",
  "type",
  "status",
  "notes",
] as const;

export const AGENDA_LIST_MAX_PINNED_COLUMNS = 3;

export type AgendaListColumnId = (typeof AGENDA_LIST_COLUMN_IDS)[number];
