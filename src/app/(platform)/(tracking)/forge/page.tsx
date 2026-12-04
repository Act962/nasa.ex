import { ForgePage } from "@/features/forge/components/forge-page";
import { AppPinnedInsightsStrip } from "@/components/app-pinned-insights-strip";

export default async function Page({ searchParams }: { searchParams: Promise<{ tab?: string; quote?: string }> }) {
  // ?tab=quotes&quote=<id>: link da O.S. no Workspace de volta ao orçamento (spec 0162, RF-8).
  const { tab, quote } = await searchParams;
  return (
    <>
      <AppPinnedInsightsStrip appModule="forge" />
      <ForgePage initialTab={tab} initialQuoteId={quote} />
    </>
  );
}
