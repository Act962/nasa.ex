import { getAppsInsights } from "./get-apps-insights";
import { getCrossSeries } from "./cross-series/get-cross-series";
import { generateReport } from "./generate-report";
import { getLeadCountByTracking } from "./get-lead-count-by-tracking";
import { getLeadsByAcquisitionChannel } from "./get-leads-by-acquisition-channel";
import { getLeadsByAttendant } from "./get-leads-by-attendant";
import { getLeadsByTags } from "./get-leads-by-tags";
import { getSoldThisMonth } from "./get-sold-this-month";
import { getTrackingDashboardReport } from "./get-tracking-dashboard-report";
import { getWonLeads } from "./get-won-leads";
import { getAttendanceScore } from "./get-attendance-score";
import { createShareInsights } from "./create-share-insights";
import { listInsightShares } from "./list-insight-shares";
import { publicOrganizationDashboard } from "./public-organization-dashboard";
import { deleteInsight } from "./delete-insight";
import { listLeadsAtInsights } from "./list-leads-at-insight";
import { listSentReminders } from "./list-sent-reminders";
import { listMyOrganizations } from "./list-my-organizations";
import { listInsightsMembers } from "./list-insights-members";
import { getActivitySummary } from "./get-activity-summary";
import { getActivityNow } from "./get-activity-now";
import { saveReport } from "./saved-reports/save-report";
import { listSavedReports } from "./saved-reports/list-saved-reports";
import { getSavedReport } from "./saved-reports/get-saved-report";
import { deleteSavedReport } from "./saved-reports/delete-saved-report";
import {
  listReportFolders,
  createReportFolder,
  renameReportFolder,
  deleteReportFolder,
  moveReportToFolder,
  getReportFolderEvolution,
  renameSavedReport,
} from "./saved-reports/report-folders";
import { getOrgLayout } from "./layout/get-org-layout";
import { saveOrgLayout } from "./layout/save-org-layout";
import { getAppMetric } from "./layout/get-app-metric";
import { getPinnedBlocksForApp } from "./layout/get-pinned-blocks-for-app";
import { getCrossInsights } from "./cross/get-cross-insights";
import { generateTileNarrative } from "./cross/generate-tile-narrative";
import { getWorkspacesReport } from "./reports/get-workspaces-report";
import { getTrackingsReport } from "./reports/get-trackings-report";
import { getAttendantsReport } from "./reports/get-attendants-report";
import { getMemberActivityReport } from "./reports/get-member-activity-report";
import { getMetaTrafficOverview } from "./reports/get-meta-traffic-overview";
import { getCampaignsEvolution } from "./reports/get-campaigns-evolution";
import { listLeadRescue } from "./lead-rescue/list";
import { listLeadsByAppMetric } from "./leads-by-metric/list";
import { getFunnel } from "./funnel/get";
import { getLeadOrigin } from "./lead-origin/get";
import { getTrackingPerformance } from "./tracking-performance/get";
import { getStatusConversion } from "./status-conversion/get";

export const insightsRouter = {
  getAppsInsights,
  getCrossSeries,
  generateReport,
  getTrackingDashboardReport,
  getLeadsByAcquisitionChannel,
  getLeadCountByTracking,
  getLeadsByAttendant,
  getLeadsByTags,
  getSoldThisMonth,
  getWonLeads,
  getAttendanceScore,
  createShareInsights,
  listInsightShares,
  publicOrganizationDashboard,
  deleteInsight,
  listLeadsAtInsights,
  listSentReminders,
  listMyOrganizations,
  listInsightsMembers,
  getActivitySummary,
  getActivityNow,
  saveReport,
  listSavedReports,
  getSavedReport,
  deleteSavedReport,
  listReportFolders,
  createReportFolder,
  renameReportFolder,
  deleteReportFolder,
  moveReportToFolder,
  getReportFolderEvolution,
  renameSavedReport,
  getOrgLayout,
  saveOrgLayout,
  getAppMetric,
  getPinnedBlocksForApp,
  getCrossInsights,
  generateTileNarrative,
  getWorkspacesReport,
  getTrackingsReport,
  getAttendantsReport,
  getMemberActivityReport,
  getMetaTrafficOverview,
  getCampaignsEvolution,
  listLeadRescue,
  listLeadsByAppMetric,
  getFunnel,
  getLeadOrigin,
  getTrackingPerformance,
  getStatusConversion,
};
