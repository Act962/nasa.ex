import { SidebarInset } from "@/components/ui/sidebar";
import { HeaderTracking } from "@/features/leads/components/header-tracking";
import { TimeClockPage } from "@/features/time-clock/components/time-clock-page";

export default async function Page({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  return (
    <SidebarInset className="min-h-full">
      <HeaderTracking title="Ponto" isTitleHidden />
      <div className="px-4 pt-2 pb-8 md:px-6">
        <TimeClockPage initialTab={tab} />
      </div>
    </SidebarInset>
  );
}
