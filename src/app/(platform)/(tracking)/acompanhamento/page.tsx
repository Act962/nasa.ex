import { SidebarInset } from "@/components/ui/sidebar";
import { JourneyHome } from "@/features/leads/components/client-journey/journey-home";

export default function AcompanhamentoPage() {
  return (
    <SidebarInset className="min-h-full pb-8">
      <JourneyHome />
    </SidebarInset>
  );
}
