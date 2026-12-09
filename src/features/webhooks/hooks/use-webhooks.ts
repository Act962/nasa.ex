"use client";

import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { orpc } from "@/lib/orpc";
import type { WebhookEventType } from "../lib/events";

// Hooks do App Webhooks (spec 0176).

function useInvalidateWebhooks() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: orpc.webhooks.key() });
}

export function useWebhookEndpoints() {
  return useQuery(orpc.webhooks.listEndpoints.queryOptions());
}

export function useWebhookEndpoint(endpointId: string, enabled = true) {
  return useQuery({ ...orpc.webhooks.getEndpoint.queryOptions({ input: { endpointId } }), enabled });
}

export function useWebhookTrackingOptions(enabled = true) {
  return useQuery({ ...orpc.webhooks.listTrackingOptions.queryOptions(), enabled });
}

export function useWebhookSecret(endpointId: string, enabled: boolean) {
  return useQuery({ ...orpc.webhooks.revealSecret.queryOptions({ input: { endpointId } }), enabled });
}

export type WebhookDeliveryFilters = {
  outcome: "all" | "succeeded" | "failed";
  eventType: WebhookEventType | null;
  search: string;
};

export function useWebhookDeliveries(endpointId: string, filters: WebhookDeliveryFilters) {
  return useInfiniteQuery(
    orpc.webhooks.listDeliveries.infiniteOptions({
      input: (cursor: string | null) => ({ endpointId, ...filters, cursor }),
      initialPageParam: null,
      getNextPageParam: (lastPage) => lastPage.nextCursor,
    }),
  );
}

export function useWebhookDelivery(deliveryId: string | null) {
  return useQuery({
    ...orpc.webhooks.getDelivery.queryOptions({ input: { deliveryId: deliveryId ?? "" } }),
    enabled: Boolean(deliveryId),
  });
}

export function useCreateWebhookEndpoint() {
  const invalidate = useInvalidateWebhooks();
  return useMutation(orpc.webhooks.createEndpoint.mutationOptions({ onSuccess: invalidate }));
}

export function useUpdateWebhookEndpoint() {
  const invalidate = useInvalidateWebhooks();
  return useMutation(orpc.webhooks.updateEndpoint.mutationOptions({ onSuccess: invalidate }));
}

export function useRotateWebhookSecret() {
  const invalidate = useInvalidateWebhooks();
  return useMutation(orpc.webhooks.rotateSecret.mutationOptions({ onSuccess: invalidate }));
}

export function useDeleteWebhookEndpoint() {
  const invalidate = useInvalidateWebhooks();
  return useMutation(orpc.webhooks.deleteEndpoint.mutationOptions({ onSuccess: invalidate }));
}

export function useResendWebhookDelivery() {
  const invalidate = useInvalidateWebhooks();
  return useMutation(orpc.webhooks.resendDelivery.mutationOptions({ onSuccess: invalidate }));
}

export function useSendWebhookTestEvent() {
  const invalidate = useInvalidateWebhooks();
  return useMutation(orpc.webhooks.sendTestEvent.mutationOptions({ onSuccess: invalidate }));
}
