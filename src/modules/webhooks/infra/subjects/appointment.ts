import "server-only";
import prisma from "@/lib/prisma";
import { resolvePublicOrigin } from "@/lib/public-origin";
import type { WebhookSubjectLoader } from "../../ports";
import { leadSnapshotSelect, toLeadSnapshot } from "./lead";

// `data.appointment` (com a agenda e o profissional) + `data.lead` quando o agendamento tem lead.

const MINUTE_MS = 60_000;

export class AppointmentSubjectLoader implements WebhookSubjectLoader {
  readonly subject = "appointment" as const;

  async resolveScope(appointmentId: string) {
    const appointment = await prisma.appointment.findUnique({
      where: { id: appointmentId },
      select: { trackingId: true, lead: { select: { trackingId: true } }, agenda: { select: { organizationId: true, trackingId: true } } },
    });
    if (!appointment) return null;
    return {
      organizationId: appointment.agenda.organizationId,
      trackingId: appointment.lead?.trackingId ?? appointment.trackingId ?? appointment.agenda.trackingId,
    };
  }

  async load(appointmentId: string) {
    const appointment = await prisma.appointment.findUnique({
      where: { id: appointmentId },
      select: {
        id: true,
        title: true,
        notes: true,
        status: true,
        meetingType: true,
        startsAt: true,
        endsAt: true,
        cancelledBy: true,
        createdAt: true,
        updatedAt: true,
        trackingId: true,
        user: { select: { id: true, name: true, email: true } },
        lead: { select: leadSnapshotSelect },
        agenda: {
          select: {
            id: true,
            name: true,
            slug: true,
            specialty: true,
            unit: true,
            trackingId: true,
            organization: { select: { id: true, name: true, slug: true } },
          },
        },
      },
    });
    if (!appointment) return null;
    const { agenda, lead } = appointment;
    return {
      organization: { id: agenda.organization.id, name: agenda.organization.name },
      trackingId: lead?.tracking.id ?? appointment.trackingId ?? agenda.trackingId,
      data: {
        appointment: {
          id: appointment.id,
          title: appointment.title,
          notes: appointment.notes,
          status: appointment.status,
          meetingType: appointment.meetingType,
          startsAt: appointment.startsAt.toISOString(),
          endsAt: appointment.endsAt.toISOString(),
          durationMinutes: Math.round((appointment.endsAt.getTime() - appointment.startsAt.getTime()) / MINUTE_MS),
          timezone: "America/Sao_Paulo",
          cancelledBy: appointment.cancelledBy,
          createdAt: appointment.createdAt.toISOString(),
          updatedAt: appointment.updatedAt.toISOString(),
          professional: appointment.user,
          agenda: {
            id: agenda.id,
            name: agenda.name,
            specialty: agenda.specialty,
            unit: agenda.unit,
            bookingUrl: `${resolvePublicOrigin()}/agenda/${agenda.organization.slug}/${agenda.slug}`,
          },
        },
        lead: lead ? toLeadSnapshot(lead) : null,
      },
    };
  }
}
