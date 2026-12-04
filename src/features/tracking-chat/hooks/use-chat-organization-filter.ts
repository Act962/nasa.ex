"use client";

import { authClient } from "@/lib/auth-client";
import { create } from "zustand";
import { persist } from "zustand/middleware";

// Empresas desmarcadas na visão "Todas as empresas" do chat (spec 0160, RF-1c), por pessoa: num
// computador compartilhado, quem entra depois não herda o filtro de quem saiu. Guarda as
// desmarcadas, e não as marcadas, para empresa nova entrar ligada sem a pessoa precisar marcar.

const NO_EXCLUDED_ORGANIZATIONS: string[] = [];

interface ChatOrganizationFilterStore {
  excludedByUserId: Record<string, string[]>;
  toggleOrganization: (userId: string, organizationId: string) => void;
  showAllOrganizations: (userId: string) => void;
}

const useChatOrganizationFilterStore = create<ChatOrganizationFilterStore>()(
  persist(
    (set) => ({
      excludedByUserId: {},
      toggleOrganization: (userId, organizationId) =>
        set(({ excludedByUserId }) => {
          const excludedOrganizationIds = excludedByUserId[userId] ?? [];
          return {
            excludedByUserId: {
              ...excludedByUserId,
              [userId]: excludedOrganizationIds.includes(organizationId)
                ? excludedOrganizationIds.filter((excludedId) => excludedId !== organizationId)
                : [...excludedOrganizationIds, organizationId],
            },
          };
        }),
      showAllOrganizations: (userId) =>
        set(({ excludedByUserId }) => ({ excludedByUserId: { ...excludedByUserId, [userId]: [] } })),
    }),
    { name: "tracking-chat:excluded-organizations-by-user" },
  ),
);

/** Marcar/desmarcar empresas da pessoa logada; sem sessão, não faz nada. */
export function useChatOrganizationFilterActions() {
  const userId = authClient.useSession().data?.user.id;
  const toggleOrganization = useChatOrganizationFilterStore((state) => state.toggleOrganization);
  const showAllOrganizations = useChatOrganizationFilterStore((state) => state.showAllOrganizations);
  return {
    toggleOrganization: (organizationId: string) => userId && toggleOrganization(userId, organizationId),
    showAllOrganizations: () => userId && showAllOrganizations(userId),
  };
}

/**
 * Desmarcadas que ainda são empresas da pessoa: id que saiu do escopo (perdeu acesso) não
 * conta, para o filtro não ficar "ativo" sem nada visível desmarcado.
 */
export function useExcludedChatOrganizationIds(availableOrganizationIds: string[]): string[] {
  const userId = authClient.useSession().data?.user.id;
  const excludedOrganizationIds = useChatOrganizationFilterStore((state) =>
    userId ? (state.excludedByUserId[userId] ?? NO_EXCLUDED_ORGANIZATIONS) : NO_EXCLUDED_ORGANIZATIONS,
  );
  return excludedOrganizationIds.filter((organizationId) => availableOrganizationIds.includes(organizationId));
}
