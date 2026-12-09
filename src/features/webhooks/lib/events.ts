// Catálogo e regras que a tela usa. A fonte é o domínio do módulo `webhooks` (sem imports, seguro no navegador).
export {
  WEBHOOK_EVENT_TYPES,
  WEBHOOK_EVENTS,
  WEBHOOK_SIGNATURE_HEADER,
  groupWebhookEventsByModule,
  isWebhookEventType,
  type WebhookEventDefinition,
  type WebhookEventType,
} from "@/modules/webhooks/domain/event-catalog";
export { WEBHOOK_MAX_CONSECUTIVE_FAILURES, WEBHOOK_RETRY_DELAYS } from "@/modules/webhooks/domain/delivery-policy";
