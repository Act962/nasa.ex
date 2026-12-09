import { WebhookEndpointDetail } from "@/features/webhooks/components/webhook-endpoint-detail";

export default async function WebhookEndpointPage({ params }: { params: Promise<{ endpointId: string }> }) {
  const { endpointId } = await params;
  return (
    <div className="w-full min-w-0 flex-1">
      <div className="container mx-auto max-w-7xl px-4 py-6">
        <WebhookEndpointDetail endpointId={endpointId} />
      </div>
    </div>
  );
}
