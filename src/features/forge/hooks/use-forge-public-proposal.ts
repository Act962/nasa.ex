"use client";

import { orpc } from "@/lib/orpc";
import { useMutation } from "@tanstack/react-query";

/** Recusa da proposta pelo cliente, na página pública (spec 0159, RF-7). Sem cache para invalidar: a página é pública. */
export function useRejectPublicProposal() {
  return useMutation(orpc.forge.proposals.reject.mutationOptions());
}
