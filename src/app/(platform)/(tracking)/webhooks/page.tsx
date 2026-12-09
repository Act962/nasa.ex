import { WebhookEndpointList } from "@/features/webhooks/components/webhook-endpoint-list";

export default function WebhooksPage() {
  return (
    <div className="w-full min-w-0 flex-1">
      <div className="container mx-auto max-w-6xl px-4 py-6">
        <WebhookEndpointList />
      </div>
    </div>
  );
}
