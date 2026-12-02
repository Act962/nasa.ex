import { getCurrentCompany } from "./get-current-company";
import { listMembers } from "./list-members";
import { listMembersDetailed } from "./list-members-detailed";
import { getOrgBrand } from "./get-brand";
import { updateOrgBrand } from "./update-brand";
import { getCompanyProfile } from "./get-company-profile";
import { updateCompanyProfile } from "./update-company-profile";
import { updateMemberCargo } from "./update-member-cargo";
import { updateMemberPhone } from "./update-member-phone";
import { updateCompanyDetails } from "./update-company-details";
import { enableCalendarShare } from "./enable-calendar-share";
import { disableCalendarShare } from "./disable-calendar-share";
import { rotateCalendarShareToken } from "./rotate-calendar-share-token";
import { getCalendarShareStatus } from "./get-calendar-share-status";
import { setOrgSlug } from "./set-slug";

export const orgRoutes = {
  listMembers,
  listMembersDetailed,
  getCurrentCompany,
  getBrand: getOrgBrand,
  updateBrand: updateOrgBrand,
  getCompanyProfile,
  updateCompanyProfile,
  updateMemberCargo,
  updateMemberPhone,
  updateCompanyDetails,
  // Slug público da organização (1× setup pra orgs antigas)
  setSlug: setOrgSlug,
  // Compartilhamento público do Calendário Workspace
  enableCalendarShare,
  disableCalendarShare,
  rotateCalendarShareToken,
  getCalendarShareStatus,
};
