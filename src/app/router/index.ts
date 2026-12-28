import { chatCallRouter } from "./chat-call";
import { leadRoutes } from "./leads";
import { statusRoutes } from "./status";
import { trackingRoutes } from "./trackings";
import { tagsRouter } from "./tags";
import { tagGroupsRouter } from "./tag-groups";
import { reasonsRouter } from "./reasons";
import { orgRoutes } from "./org";
import { workflowRoutes } from "./workflow";
import { attendanceFlowRoutes } from "./attendance-flow";
import { webhooksRouter } from "./webhooks";
import { automationsHubRouter } from "./automations-hub";
import { workflowFolderRoutes } from "./workflow-folder";
import { messageRouter } from "./message";
import { conversationRouter } from "./conversation";
import { integrationsRouter } from "./integrations";
import { iaRouter } from "./ia";
import { insightsRouter } from "./insights";
import { agendaRouter } from "./agenda";
import { rodizioRouter } from "./rodizio";
import { widgetsRouter } from "./widgets";
import { workspaceRoutes } from "@/features/workspace/server/routes";
import { actionRoutes } from "@/features/actions/server/routes";

import { columnRoutes } from "./column";
import { platformIntegrationsRouter } from "./integrations-platform";
import { channelInsightsRouter } from "./channel-insights";
import { forgeRouter } from "./forge";
import { starsRouter } from "./stars";
import { nboxRouter } from "./nbox";
import { nasaPlannerRouter } from "./nasa-planner";
import { externalAiRouter } from "./external-ai";
import { nasaCommandRouter } from "./nasa-command";
import { permissionsRouter } from "./permissions";
import { activityRouter } from "./activity";
import { formRouter } from "./form";
import { formRecordsRouter } from "./form-records";
import { leadMembersRouter } from "./lead-members";
import { adminRouter } from "./admin";
import { userNotificationsRouter } from "./user-notifications";
import { userChatPreferencesRoutes } from "./user-chat-preferences";
import { alertsRouter } from "./alerts";
import { pushRouter } from "./push";
import { sidebarPrefsRouter } from "./sidebar-prefs";
import { spacePointRouter } from "./space-point";
import { userRouter } from "./user";
import { publicRouter } from "./public";
import { paymentRouter } from "./payment";
import { accountingRouter } from "./accounting";
import { orgProjectsRouter } from "./org-projects";
import { clientPortalRouter } from "./client-portal";
import { supportRouter } from "./support";
import { scriptsRouter } from "./scripts";
import { linnkerRouter } from "./linnker";
import { timeClockRouter } from "./time-clock";
import { playRouter } from "./play";
import { spaceStationRouter } from "./space-station";
import { orbitaStationRouter } from "./orbita-station";
import { worldEventsRouter } from "./world-events";
import { companySpaceRouter } from "./company-space";
import { profileCardRouter } from "./profile-card";
import { spaceHelpRouter } from "./space-help";
import { nasaRouteRouter } from "./nasa-route";
import { pagesRouter } from "./pages";
import { inviteLinksRouter } from "./invite-links";
import { workspaceWorkflowRoutes } from "./workspace-workflow";
import { reminderRouter } from "./reminder";
import { partnerRouter } from "./partner";
import { metaAdsRouter } from "./meta-ads";
import { metaMcpRouter } from "./meta-mcp";
import { astroRoutes } from "@/features/astro/server/routes";
import { nerpRouter } from "./nerp";
import { starFriendsRouter } from "./star-friends";
import { base } from "@/app/middlewares/base";
import { appRouterPermission, resourceRouterPermission } from "@/app/middlewares/app-router-permission";
import {
  ACTION_ROUTER_PERMISSIONS,
  COLUMN_ROUTER_PERMISSIONS,
  WORKSPACE_ROUTER_PERMISSIONS,
  CONVERSATION_ROUTER_PERMISSIONS,
  FORM_ROUTER_PERMISSIONS,
  MESSAGE_ROUTER_PERMISSIONS,
  RODIZIO_ROUTER_PERMISSIONS,
  SCRIPTS_ROUTER_PERMISSIONS,
  LEADS_ROUTER_PERMISSIONS,
  STATUS_ROUTER_PERMISSIONS,
  TRACKING_ROUTER_PERMISSIONS,
} from "@/features/permissions/lib/tracking-resource-permissions";
import { commentsRouter } from "./comments";
import { socialAccountsRouter } from "./social-accounts";
import { livekitRouter } from "./livekit";
import { stickersRouter } from "./stickers";
import { brandRouter } from "./brand";
import { trackingPresetsRouter } from "./tracking-presets";
import { agentsRouter } from "./agents";
import { inChatRouter } from "./in-chat";
import { workflowClipboardRouter } from "./workflow-clipboard";
import { astroBotRouter } from "./astro-bot";
import { astroCommanderRouter } from "./astro-commander";
import { astroChatRouter } from "./astro-chat";
import { trackingChatEmailRouter } from "./tracking-chat-email";
import { whatsappAnalyticsRouter } from "./whatsapp-analytics";
import { campanhasRouter } from "./campanhas";
import { trafegoRouter } from "./trafego";
import { seiRouter } from "./sei";

