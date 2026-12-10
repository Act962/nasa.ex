export const CHECKLIST_SEND_REQUESTED_EVENT =
  "checklist-broadcast/send.requested";

export interface ChecklistSendRequestedData {
  actionId: string;
  organizationId: string;
  trigger: "MANUAL" | "DAILY";
  /** Só no envio pelo botão: quem pediu é avisado se não sair. */
  requestedByUserId?: string;
}
