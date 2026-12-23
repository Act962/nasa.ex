import { SidebarInset } from "@/components/ui/sidebar";
import { ClientJourneyList } from "@/features/leads/components/client-journey-list";

export default function AcompanhamentoPage() {
  return (
    <SidebarInset className="min-h-full pb-8">
      <ClientJourneyList />
    </SidebarInset>
  );
}
