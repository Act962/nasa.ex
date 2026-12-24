"use client";

import { useSetAppointmentProcedures, useSetAppointmentRoom } from "../hooks/use-agenda-rooms";
import { ProcedurePicker, RoomPicker } from "./appointment-room-fields";

// Sala e procedimentos no detalhe do agendamento (spec 0192, RF-17, RF-19 e RF-20).

interface AppointmentRoomSectionProps {
  appointment: {
    id: string;
    startsAt: Date | string;
    endsAt: Date | string;
    status: string;
    roomId?: string | null;
    procedures?: { tag: { id: string } }[];
  };
}

export function AppointmentRoomSection({ appointment }: AppointmentRoomSectionProps) {
  const setRoom = useSetAppointmentRoom();
  const setProcedures = useSetAppointmentProcedures();
  const isLocked = appointment.status === "CANCELLED";

  return (
    <div className="mt-3 space-y-3 px-1">
      <RoomPicker
        value={appointment.roomId ?? null}
        onChange={(roomId) => setRoom.mutate({ appointmentId: appointment.id, roomId })}
        period={{ startsAt: new Date(appointment.startsAt), endsAt: new Date(appointment.endsAt) }}
        excludeAppointmentId={appointment.id}
        disabled={isLocked || setRoom.isPending}
      />
      <ProcedurePicker
        value={(appointment.procedures ?? []).map((procedure) => procedure.tag.id)}
        onChange={(procedureTagIds) => setProcedures.mutate({ appointmentId: appointment.id, procedureTagIds })}
        disabled={isLocked || setProcedures.isPending}
      />
    </div>
  );
}
