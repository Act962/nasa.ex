import { addManualPunch, listMemberPunches, voidPunch } from "./corrections";
import { laborRisks, markVacation } from "./labor-risks";
import { monthReport } from "./report";
import { clearShift, generateMonth, listMySchedule, listSchedule, memberHistory, saveShift } from "./schedule";
import { getMe, listMine, punch } from "./self";
import { deleteRule, listTeam, saveProfile, saveRule } from "./team";

// App Ponto (specs 0164, 0196 e 0197).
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
  listSchedule,
  saveShift,
  clearShift,
  generateMonth,
  listMySchedule,
  memberHistory,
  laborRisks,
  markVacation,
};
