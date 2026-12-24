/**
 * HTTP cru da WhatsApp Business Cloud API (Meta).
 *
 * Este módulo expõe **apenas** funções `fetch` puras — nada de Prisma,
 * Pusher, ou regra de domínio. Espelha o padrão de `src/http/uazapi/`.
 *
 * ────────────────────────────────────────────────────────────────────────
 *  Arquitetura (ver `docs/whatsapp-oficial-overview.md`):
 *
 *    UI do chat  →  PORT WhatsAppChatProvider (Fase 2)
 *                    ├── UazapiProvider     → src/http/uazapi/*
 *                    └── OfficialProvider   → src/http/whats-oficial/*  ← AQUI
 *
 *  O esboço SOLID original (`abstract class WhastApp` + `Sender`) está
 *  validado conceitualmente, mas a **PORT real** vive em
 *  `src/features/tracking-chat/lib/providers/types.ts` (Fase 2), porque é
 *  regra de domínio — `src/http/` continua HTTP burro.
 * ────────────────────────────────────────────────────────────────────────
 */

export {
  graphFetch,
  graphFetchMultipart,
  graphFetchBinary,
} from "./client";

export { sendOfficialText } from "./send-text";
export { markOfficialMessageRead } from "./mark-message-read";
export { sendOfficialInteractive } from "./send-interactive";
export type { InteractiveOption, SendInteractiveInput } from "./send-interactive";
export { sendOfficialMedia } from "./send-media";
export { sendOfficialLocation } from "./send-location";
export { sendOfficialContact } from "./send-contact";

export { sendOfficialTemplate } from "./send-template";
export { sendMarketingMessage } from "./send-marketing-message";
export { getMessageTemplates } from "./get-message-templates";
export { createMessageTemplate } from "./create-message-template";
export { editMessageTemplate } from "./edit-message-template";
export { deleteMessageTemplate } from "./delete-message-template";
export { uploadResumableMedia } from "./upload-resumable-media";

export { uploadOfficialMedia } from "./upload-media";
export {
  getOfficialMediaUrl,
  downloadOfficialMedia,
  downloadInboundMedia,
} from "./get-media";

export {
  whatsAppOfficialWebhookSchema,
  parseWhatsAppOfficialWebhook,
  unwrapCapturedFixture,
} from "./webhook-schema";
export type {
  WhatsAppOfficialWebhook,
  WhatsAppOfficialInboundMessage,
  WhatsAppOfficialStatus,
  WhatsAppOfficialMetadata,
  WhatsAppOfficialContact,
} from "./webhook-schema";

export {
  isMetaSignatureValid,
  verifyWebhookChallenge,
} from "./verify-signature";

// Embedded Signup (Fase 7) — HTTP clients de onboarding/provisioning.
export { exchangeCodeForToken } from "./exchange-code-for-token";
export { subscribeApp } from "./subscribe-app";
export { registerPhone } from "./register-phone";
export { getPhoneNumbers } from "./get-phone-numbers";
export { getWaba } from "./get-waba";
export { requestSmbAppDataSync } from "./request-smb-app-data-sync";

// Analytics (Fase 10) — mensagens, conversas e custo.
export { getMessageAnalytics } from "./get-message-analytics";
export { getConversationAnalytics } from "./get-conversation-analytics";
export { getPricingAnalytics } from "./get-pricing-analytics";

export type {
  MetaApiError,
  SendMessageResponse,
  MediaUploadResponse,
  MediaUrlResponse,
  E164DigitsOnly,
  MediaId,
  Wamid,
  OutboundMediaKind,
  SendTextInput,
  SendMediaInput,
  SendLocationInput,
  SendContactInput,
  SendTemplateInput,
  SendMarketingMessageInput,
  MarketingMessageProductPolicy,
  UploadMediaInput,
  // Templates HSM (Fase 9)
  MessageTemplate,
  MessageTemplateStatus,
  MessageTemplateCategory,
  TemplateComponent,
  MessageTemplatesResponse,
  // Criação de templates (Campanhas — Fase 2)
  TemplateHeaderFormat,
  CreateTemplateButton,
  CreateTemplateComponent,
  CreateMessageTemplateRequest,
  CreateMessageTemplateResponse,
  EditMessageTemplateRequest,
  ResumableUploadSessionResponse,
  ResumableUploadFileResponse,
  // Embedded Signup (Fase 7)
  OAuthExchangeResponse,
  SubscribeAppResponse,
  RegisterPhoneResponse,
  PhoneNumberMetadata,
  PhoneNumbersListResponse,
  CodeVerificationStatus,
  QualityRating,
  WabaInfo,
  // Analytics (Fase 10)
  MessageAnalyticsGranularity,
  MessageAnalyticsDataPoint,
  MessageAnalyticsResponse,
  ConversationAnalyticsGranularity,
  ConversationCategory,
  ConversationType,
  ConversationDirection,
  ConversationAnalyticsDataPoint,
  ConversationAnalyticsResponse,
} from "./types";
export { debugToken } from "./debug-token";
export type { DebugTokenData, DebugTokenGranularScope } from "./debug-token";
export { addPhoneNumber } from "./add-phone-number";
export { requestVerificationCode } from "./request-verification-code";
export { verifyCode } from "./verify-code";
export { subscribeAppWebhook } from "./subscribe-app-webhook";
