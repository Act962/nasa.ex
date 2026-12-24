import {
  CampanhasShell,
  CampanhasContent,
} from "@/features/campanhas/components/campanhas-shell";
import {
  NewTemplateView,
  type SourceTemplate,
} from "@/features/campanhas/components/templates/new-template-view";

type NewTemplatePageProps = {
  searchParams: Promise<{
    trackingId?: string;
    preset?: string;
    mode?: string;
    templateId?: string;
    templateName?: string;
  }>;
};

export default async function NewCampanhaTemplatePage({
  searchParams,
}: NewTemplatePageProps) {
  const { trackingId, preset, mode, templateId, templateName } = await searchParams;
  const source: SourceTemplate | undefined =
    (mode === "edit" || mode === "duplicate") && templateId && templateName
      ? { mode, templateId, templateName }
      : undefined;

  return (
    <CampanhasShell>
      <CampanhasContent>
        <NewTemplateView
          key={`${mode}-${templateId}`}
          trackingId={trackingId}
          presetId={preset}
          source={source}
        />
      </CampanhasContent>
    </CampanhasShell>
  );
}
