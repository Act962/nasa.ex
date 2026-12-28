import { SidebarInset } from "@/components/ui/sidebar";
import { HeaderTracking } from "@/features/leads/components/header-tracking";
import { PlayDevicesPage } from "@/features/play/components/panel/play-devices-page";

export default function Page() {
  return (
    <SidebarInset className="min-h-full">
      <HeaderTracking title="Aparelhos · Órbita Play" isTitleHidden />
      <div className="px-4 pt-2 pb-8 md:px-6">
        <PlayDevicesPage />
      </div>
    </SidebarInset>
  );
}
