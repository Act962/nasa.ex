import { useOrgRole } from "@/hooks/use-org-role";
import { authClient } from "@/lib/auth-client";

interface TrackingParticipantRole {
  userId: string;
  role: string;
}

/** Espelha `canManageTracking` do servidor, só para esconder botões: quem barra é o servidor. */
export function useCanManageTracking(participants: TrackingParticipantRole[] | undefined): boolean {
  const { isMaster, isAdmin, isModerador } = useOrgRole();
  const { data: session } = authClient.useSession();
  const ownRole = participants?.find((participant) => participant.userId === session?.user.id)?.role;

  return isMaster || isAdmin || isModerador || ownRole === "OWNER" || ownRole === "ADMIN";
}
