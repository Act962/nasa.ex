"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { orpc } from "@/lib/orpc";

// Subitens do checklist (spec 0193, RF-27). O mesmo item aparece no card e na ficha do cliente: os dois releem.

export const useSubActionSteps = () => {
  const queryClient = useQueryClient();
  const options = {
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: orpc.action.get.key() }),
        queryClient.invalidateQueries({ queryKey: orpc.leads.clientPanel.get.key() }),
      ]),
    onError: (error: Error) => toast.error(error.message),
  };
  return {
    createStep: useMutation(orpc.action.steps.create.mutationOptions(options)),
    updateStep: useMutation(orpc.action.steps.update.mutationOptions(options)),
    deleteStep: useMutation(orpc.action.steps.delete.mutationOptions(options)),
  };
};
