// Status do agendamento na tela de Agenda: rótulo curto e cor do resumo e dos blocos (spec 0184).

export const APPOINTMENT_STATUSES = ["PENDING", "CONFIRMED", "DONE", "CANCELLED", "NO_SHOW"] as const;
export type AppointmentStatusKey = (typeof APPOINTMENT_STATUSES)[number];

export const APPOINTMENT_STATUS_META: Record<
  AppointmentStatusKey,
  { label: string; summaryLabel: string; dotClass: string; badgeClass: string }
> = {
  PENDING: {
    label: "A confirmar",
    summaryLabel: "a confirmar",
    dotClass: "bg-warning",
    badgeClass: "bg-warning/15 text-warning",
  },
  CONFIRMED: {
    label: "Confirmado",
    summaryLabel: "confirmados",
    dotClass: "bg-info",
    badgeClass: "bg-info/15 text-info",
  },
  DONE: {
    label: "Concluído",
    summaryLabel: "concluídos",
    dotClass: "bg-success",
    badgeClass: "bg-success/15 text-success",
  },
  CANCELLED: {
    label: "Cancelado",
    summaryLabel: "cancelados",
    dotClass: "bg-destructive",
    badgeClass: "bg-destructive/15 text-destructive",
  },
  NO_SHOW: {
    label: "Faltou",
    summaryLabel: "faltas",
    dotClass: "bg-muted-foreground",
    badgeClass: "bg-muted text-muted-foreground",
  },
};

export function isAppointmentStatusKey(status: string): status is AppointmentStatusKey {
  return (APPOINTMENT_STATUSES as readonly string[]).includes(status);
}
