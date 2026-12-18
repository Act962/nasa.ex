"use client";

import { useEffect } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { AlertTriangle, Instagram } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { OrbitaSpinner } from "@/components/orbita-spinner";
import { Button } from "@/components/ui/button";
import { GUIDE_ANCHORS } from "@/features/astro-guides/lib/anchors";
import { useConnectSocialAccountWithMeta, useMetaInstagramAccounts } from "../hooks/use-social-accounts";

/**
 * Conectar o Instagram que a empresa já ligou na Meta (spec 0061, RF-7). Some quando não há
 * conta ou quando todas já estão conectadas.
 */
export function MetaConnectOption({
  organizationId,
  connectedExternalAccountIds = [],
  onConnected,
  className,
}: {
  organizationId?: string;
  connectedExternalAccountIds?: string[];
  onConnected?: (accountId: string) => void;
  className?: string;
}) {
  const { data, isLoading } = useMetaInstagramAccounts({ organizationId });
  const connectWithMeta = useConnectSocialAccountWithMeta();
  const availableAccounts = (data?.accounts ?? []).filter(
    (account) => !connectedExternalAccountIds.includes(account.igUserId),
  );

  const isUnifiedLoginReady = Boolean(data?.isUnifiedLoginReady);
  useUnifiedLoginResultToast();

  if (isLoading || (availableAccounts.length === 0 && !isUnifiedLoginReady)) return null;

  const connect = (metaPublishAccountId: string) =>
    connectWithMeta.mutate(
      { metaPublishAccountId, organizationId },
      {
        onSuccess: (result) => {
          onConnected?.(result.account.id);
          if (result.subscribed) {
            toast.success(`Conectado em @${result.account.handle ?? "sua conta"}.`);
          } else {
            toast.warning(`Conectado, mas a Meta não confirmou o recebimento: ${result.subscriptionError ?? "tente de novo"}.`);
          }
        },
        onError: (error) => toast.error(error.message),
      },
    );

  return (
    <div className={cn("space-y-2", className)}>
      {isUnifiedLoginReady && <UnifiedLoginButton organizationId={organizationId} />}
      {availableAccounts.length > 0 && (
        <p className="text-sm text-muted-foreground">Ou use o Instagram que esta empresa já conectou na Meta. Não precisa de token nem de configurar nada na Meta.</p>
      )}
      <div className="flex flex-wrap gap-2">
        {availableAccounts.map((account) => (
          <Button
            key={account.id}
            data-guide={GUIDE_ANCHORS.commentsConnectWithMeta.id}
            disabled={connectWithMeta.isPending}
            onClick={() => connect(account.id)}
            className="rounded-full"
          >
            {connectWithMeta.isPending ? (
              <OrbitaSpinner className="size-4" />
            ) : account.profilePictureUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={account.profilePictureUrl} alt="" className="size-5 rounded-full" />
            ) : (
              <Instagram className="size-4" />
            )}
            Usar @{account.username ?? account.igUserId}
          </Button>
        ))}
      </div>
      {!data?.isPlatformWebhookReady && (
        <p className="flex items-start gap-1.5 text-xs text-warning">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
          A plataforma ainda não recebe comentários pela Meta (webhook não configurado). A conexão fica salva e passa a responder assim que for configurado.
        </p>
      )}
    </div>
  );
}

/** Login unificado do app ÓRBITA HUB SOCIAL (spec 0184, RF-7): o cliente entra pelo Instagram ou pelo Facebook. */
function UnifiedLoginButton({ organizationId }: { organizationId?: string }) {
  const pathname = usePathname();
  const startParams = new URLSearchParams({ returnUrl: pathname });
  if (organizationId) startParams.set("organizationId", organizationId);

  return (
    <div className="space-y-1.5">
      <Button asChild className="rounded-full">
        <a href={`/api/oauth/instagram/start?${startParams.toString()}`}>
          <Instagram className="size-4" />
          Conectar Instagram
        </a>
      </Button>
      <p className="text-xs text-muted-foreground">Entre com o Instagram ou o Facebook e escolha a conta. Não precisa de página nem de token.</p>
    </div>
  );
}

/** A volta da Meta traz o resultado na URL: mostra o aviso uma vez e limpa os parâmetros. */
function useUnifiedLoginResultToast() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const connectedHandles = searchParams.get("instagram_connected");
  const errorMessage = searchParams.get("instagram_error");

  useEffect(() => {
    if (!connectedHandles && !errorMessage) return;
    if (connectedHandles) toast.success(`Instagram conectado: ${connectedHandles}.`, { id: "instagram-unified-connected" });
    if (errorMessage) toast.error(`Não deu para conectar o Instagram: ${errorMessage}`, { id: "instagram-unified-error" });
    const remainingParams = new URLSearchParams(searchParams.toString());
    remainingParams.delete("instagram_connected");
    remainingParams.delete("instagram_error");
    const query = remainingParams.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }, [connectedHandles, errorMessage, pathname, router, searchParams]);
}
