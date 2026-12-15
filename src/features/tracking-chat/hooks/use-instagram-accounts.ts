"use client";

import { useSocialAccounts } from "@/features/social-accounts/hooks/use-social-accounts";

/** Contas do Instagram da empresa ativa, para o selo e o filtro do chat (spec 0179). */
export function useInstagramAccounts({ enabled = true }: { enabled?: boolean } = {}) {
  const query = useSocialAccounts({ enabled });
  const accounts = (query.data?.accounts ?? []).filter((account) => account.provider === "INSTAGRAM");
  return { accounts, hasManyAccounts: accounts.length > 1, isLoading: query.isLoading };
}
