import { EndpointWizardPage } from "@/features/webhooks/components/endpoint-wizard";

export default async function EditWebhookEndpointPage({ params }: { params: Promise<{ endpointId: string }> }) {
  const { endpointId } = await params;
  return <EndpointWizardPage endpointId={endpointId} />;
}
