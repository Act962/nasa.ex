import {
  CampanhasShell,
  CampanhasContent,
} from "@/features/campanhas/components/campanhas-shell";
import { ContactsView } from "@/features/campanhas/components/contacts-view";

export default function CampanhasContatosPage() {
  return (
    <CampanhasShell>
      <CampanhasContent>
        <ContactsView />
      </CampanhasContent>
    </CampanhasShell>
  );
}
