import { useMutation, useQueryClient } from "@tanstack/react-query";
import { orpc } from "@/lib/orpc";

export const useTranscribeActionAudio = () => useMutation(orpc.action.transcribeAudio.mutationOptions());

export const useAddActionAttachment = (actionId: string) => {
  const queryClient = useQueryClient();
  return useMutation(
    orpc.action.addAttachment.mutationOptions({
      onSuccess: () => queryClient.invalidateQueries(orpc.action.get.queryOptions({ input: { actionId } })),
    }),
  );
};

export const useAppendActionDescription = (actionId: string) => {
  const queryClient = useQueryClient();
  return useMutation(
    orpc.action.appendDescription.mutationOptions({
      onSuccess: () => queryClient.invalidateQueries(orpc.action.get.queryOptions({ input: { actionId } })),
    }),
  );
};
