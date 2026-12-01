"use client";

import { parseAsStringLiteral, useQueryState } from "nuqs";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AdminAiCreditsPanel } from "./admin-ai-credits-panel";
import { AdminAiUsageDashboard } from "./ai-usage/admin-ai-usage-dashboard";

/** Página de IA do Admin: uso por empresa (spec 0155) e créditos das contas da plataforma (spec 0055), em abas. */

export const ADMIN_AI_TABS = ["uso", "creditos"] as const;
export type AdminAiTab = (typeof ADMIN_AI_TABS)[number];

export function AdminAiPage() {
  const [tab, setTab] = useQueryState("tab", parseAsStringLiteral(ADMIN_AI_TABS).withDefault("uso"));

  return (
    <Tabs value={tab} onValueChange={(nextTab) => setTab(nextTab as AdminAiTab)} className="mx-auto max-w-6xl gap-6">
      <TabsList>
        <TabsTrigger value="uso">Uso</TabsTrigger>
        <TabsTrigger value="creditos">Créditos</TabsTrigger>
      </TabsList>
      <TabsContent value="uso">
        <AdminAiUsageDashboard />
      </TabsContent>
      <TabsContent value="creditos">
        <AdminAiCreditsPanel />
      </TabsContent>
    </Tabs>
  );
}
