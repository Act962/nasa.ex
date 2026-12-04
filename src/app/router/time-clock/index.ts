import { addManualPunch, listMemberPunches, voidPunch } from "./corrections";
import { monthReport } from "./report";
import { getMe, listMine, punch } from "./self";
import { deleteRule, listTeam, saveProfile, saveRule } from "./team";

// App Ponto (spec 0164).
export const timeClockRouter = {
  getMe,
  punch,
  listMine,
  listTeam,
  saveProfile,
  saveRule,
  deleteRule,
  listMemberPunches,
  addManualPunch,
  voidPunch,
  monthReport,
};
