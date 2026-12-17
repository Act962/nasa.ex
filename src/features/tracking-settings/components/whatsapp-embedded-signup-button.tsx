"use client";

import { useState } from "react";
import Script from "next/script";
import { ChevronDown, MessageSquare, Smartphone } from "lucide-react";
import { OrbitaSpinner } from "@/components/orbita-spinner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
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

  // Só o botão clicado mostra "Aguardando Meta…"; o outro fica parado (antes os dois mostravam).
  const [launchedMode, setLaunchedMode] = useState<"standard" | "coexistence">("standard");
  const [isNoticesOpen, setIsNoticesOpen] = useState(false);
  const busy = isLaunching || isCompleting;
  const busyLabel = isCompleting ? "Finalizando..." : "Aguardando Meta...";
  const launch = (mode: "standard" | "coexistence") => {
    setLaunchedMode(mode);
    launchSignup(mode);
  };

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
      <div className="rounded-xl border border-success/30 bg-success/5 p-4 space-y-3">
        <div className="flex items-start gap-3">
          <div className="rounded-lg bg-success/10 p-2 mt-0.5">
            <MessageSquare className="size-4 text-success" />
          </div>
          <div className="flex-1">
            <h4 className="text-sm font-semibold">Conectar o WhatsApp oficial</h4>
            <p className="text-xs text-muted-foreground mt-1">
              Faça login com sua conta Meta e a ÓRBITA recebe tudo sozinha, sem colar token.
            </p>
          </div>
        </div>

        {/* Coexistência primeiro: a maioria dos clientes já usa o número no app WhatsApp Business. */}
        <div className="rounded-lg border-2 border-primary/40 bg-background/60 p-3 space-y-2">
          <Badge variant="secondary" className="text-[10px]">
            Recomendado
          </Badge>
          <div className="flex items-start gap-2">
            <Smartphone className="size-4 text-muted-foreground mt-0.5" />
            <div className="flex-1">
              <p className="text-xs font-semibold">Já usa este número no app WhatsApp Business?</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                Comece por aqui. O número continua no celular e as conversas aparecem também na ÓRBITA.
              </p>
            </div>
          </div>
          <Collapsible open={isNoticesOpen} onOpenChange={setIsNoticesOpen}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CollapsibleTrigger asChild>
                <button type="button" className="flex items-center gap-1 text-xs text-primary hover:underline">
                  Ver o que muda no app
                  <ChevronDown className={`size-3.5 transition-transform ${isNoticesOpen ? "rotate-180" : ""}`} />
                </button>
              </CollapsibleTrigger>
              <Button size="sm" onClick={() => launch("coexistence")} disabled={busy}>
                {busy && launchedMode === "coexistence" && <OrbitaSpinner className="size-3.5 mr-1.5" />}
                {busy && launchedMode === "coexistence" ? busyLabel : "Conectar mantendo o app no celular"}
              </Button>
            </div>
            <CollapsibleContent>
              <ul className="text-xs text-muted-foreground mt-2 list-disc pl-4 space-y-0.5">
                {COEXISTENCE_NOTICES.map((notice) => (
                  <li key={notice}>{notice}</li>
                ))}
              </ul>
            </CollapsibleContent>
          </Collapsible>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <div className="min-w-0">
            <p className="text-xs font-semibold">Número novo ou que já está na API oficial</p>
            <p className="text-xs text-muted-foreground">O número sai do app do celular e funciona só pela ÓRBITA.</p>
          </div>
          <Button size="sm" variant="outline" onClick={() => launch("standard")} disabled={busy}>
            {busy && launchedMode === "standard" && <OrbitaSpinner className="size-3.5 mr-1.5" />}
            {busy && launchedMode === "standard" ? busyLabel : "Conectar via Meta"}
          </Button>
        </div>
      </div>
    </>
  );
}
