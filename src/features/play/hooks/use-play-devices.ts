"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { orpc } from "@/lib/orpc";

// Aparelhos da empresa (spec 0208).

const useInvalidateDevices = () => {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: orpc.play.key() });
};

export const usePlayDevices = () => useQuery(orpc.play.listDevices.queryOptions());

export const useCreatePlayOrgDevice = () => {
  const invalidate = useInvalidateDevices();
  return useMutation(orpc.play.createOrgDevice.mutationOptions({ onSuccess: invalidate }));
};

export const useUpdatePlayDevice = () => {
  const invalidate = useInvalidateDevices();
  return useMutation(orpc.play.updateDevice.mutationOptions({ onSuccess: invalidate }));
};

export const useSetPlayDevicePin = () => {
  const invalidate = useInvalidateDevices();
  return useMutation(orpc.play.setDevicePin.mutationOptions({ onSuccess: invalidate }));
};
