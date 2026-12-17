import { orpc } from "@/lib/orpc";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

/**
 * Status real do número Meta (Fase 7.5). On-demand — chama
 * `GET /{waba_id}/phone_numbers` no servidor. Devolve `null` se a
 * instância não tem `provider=META_CLOUD` OU não tem WABA gravada.
 */
export const useMetaPhoneStatus = (trackingId: string, enabled = true) => {
  return useQuery({
    ...orpc.integrations.getMetaPhoneStatus.queryOptions({
      input: { trackingId },
    }),
    enabled,
  });
};

/** Tenta de novo trazer o histórico e a agenda do app do celular (coexistência, spec 0182). */
export const useRetryCoexistenceSync = (trackingId: string) => {
  const queryClient = useQueryClient();
  return useMutation(
    orpc.integrations.retryWhatsAppCoexistenceSync.mutationOptions({
      onSuccess: () => {
        queryClient.invalidateQueries({
          queryKey: orpc.integrations.getMetaPhoneStatus.queryKey({ input: { trackingId } }),
        });
      },
    }),
  );
};

/**
 * Hooks Fase 4 — Roadmap WhatsApp Oficial.
 *
 * Consome `integrations.getProviderSettings` (lê provider + credenciais
 * Meta mascaradas) e `integrations.setProviderSettings` (grava provider
 * e/ou credenciais cifradas). Sem segredo em claro no client.
 */

export const useWhatsAppProviderSettings = (trackingId: string) => {
  return useQuery(
    orpc.integrations.getProviderSettings.queryOptions({
      input: { trackingId },
    }),
  );
};

const useProviderSettingsQuery = (trackingId: string | undefined) =>
  useQuery({
    ...orpc.integrations.getProviderSettings.queryOptions({
      input: { trackingId: trackingId ?? "" },
    }),
    enabled: !!trackingId,
  });

/**
 * True quando o número do tracking usa a API Oficial (Meta Cloud). Enquanto
 * carrega, ou sem `trackingId`, devolve false.
 */
export const useIsOfficialWhatsApp = (trackingId: string | undefined) => {
  return useProviderSettingsQuery(trackingId).data?.provider === "META_CLOUD";
};

/**
 * Ações que só existem no número não oficial (editar, apagar, sincronizar,
 * importar). Só libera com o provider já conhecido: enquanto carrega, se a
 * consulta falhar ou se o funil não tem número (`null`), esconde, para não
 * mostrar botão que daria erro.
 */
export const useHasUazapiOnlyActions = (trackingId: string | undefined) => {
  const provider = useProviderSettingsQuery(trackingId).data?.provider;
  return !!provider && provider !== "META_CLOUD";
};

export const useUpdateWhatsAppProviderSettings = (trackingId: string) => {
  const queryClient = useQueryClient();

  return useMutation(
    orpc.integrations.setProviderSettings.mutationOptions({
      onSuccess: (result) => {
        if (result.changed) {
          toast.success("Configuração de provider atualizada.");
        }
        const subscriptionStatus =
          "webhookSubscription" in result
            ? result.webhookSubscription?.status
            : undefined;
        if (subscriptionStatus === "missing_business_account_id") {
          toast.warning(
            "Informe o WABA ID (Business Account ID): sem ele a Meta não envia mensagens recebidas ao ÓRBITA.",
          );
        } else if (subscriptionStatus === "failed") {
          toast.warning(
            "Credenciais salvas, mas a Meta recusou a inscrição do webhook na WABA. Mensagens recebidas não vão chegar até isso ser resolvido — confira o token e o WABA ID.",
          );
        }
        queryClient.invalidateQueries({
          queryKey: orpc.integrations.getProviderSettings.queryKey({
            input: { trackingId },
          }),
        });
        // Invalida `get` também pra Badge de provider aparecer no shell.
        queryClient.invalidateQueries({
          queryKey: orpc.integrations.get.queryKey({
            input: { trackingId },
          }),
        });
      },
      onError: (error) => {
        toast.error(
          error instanceof Error
            ? `Erro: ${error.message}`
            : "Erro ao atualizar configuração de provider",
        );
      },
    }),
  );
};
