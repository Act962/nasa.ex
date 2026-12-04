import { orpc } from "@/lib/orpc";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";

const SCOPE_STALE_MS = 5 * 60_000;

/** Funis e empresas da visão "Todas as empresas" do chat (spec 0160). */
export function useUnifiedChatScope() {
  const query = useQuery({
    ...orpc.conversation.unifiedScope.queryOptions(),
    staleTime: SCOPE_STALE_MS,
  });
  const trackings = useMemo(() => query.data?.trackings ?? [], [query.data]);
  const trackingById = useMemo(
    () => new Map(trackings.map((tracking) => [tracking.id, tracking])),
    [trackings],
  );
  // Empresas da visão, na ordem da lista de funis (por nome), para o filtro do seletor.
  const organizations = useMemo(
    () => [...new Map(trackings.map((tracking) => [tracking.organization.id, tracking.organization])).values()],
    [trackings],
  );
  return {
    trackings,
    trackingById,
    organizations,
    // A opção só aparece para quem acompanha 2+ empresas (RF-1).
    isAvailable: (query.data?.organizationCount ?? 0) >= 2,
    isLoading: query.isLoading,
  };
}
