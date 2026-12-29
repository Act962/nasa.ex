"use client";

import { useState } from "react";
import { toast } from "sonner";
import { CopyIcon, ExternalLinkIcon, MonitorIcon, PlayIcon, SmartphoneIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useCreatePlayDevice, useUpdatePlayGame } from "../../hooks/use-play";
import { PLAY_DEVICE_TOKEN_PARAM, PLAY_TOTEM_PATH } from "../../lib/play-constants";
import { isOnlineModeOpen, isOnlinePlayGame, type PlayOnlineSettings } from "../../lib/play-settings";

// "Abrir jogo" no card de Meus jogos: separa o link aberto (celular de qualquer pessoa) do totem da empresa.

type OpenGamePopoverProps = {
  gameId: string;
  gameType: string;
  online: PlayOnlineSettings;
  hasRegistration: boolean;
};

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function OpenGamePopover({ gameId, gameType, online, hasRegistration }: OpenGamePopoverProps) {
  const [isOpen, setIsOpen] = useState(false);
  const updateGame = useUpdatePlayGame();
  const createDevice = useCreatePlayDevice();
  const canPlayOnline = isOnlinePlayGame(gameType);
  const isOnlineOpen = isOnlineModeOpen(online);
  const onlineLink = typeof window === "undefined" ? `/jogo/${gameId}` : `${window.location.origin}/jogo/${gameId}`;

  const copyOnlineLink = async () => {
    const isCopied = await copyText(onlineLink);
    if (isCopied) toast.success("Link copiado. Mande para quem vai jogar pelo celular.");
    else toast.message(onlineLink);
    setIsOpen(false);
  };

  const enableOnlineAndCopy = () =>
    updateGame.mutate(
      { gameId, extraSettings: { online: { ...online, isEnabled: true, endsAt: null } } },
      { onSuccess: copyOnlineLink, onError: (error) => toast.error(error.message) },
    );

  // O link do totem leva a chave do aparelho: cada uso vincula um aparelho novo (some em "Aparelhos" se desconectar).
  const linkDevice = (mode: "open" | "copy") => {
    // A aba abre já no clique: aberta depois da resposta do servidor, o navegador bloqueia como pop-up.
    const totemWindow = mode === "open" ? window.open("about:blank", "_blank") : null;
    if (totemWindow) totemWindow.opener = null;
    createDevice.mutate(
      { gameId, name: "Totem" },
      {
        onSuccess: async ({ token }) => {
          const totemLink = `${window.location.origin}${PLAY_TOTEM_PATH}/${gameId}?${PLAY_DEVICE_TOKEN_PARAM}=${token}`;
          setIsOpen(false);
          if (mode === "open") {
            if (totemWindow) totemWindow.location.href = totemLink;
            else window.location.assign(totemLink);
            return;
          }
          const isCopied = await copyText(totemLink);
          if (isCopied) toast.success("Aparelho vinculado e link copiado. Cole no navegador do totem.");
          else toast.message(totemLink);
        },
        onError: (error) => {
          totemWindow?.close();
          toast.error(error.message);
        },
      },
    );
  };

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger asChild>
        <Button size="sm" className="shrink-0 gap-1.5" onClick={(event) => event.stopPropagation()}>
          <PlayIcon className="size-3.5" /> Abrir jogo
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 space-y-4" onClick={(event) => event.stopPropagation()}>
        <div className="space-y-2">
          <p className="flex items-center gap-2 text-sm font-semibold">
            <SmartphoneIcon className="size-4" /> No celular de qualquer pessoa
          </p>
          {!canPlayOnline ? (
            <p className="text-xs text-muted-foreground">Este jogo é ao vivo: os jogadores entram pelo QR que aparece no telão do totem.</p>
          ) : isOnlineOpen ? (
            <>
              <p className="text-xs text-muted-foreground">Link aberto: quem receber joga pelo próprio celular.</p>
              <Button size="sm" variant="secondary" className="w-full gap-1.5" onClick={copyOnlineLink}>
                <CopyIcon className="size-3.5" /> Copiar link
              </Button>
            </>
          ) : hasRegistration ? (
            <>
              <p className="text-xs text-muted-foreground">O link aberto está desligado. Ligar deixa qualquer pessoa com o link jogar.</p>
              <Button size="sm" variant="secondary" className="w-full gap-1.5" onClick={enableOnlineAndCopy} disabled={updateGame.isPending}>
                <CopyIcon className="size-3.5" /> Ligar e copiar link
              </Button>
            </>
          ) : (
            <p className="text-xs text-muted-foreground">Precisa de cadastro antes de jogar. Ligue em &quot;Cadastro e regras&quot; dentro do jogo.</p>
          )}
        </div>
        <div className="space-y-2 border-t pt-3">
          <p className="flex items-center gap-2 text-sm font-semibold">
            <MonitorIcon className="size-4" /> Neste aparelho / totem
          </p>
          <p className="text-xs text-muted-foreground">Vincula o aparelho ao jogo. Abra no navegador do totem e use a tela cheia.</p>
          <div className="flex gap-2">
            <Button size="sm" variant="secondary" className="flex-1 gap-1.5" onClick={() => linkDevice("open")} disabled={createDevice.isPending}>
              <ExternalLinkIcon className="size-3.5" /> Abrir aqui
            </Button>
            <Button size="sm" variant="outline" className="flex-1 gap-1.5" onClick={() => linkDevice("copy")} disabled={createDevice.isPending}>
              <CopyIcon className="size-3.5" /> Copiar link
            </Button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
