"use client";

import Script from "next/script";
import { MessageSquare, Smartphone } from "lucide-react";
import { OrbitaSpinner } from "@/components/orbita-spinner";

import { Button } from "@/components/ui/button";
import { useEmbeddedSignup } from "../hooks/use-embedded-signup";

/**
 * Botão "Conectar via Meta" — Fase 7 do Roadmap WhatsApp Oficial.
 *
 * Gate: presença de `NEXT_PUBLIC_META_APP_ID` + `NEXT_PUBLIC_META_LOGIN_
 * CONFIG_ID`. Sem essas, o componente retorna `null` — em prod a feature
 * fica oculta até as envs serem setadas no deploy (estratégia documentada
 * na decisão #8 do plano Fase 7).
 *
 * SDK do Facebook é carregado via `next/script strategy="afterInteractive"`
 * (mesmo padrão de `tracking-scripts.tsx` pra Facebook Pixel). O FB.init
 * roda no `fbAsyncInit` definido em window pelo `Script onLoad`.
 */

const FB_SDK_URL = "https://connect.facebook.net/en_US/sdk.js";

/** O que muda no app do celular ao conectar em coexistência (spec 0182, RF-12). */
const COEXISTENCE_NOTICES = [
  "Grupos, ligações e catálogo continuam só no celular.",
  "Mensagens temporárias, de visualização única e listas de transmissão são desligadas no app.",
  "Os aparelhos conectados (WhatsApp Web e outros) são desconectados uma vez; o WhatsApp para Windows não funciona.",
  "Deixe o app aberto no celular enquanto as conversas são trazidas para o ÓRBITA.",
];

export function WhatsAppEmbeddedSignupButton({
  trackingId,
  onSuccess,
}: {
  trackingId: string;
  onSuccess?: () => void;
}) {
  const appId = process.env.NEXT_PUBLIC_META_APP_ID;
  const configId = process.env.NEXT_PUBLIC_META_LOGIN_CONFIG_ID;

  if (!appId || !configId) {
    // Gate por envs (decisão #8 do plano). Sem ambas, esconde a UI.
    return null;
  }

  return (
    <EmbeddedSignupReady
      trackingId={trackingId}
      appId={appId}
      configId={configId}
      onSuccess={onSuccess}
    />
  );
}

function EmbeddedSignupReady({
  trackingId,
  appId,
  configId,
  onSuccess,
}: {
  trackingId: string;
  appId: string;
  configId: string;
  onSuccess?: () => void;
}) {
  const { launchSignup, isLaunching, isCompleting } = useEmbeddedSignup({
    trackingId,
    appId,
    configId,
    onSuccess,
  });

  const busy = isLaunching || isCompleting;
  const busyLabel = isCompleting ? "Finalizando..." : "Aguardando Meta...";

  return (
    <>
      <Script
        id="fb-sdk"
        strategy="afterInteractive"
        src={FB_SDK_URL}
        async
        defer
        crossOrigin="anonymous"
      />
      <div className="rounded-xl border border-success/30 bg-success/5 p-4 space-y-2.5">
        <div className="flex items-start gap-3">
          <div className="rounded-lg bg-success/10 p-2 mt-0.5">
            <MessageSquare className="size-4 text-success" />
          </div>
          <div className="flex-1">
            <h4 className="text-sm font-semibold">Conectar via Meta</h4>
            <p className="text-xs text-muted-foreground mt-1">
              Fluxo oficial: faça login com sua conta Meta, escolha a WABA
              e o número, e a ÓRBITA recebe as credenciais automaticamente
              (sem colar token manualmente).
            </p>
          </div>
        </div>
        <div className="flex justify-end">
          <Button size="sm" onClick={() => launchSignup("standard")} disabled={busy}>
            {busy && <OrbitaSpinner className="size-3.5 mr-1.5" />}
            {busy ? busyLabel : "Conectar via Meta"}
          </Button>
        </div>
        <div className="rounded-lg border border-border/50 bg-background/60 p-3 space-y-2">
          <div className="flex items-start gap-2">
            <Smartphone className="size-4 text-muted-foreground mt-0.5" />
            <div className="flex-1">
              <p className="text-xs font-semibold">Já usa este número no app WhatsApp Business?</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                Conecte sem tirar o número do celular: as conversas aparecem no ÓRBITA e você continua respondendo
                pelo app. Ao conectar:
              </p>
              <ul className="text-xs text-muted-foreground mt-1 list-disc pl-4 space-y-0.5">
                {COEXISTENCE_NOTICES.map((notice) => (
                  <li key={notice}>{notice}</li>
                ))}
              </ul>
            </div>
          </div>
          <div className="flex justify-end">
            <Button size="sm" variant="outline" onClick={() => launchSignup("coexistence")} disabled={busy}>
              Conectar mantendo o app no celular
            </Button>
          </div>
        </div>
      </div>
    </>
  );
}
