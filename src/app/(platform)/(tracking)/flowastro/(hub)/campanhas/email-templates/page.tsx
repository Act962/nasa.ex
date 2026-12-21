import {
  CampanhasShell,
  CampanhasContent,
} from "@/features/campanhas/components/campanhas-shell";
import { EmailTemplatesView } from "@/features/campanhas/components/email/email-templates-view";

export default function CampanhasEmailTemplatesPage() {
  return (
    <CampanhasShell>
      <CampanhasContent>
        <EmailTemplatesView />
      </CampanhasContent>
    </CampanhasShell>
  );
}
