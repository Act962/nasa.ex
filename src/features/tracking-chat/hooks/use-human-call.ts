import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { orpc } from "@/lib/orpc";

// Ligação do WhatsApp oficial atendida pela equipe no Chat (spec 0202).

export function useAnswerHumanCall() {
  return useMutation(orpc.chatCall.answer.mutationOptions());
}

export function useDeclineHumanCall() {
  return useMutation(orpc.chatCall.decline.mutationOptions());
}

export function useGiveUpHumanCall() {
  return useMutation(orpc.chatCall.giveUp.mutationOptions());
}

export function useHangUpHumanCall() {
  return useMutation(orpc.chatCall.hangUp.mutationOptions());
}

export function useCallRecordingUrl(messageId: string, enabled: boolean) {
  return useQuery({ ...orpc.chatCall.recordingUrl.queryOptions({ input: { messageId } }), enabled, staleTime: 10 * 60 * 1000 });
}

export function useCallingStatus(trackingId: string, enabled = true) {
  return useQuery({ ...orpc.chatCall.callingStatus.queryOptions({ input: { trackingId } }), enabled });
}

export function useEnableCalling() {
  const queryClient = useQueryClient();
  return useMutation(
    orpc.chatCall.enableCalling.mutationOptions({
      onSettled: () => queryClient.invalidateQueries({ queryKey: orpc.chatCall.callingStatus.key() }),
    }),
  );
}
