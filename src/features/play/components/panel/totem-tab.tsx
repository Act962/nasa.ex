"use client";

import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { QRCodeSVG } from "qrcode.react";
import { CopyIcon, KeyRoundIcon, LinkIcon, MonitorSmartphoneIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useCreatePlayDevice, useRevokePlayDevice, useRotatePlayDeviceLink, useSetPlayAdminPin } from "../../hooks/use-play";
import { PLAY_DEVICE_TOKEN_PARAM, PLAY_TOTEM_PATH } from "../../lib/play-constants";

// Senha do admin e aparelhos vinculados (spec 0204, RF-6, RF-7, RS-2).

type Device = { id: string; name: string; revokedAt: Date | null; lastSeenAt: Date | null; createdAt: Date; gamesCount: number; isCurrentGame: boolean; mode: "CURRENT_GAME" | "MENU" };

export function TotemTab({ gameId, isQuiz = false, isLive = false, hasAdminPin, devices }: { gameId: string; isQuiz?: boolean; isLive?: boolean; hasAdminPin: boolean; devices: Device[] }) {
  const setPin = useSetPlayAdminPin();
  const createDevice = useCreatePlayDevice();
  const revokeDevice = useRevokePlayDevice();
  const rotateDeviceLink = useRotatePlayDeviceLink();

  // O link antigo não é guardado: copiar gera uma chave nova e o link anterior para de funcionar.
  const handleCopyDeviceLink = (deviceId: string, deviceName: string, isMultiGame: boolean) => {
    if (!window.confirm(`Gerar um link novo para "${deviceName}"? O link anterior para de funcionar e o totem precisa abrir o novo uma vez.`)) return;
    rotateDeviceLink.mutate(
      { deviceId },
      {
        onSuccess: async ({ token }) => {
          // Aparelho com vários jogos abre a tela do aparelho; com um jogo só, o próprio jogo (spec 0208).
          const link = isMultiGame
            ? `${window.location.origin}${PLAY_TOTEM_PATH}/aparelho?${PLAY_DEVICE_TOKEN_PARAM}=${token}`
            : `${window.location.origin}${PLAY_TOTEM_PATH}/${gameId}?${PLAY_DEVICE_TOKEN_PARAM}=${token}`;
          try {
            await navigator.clipboard.writeText(link);
            toast.success("Link novo copiado. Abra no totem para continuar jogando.");
          } catch {
            setNewLink(link);
          }
        },
        onError: (error) => toast.error(error.message),
      },
    );
  };
  const [pin, setPinValue] = useState("");
  const [deviceName, setDeviceName] = useState("Totem 1");
  const [newLink, setNewLink] = useState<string | null>(null);

  const handleSavePin = () =>
    setPin.mutate(
      { gameId, pin },
      {
        onSuccess: () => {
          setPinValue("");
          toast.success("Senha do totem salva");
        },
        onError: (error) => toast.error(error.message),
      },
    );

  // O link carrega a chave do aparelho e só existe na hora do vínculo: copiar já vincula um aparelho novo.
  const handleCreateDevice = ({ shouldCopyLink }: { shouldCopyLink: boolean }) =>
    createDevice.mutate(
      { gameId, name: deviceName.trim() || "Totem" },
      {
        onSuccess: async ({ token }) => {
          const link = `${window.location.origin}${PLAY_TOTEM_PATH}/${gameId}?${PLAY_DEVICE_TOKEN_PARAM}=${token}`;
          if (!shouldCopyLink) return setNewLink(link);
          try {
            await navigator.clipboard.writeText(link);
            toast.success("Aparelho vinculado e link copiado. Cole no navegador do totem.");
          } catch {
            setNewLink(link);
          }
        },
        onError: (error) => toast.error(error.message),
      },
    );

  return (
    <div className="grid max-w-4xl gap-8 md:grid-cols-2">
      <section className="space-y-3">
        <h3 className="flex items-center gap-2 font-semibold">
          <KeyRoundIcon className="size-4" /> Senha do admin
        </h3>
        <p className="text-sm text-muted-foreground">
          A engrenagem do totem pede esta senha para ajustar prêmios, estoque e textos na hora. {hasAdminPin ? "Já existe uma senha; salvar troca por outra." : "Sem senha, a engrenagem fica bloqueada."}
        </p>
        <div className="flex gap-2">
          <Input type="password" inputMode="numeric" maxLength={8} placeholder="4 a 8 números" value={pin} onChange={(event) => setPinValue(event.target.value.replace(/\D/g, ""))} />
          <Button onClick={handleSavePin} disabled={pin.length < 4 || setPin.isPending}>
            Salvar
          </Button>
        </div>
      </section>

      <section className="space-y-3">
        <h3 className="flex items-center gap-2 font-semibold">
          <MonitorSmartphoneIcon className="size-4" /> Aparelhos
        </h3>
        <p className="text-sm text-muted-foreground">
          Só um aparelho vinculado consegue jogar. Abra o link (ou o QR) no totem uma vez; dá para desconectar a qualquer momento. Totem com vários jogos?{" "}
          <Link href="/play/aparelhos" className="font-medium text-foreground underline underline-offset-2">
            Gerenciar aparelhos
          </Link>
        </p>
        <div className="flex gap-2">
          <Input value={deviceName} onChange={(event) => setDeviceName(event.target.value)} maxLength={60} />
          <Button onClick={() => handleCreateDevice({ shouldCopyLink: false })} disabled={createDevice.isPending}>
            Vincular aparelho
          </Button>
          <Button
            variant="outline"
            size="icon"
            className="shrink-0"
            onClick={() => handleCreateDevice({ shouldCopyLink: true })}
            disabled={createDevice.isPending}
            aria-label="Vincular e copiar o link"
            title="Vincular e copiar o link"
          >
            <CopyIcon className="size-4" />
          </Button>
        </div>
        <div className="space-y-2">
          {devices.map((device) => (
            <div key={device.id} className="flex items-center justify-between gap-2 rounded-lg border p-3 text-sm">
              <div>
                <p className="font-medium">{device.name}</p>
                <p className="text-xs text-muted-foreground">{device.lastSeenAt ? `Visto em ${new Date(device.lastSeenAt).toLocaleString("pt-BR")}` : "Ainda não abriu"}</p>
                {device.gamesCount > 1 ? (
                  <p className="text-xs text-muted-foreground">
                    {device.gamesCount} jogos · {device.mode === "MENU" ? "menu de jogos" : device.isCurrentGame ? "este é o jogo do momento" : "outro jogo no momento"}
                  </p>
                ) : null}
              </div>
              {device.revokedAt ? (
                <Badge variant="secondary">Desconectado</Badge>
              ) : (
                <div className="flex items-center gap-2">
                  <Button
                    size="icon"
                    variant="outline"
                    className="size-9 shrink-0"
                    onClick={() => handleCopyDeviceLink(device.id, device.name, device.gamesCount > 1)}
                    disabled={rotateDeviceLink.isPending}
                    aria-label={`Copiar link novo de ${device.name}`}
                    title="Copiar link novo"
                  >
                    <LinkIcon className="size-4" />
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => revokeDevice.mutate({ deviceId: device.id })}>
                    Desconectar
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      <Dialog open={Boolean(newLink)} onOpenChange={(isOpen) => !isOpen && setNewLink(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Abra no totem</DialogTitle>
          </DialogHeader>
          {newLink ? (
            <div className="space-y-4">
              <div className="flex justify-center rounded-xl bg-white p-4">
                <QRCodeSVG value={newLink} size={220} />
              </div>
              <div className="flex gap-2">
                <Input readOnly value={newLink} className="text-xs" />
                <Button
                  size="icon"
                  variant="outline"
                  aria-label="Copiar link"
                  onClick={() => {
                    void navigator.clipboard.writeText(newLink);
                    toast.success("Link copiado");
                  }}
                >
                  <CopyIcon className="size-4" />
                </Button>
              </div>
              {isLive ? <p className="text-xs text-muted-foreground">No Bingo e na Adedonha, este link abre o telão da partida: as pessoas jogam pelo celular, lendo o QR Code.</p> : null}
              {isQuiz ? (
                <div className="space-y-1">
                  <Label className="text-xs">Telão com o ranking ao vivo (abra no computador ligado à TV)</Label>
                  <div className="flex gap-2">
                    <Input readOnly value={newLink.replace(`/${gameId}?`, `/${gameId}/telao?`)} className="text-xs" />
                    <Button
                      size="icon"
                      variant="outline"
                      aria-label="Copiar link do telão"
                      onClick={() => {
                        void navigator.clipboard.writeText(newLink.replace(`/${gameId}?`, `/${gameId}/telao?`));
                        toast.success("Link do telão copiado");
                      }}
                    >
                      <CopyIcon className="size-4" />
                    </Button>
                  </div>
                </div>
              ) : null}
              <p className="text-xs text-muted-foreground">Este link só aparece agora. Ele é a chave do aparelho: não compartilhe fora do totem.</p>
              <Label className="text-xs text-muted-foreground">No APK do totem, cole este link na primeira abertura.</Label>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
