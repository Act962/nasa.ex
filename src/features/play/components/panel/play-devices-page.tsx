"use client";

import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { ArrowLeftIcon, KeyRoundIcon, LinkIcon, MonitorSmartphoneIcon, PlusIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { GUIDE_ANCHORS } from "@/features/astro-guides/lib/anchors";
import { usePlayGames, useRevokePlayDevice, useRotatePlayDeviceLink } from "../../hooks/use-play";
import { useCreatePlayOrgDevice, usePlayDevices, useSetPlayDevicePin, useUpdatePlayDevice } from "../../hooks/use-play-devices";
import { PLAY_GAME_COVERS } from "../../lib/play-covers";
import { PLAY_DEVICE_TOKEN_PARAM, PLAY_TOTEM_PATH } from "../../lib/play-constants";
import type { PlayGameTypeValue } from "../../lib/play-settings";
import { DeviceLinkDialog } from "./device-link-dialog";

// Aparelhos da empresa com vários jogos (spec 0208, RF-1).

type DeviceMode = "CURRENT_GAME" | "MENU";
type GameOption = { id: string; name: string; type: PlayGameTypeValue; isActive: boolean };

const MODE_LABEL: Record<DeviceMode, string> = { CURRENT_GAME: "Jogo do momento", MENU: "Menu de jogos" };
const MODE_HINT: Record<DeviceMode, string> = {
  CURRENT_GAME: "Um jogo por vez. O responsável troca pela engrenagem (senha do aparelho) ou aqui.",
  MENU: "A tela inicial mostra as capas dos jogos liberados e o visitante escolhe.",
};
const NO_GAME = "none";

export function deviceLinkFor(token: string) {
  return `${window.location.origin}${PLAY_TOTEM_PATH}/aparelho?${PLAY_DEVICE_TOKEN_PARAM}=${token}`;
}

function GameChecklist({ games, selectedIds, onToggle }: { games: GameOption[]; selectedIds: string[]; onToggle: (gameId: string) => void }) {
  if (games.length === 0) return <p className="text-sm text-muted-foreground">Nenhum jogo criado ainda.</p>;
  return (
    <div className="grid max-h-72 gap-2 overflow-y-auto sm:grid-cols-2">
      {games.map((game) => (
        <label key={game.id} className="flex cursor-pointer items-center gap-3 rounded-xl border p-2 hover:bg-muted/50">
          <Checkbox checked={selectedIds.includes(game.id)} onCheckedChange={() => onToggle(game.id)} />
          <img src={PLAY_GAME_COVERS[game.type]} alt="" className="size-10 shrink-0 rounded-lg object-cover" />
          <span className="min-w-0 flex-1 truncate text-sm font-medium">{game.name}</span>
          {!game.isActive ? <Badge variant="secondary">Pausado</Badge> : null}
        </label>
      ))}
    </div>
  );
}

export function PlayDevicesPage() {
  const { data: devices = [], isLoading } = usePlayDevices();
  const { data: gamesData } = usePlayGames();
  const games: GameOption[] = (gamesData?.games ?? []).map((game) => ({ id: game.id, name: game.name, type: game.type as PlayGameTypeValue, isActive: game.isActive }));
  const createDevice = useCreatePlayOrgDevice();
  const updateDevice = useUpdatePlayDevice();
  const setDevicePin = useSetPlayDevicePin();
  const revokeDevice = useRevokePlayDevice();
  const rotateDeviceLink = useRotatePlayDeviceLink();
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [newName, setNewName] = useState("Totem 1");
  const [newMode, setNewMode] = useState<DeviceMode>("CURRENT_GAME");
  const [newGameIds, setNewGameIds] = useState<string[]>([]);
  const [editingGamesFor, setEditingGamesFor] = useState<{ deviceId: string; gameIds: string[] } | null>(null);
  const [pinFor, setPinFor] = useState<{ deviceId: string; pin: string } | null>(null);
  const [newLink, setNewLink] = useState<string | null>(null);

  const toggle = (list: string[], gameId: string) => (list.includes(gameId) ? list.filter((id) => id !== gameId) : [...list, gameId]);

  const handleCreate = () =>
    createDevice.mutate(
      { name: newName.trim() || "Totem", mode: newMode, gameIds: newGameIds },
      {
        onSuccess: ({ token }) => {
          setIsCreateOpen(false);
          setNewGameIds([]);
          setNewLink(deviceLinkFor(token));
        },
        onError: (error) => toast.error(error.message),
      },
    );

  const handleCopyLink = (deviceId: string, deviceName: string) => {
    if (!window.confirm(`Gerar um link novo para "${deviceName}"? O link anterior para de funcionar e o aparelho precisa abrir o novo uma vez.`)) return;
    rotateDeviceLink.mutate(
      { deviceId },
      {
        onSuccess: async ({ token }) => {
          const link = deviceLinkFor(token);
          try {
            await navigator.clipboard.writeText(link);
            toast.success("Link novo copiado. Abra no aparelho.");
          } catch {
            setNewLink(link);
          }
        },
        onError: (error) => toast.error(error.message),
      },
    );
  };

  const handleUpdate = (input: { deviceId: string; mode?: DeviceMode; currentGameId?: string | null; gameIds?: string[] }, successMessage: string) =>
    updateDevice.mutate(input, { onSuccess: () => toast.success(successMessage), onError: (error) => toast.error(error.message) });

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <Link href="/play" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeftIcon className="size-4" /> Órbita Play
          </Link>
          <h1 className="flex items-center gap-2 text-2xl font-bold">
            <MonitorSmartphoneIcon className="size-6" /> Aparelhos
          </h1>
          <p className="text-sm text-muted-foreground">Um totem, tablet ou TV com vários jogos. Vincule uma vez e escolha os jogos liberados nele.</p>
        </div>
        <Button onClick={() => setIsCreateOpen(true)} data-guide={GUIDE_ANCHORS.playDevicesNew.id}>
          <PlusIcon className="size-4" /> Novo aparelho
        </Button>
      </div>

      {isLoading ? <p className="text-sm text-muted-foreground">Carregando…</p> : null}
      {!isLoading && devices.length === 0 ? (
        <div className="rounded-2xl border border-dashed p-8 text-center text-sm text-muted-foreground">Nenhum aparelho ainda. Toque em “Novo aparelho”.</div>
      ) : null}

      <div className="grid gap-4 md:grid-cols-2">
        {devices.map((device) => {
          const isRevoked = Boolean(device.revokedAt);
          const activeGames = device.games.filter((game) => game.isActive);
          return (
            <div key={device.id} className="space-y-4 rounded-2xl border bg-card p-4 shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-semibold">{device.name}</p>
                  <p className="text-xs text-muted-foreground">{device.lastSeenAt ? `Visto em ${new Date(device.lastSeenAt).toLocaleString("pt-BR")}` : "Ainda não abriu"}</p>
                </div>
                {isRevoked ? (
                  <Badge variant="secondary">Desconectado</Badge>
                ) : (
                  <div className="flex shrink-0 items-center gap-2">
                    <Button size="icon" variant="outline" className="size-9" onClick={() => handleCopyLink(device.id, device.name)} disabled={rotateDeviceLink.isPending} title="Copiar link novo" aria-label={`Copiar link novo de ${device.name}`}>
                      <LinkIcon className="size-4" />
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => revokeDevice.mutate({ deviceId: device.id })}>
                      Desconectar
                    </Button>
                  </div>
                )}
              </div>

              {!isRevoked ? (
                <>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <Label className="text-xs text-muted-foreground">Modo</Label>
                      <Select value={device.mode} onValueChange={(value) => handleUpdate({ deviceId: device.id, mode: value as DeviceMode }, "Modo alterado")}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="CURRENT_GAME">{MODE_LABEL.CURRENT_GAME}</SelectItem>
                          <SelectItem value="MENU">{MODE_LABEL.MENU}</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    {device.mode === "CURRENT_GAME" ? (
                      <div className="space-y-1" data-guide={GUIDE_ANCHORS.playDevicesCurrentGame.id}>
                        <Label className="text-xs text-muted-foreground">Jogo do momento</Label>
                        <Select
                          value={device.gameId ?? NO_GAME}
                          onValueChange={(value) => handleUpdate({ deviceId: device.id, currentGameId: value === NO_GAME ? null : value }, "Jogo trocado. O aparelho muda em até 30 s.")}
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value={NO_GAME}>Nenhum</SelectItem>
                            {activeGames.map((game) => (
                              <SelectItem key={game.id} value={game.id}>
                                {game.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    ) : null}
                  </div>
                  <p className="text-xs text-muted-foreground">{MODE_HINT[device.mode]}</p>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <Label className="text-xs text-muted-foreground">Jogos liberados ({device.games.length})</Label>
                      <Button size="sm" variant="ghost" onClick={() => setEditingGamesFor({ deviceId: device.id, gameIds: device.games.map((game) => game.id) })}>
                        Escolher jogos
                      </Button>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {device.games.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum jogo liberado.</p> : null}
                      {device.games.map((game) => (
                        <span key={game.id} className="inline-flex items-center gap-2 rounded-full border py-1 pl-1 pr-3 text-xs">
                          <img src={PLAY_GAME_COVERS[game.type as PlayGameTypeValue]} alt="" className="size-6 rounded-full object-cover" />
                          {game.name}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 rounded-xl bg-muted/40 p-3 text-sm">
                    <span className="flex items-center gap-2">
                      <KeyRoundIcon className="size-4" /> Senha do aparelho: {device.hasDevicePin ? "definida" : "sem senha (troca só por aqui)"}
                    </span>
                    <Button size="sm" variant="outline" onClick={() => setPinFor({ deviceId: device.id, pin: "" })}>
                      {device.hasDevicePin ? "Trocar" : "Definir"}
                    </Button>
                  </div>
                </>
              ) : null}
            </div>
          );
        })}
      </div>

      <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Novo aparelho</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1">
              <Label>Nome</Label>
              <Input value={newName} maxLength={60} onChange={(event) => setNewName(event.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Modo</Label>
              <Select value={newMode} onValueChange={(value) => setNewMode(value as DeviceMode)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="CURRENT_GAME">{MODE_LABEL.CURRENT_GAME}</SelectItem>
                  <SelectItem value="MENU">{MODE_LABEL.MENU}</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">{MODE_HINT[newMode]}</p>
            </div>
            <div className="space-y-2">
              <Label>Jogos liberados</Label>
              <GameChecklist games={games} selectedIds={newGameIds} onToggle={(gameId) => setNewGameIds((current) => toggle(current, gameId))} />
            </div>
            <Button className="w-full" onClick={handleCreate} disabled={createDevice.isPending}>
              Criar e gerar o link
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(editingGamesFor)} onOpenChange={(isOpen) => !isOpen && setEditingGamesFor(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Jogos liberados</DialogTitle>
          </DialogHeader>
          {editingGamesFor ? (
            <div className="space-y-4">
              <GameChecklist
                games={games}
                selectedIds={editingGamesFor.gameIds}
                onToggle={(gameId) => setEditingGamesFor((current) => (current ? { ...current, gameIds: toggle(current.gameIds, gameId) } : current))}
              />
              <Button
                className="w-full"
                disabled={updateDevice.isPending}
                onClick={() => {
                  handleUpdate({ deviceId: editingGamesFor.deviceId, gameIds: editingGamesFor.gameIds }, "Jogos liberados salvos");
                  setEditingGamesFor(null);
                }}
              >
                Salvar
              </Button>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(pinFor)} onOpenChange={(isOpen) => !isOpen && setPinFor(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Senha do aparelho</DialogTitle>
          </DialogHeader>
          {pinFor ? (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">Pedida no aparelho para trocar o jogo. Os ajustes de prêmios continuam pedindo a senha de cada jogo.</p>
              <Input
                type="password"
                inputMode="numeric"
                maxLength={8}
                placeholder="4 a 8 números"
                value={pinFor.pin}
                onChange={(event) => setPinFor({ ...pinFor, pin: event.target.value.replace(/\D/g, "") })}
              />
              <Button
                className="w-full"
                disabled={pinFor.pin.length < 4 || setDevicePin.isPending}
                onClick={() =>
                  setDevicePin.mutate(
                    { deviceId: pinFor.deviceId, pin: pinFor.pin },
                    {
                      onSuccess: () => {
                        toast.success("Senha do aparelho salva");
                        setPinFor(null);
                      },
                      onError: (error) => toast.error(error.message),
                    },
                  )
                }
              >
                Salvar senha
              </Button>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      <DeviceLinkDialog link={newLink} onClose={() => setNewLink(null)} />
    </div>
  );
}
