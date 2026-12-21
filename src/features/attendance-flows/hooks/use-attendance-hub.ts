import { useQuery } from "@tanstack/react-query";
import { orpc } from "@/lib/orpc";

// Central do atendimento (spec 0186).

const HUB_REFRESH_MS = 60_000;

export const useAttendanceHubOverview = ({ enabled = true }: { enabled?: boolean } = {}) =>
  useQuery({ ...orpc.attendanceFlow.hubOverview.queryOptions(), refetchInterval: HUB_REFRESH_MS, enabled });

export const useLeadFollowUps = (scope: "upcoming" | "failed") =>
  useQuery(orpc.attendanceFlow.followUps.queryOptions({ input: { scope } }));
