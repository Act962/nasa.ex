import { Suspense } from "react";
import { HubAttendance } from "@/features/attendance-flows/components/hub/hub-attendance";

export default function FlowAstroAttendancePage() {
  return (
    <Suspense fallback={null}>
      <HubAttendance />
    </Suspense>
  );
}