export const router = {
  tracking: base.use(resourceRouterPermission(TRACKING_ROUTER_PERMISSIONS)).router(trackingRoutes),
  status: base.use(resourceRouterPermission(STATUS_ROUTER_PERMISSIONS)).router(statusRoutes),
  column: base.use(resourceRouterPermission(COLUMN_ROUTER_PERMISSIONS)).router(columnRoutes),
  leads: base.use(resourceRouterPermission(LEADS_ROUTER_PERMISSIONS)).router(leadRoutes),
  // Consultar e aplicar etiqueta fica livre; a chave só vale para mexer no cadastro (spec 0195).
  tags: base
    .use(appRouterPermission("etiquetas", { skipPathSegments: ["listTags", "getTagByLead", "listTagsWithoutWidget", "getReferencedWorkflows", "getDuplicateTags"] }))
    .router(tagsRouter),
  tagGroups: base.use(appRouterPermission("etiquetas", { skipPathSegments: ["list"] })).router(tagGroupsRouter),
  trackingPresets: trackingPresetsRouter,
  agents: agentsRouter,
  /** Astro Bot via WhatsApp — config + binding por user. */
  astroBot: astroBotRouter,
  astroCommander: astroCommanderRouter,
  astroChat: astroChatRouter,
  trackingChatEmail: trackingChatEmailRouter,
  reasons: reasonsRouter,
  orgs: orgRoutes,
  workflow: workflowRoutes,
  attendanceFlow: attendanceFlowRoutes,
  automationsHub: automationsHubRouter,
  workflowFolder: workflowFolderRoutes,
  message: base.use(resourceRouterPermission(MESSAGE_ROUTER_PERMISSIONS)).router(messageRouter),
  conversation: base.use(resourceRouterPermission(CONVERSATION_ROUTER_PERMISSIONS)).router(conversationRouter),
  chatCall: chatCallRouter,
  integrations: integrationsRouter,
  ia: iaRouter,
  insights: insightsRouter,
  agenda: agendaRouter,
  rodizio: base.use(resourceRouterPermission(RODIZIO_ROUTER_PERMISSIONS)).router(rodizioRouter),
  widgets: widgetsRouter,
  workspace: base.use(resourceRouterPermission(WORKSPACE_ROUTER_PERMISSIONS)).router(workspaceRoutes),
  action: base.use(resourceRouterPermission(ACTION_ROUTER_PERMISSIONS)).router(actionRoutes),
  platformIntegrations: platformIntegrationsRouter,
  channelInsights: channelInsightsRouter,
  forge: forgeRouter,
  stars: starsRouter,
  nbox: nboxRouter,
  nasaPlanner: nasaPlannerRouter,
  externalAi: externalAiRouter,
  nasaCommand: nasaCommandRouter,
  permissions: permissionsRouter,
  activity: activityRouter,
  form: base.use(resourceRouterPermission(FORM_ROUTER_PERMISSIONS)).router(formRouter),
  formRecords: formRecordsRouter,
  leadMembers: leadMembersRouter,
  admin: adminRouter,
  userNotifications: userNotificationsRouter,
  userChatPreferences: userChatPreferencesRoutes,
  alerts: alertsRouter,
  push: pushRouter,
  sidebarPrefs: sidebarPrefsRouter,
  spacePoint: spacePointRouter,
  user: userRouter,
  public: publicRouter,
  payment: paymentRouter,
  accounting: accountingRouter,
  orgProjects: orgProjectsRouter,
  clientPortal: clientPortalRouter,
  support: supportRouter,
  scripts: base.use(resourceRouterPermission(SCRIPTS_ROUTER_PERMISSIONS)).router(scriptsRouter),
  linnker: linnkerRouter,
  /** App Ponto (spec 0164). */
  timeClock: timeClockRouter,
  play: playRouter,
  spaceStation: base.use(appRouterPermission("space-station")).router(spaceStationRouter),
  // Avatar é dado pessoal: fica fora da matriz (spec 0119, RF-4).
  orbitaStation: base.use(appRouterPermission("orbita-station", { skipPathSegments: ["avatar"] })).router(orbitaStationRouter),
  worldEvents: worldEventsRouter,
  companySpace: companySpaceRouter,
  profileCard: profileCardRouter,
  spaceHelp: spaceHelpRouter,
  nasaRoute: nasaRouteRouter,
  pages: base.use(appRouterPermission("nasa-pages", { skipPathSegments: ["registerVisit"] })).router(pagesRouter),
  inviteLinks: inviteLinksRouter,
  workspaceWorkflow: workspaceWorkflowRoutes,
  reminder: reminderRouter,
  partner: partnerRouter,
  metaAds: metaAdsRouter,
  metaMcp: metaMcpRouter,
  astro: base.use(appRouterPermission("astro")).router(astroRoutes),
  // Integração/conexão do NERP têm chave própria ("catalogo-online"); valor do pedido usa "lead-produtos".
  nerp: base
    .use(appRouterPermission("nerp", { skipPathSegments: ["catalogIntegration", "catalogOrders", "erpCarteira", "disconnect", "getConnectionStatus"] }))
    .router(nerpRouter),
  starFriends: starFriendsRouter,
  /** App COMMENTS — automações de Instagram nativas (spec 0024). */
  comments: base.use(appRouterPermission("comments")).router(commentsRouter),
  socialAccounts: socialAccountsRouter,
  livekit: livekitRouter,
  stickers: stickersRouter,
  brand: brandRouter,
  inChat: inChatRouter,
  /** Copy/paste/export/import de workflows entre trackings/orgs. */
  workflowClipboard: workflowClipboardRouter,
  /** Analytics do WhatsApp Oficial (Meta Cloud) — mensagens/conversas/custo. */
  whatsappAnalytics: whatsappAnalyticsRouter,
  /** Campanhas — disparos WhatsApp API Oficial (MM API). Ver docs/campanhas-overview.md. */
  campanhas: campanhasRouter,
  trafego: trafegoRouter,
  /** Integração com processos administrativos do SEI por lead. */
  sei: seiRouter,
  /** App Webhooks — eventos da empresa para n8n, Make e outros sistemas (spec 0175). */
  webhooks: base.use(appRouterPermission("webhooks")).router(webhooksRouter),
};
