"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  useAgendaRooms,
  useAgendaVocabulary,
  useCreateAgendaRoom,
  useUpdateAgendaRoom,
  useUpdateAgendaVocabulary,
} from "../hooks/use-agenda-rooms";

// Salas (ou como a empresa chamar) e o grupo de etiquetas dos procedimentos (spec 0192, RF-16 e RF-20).
// Desativar em vez de apagar: o histórico guarda a sala.

const NO_GROUP_VALUE = "__no_group__";

interface ManageRoomsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function ManageRoomsDialog({ open, onOpenChange }: ManageRoomsDialogProps) {
  const { rooms, isLoading } = useAgendaRooms({ includeInactive: true, enabled: open });
  const createRoom = useCreateAgendaRoom();
  const updateRoom = useUpdateAgendaRoom();
  const [newRoomName, setNewRoomName] = useState("");
  const [editedNames, setEditedNames] = useState<Record<string, string>>({});
  const { vocabulary, tagGroups, canManage } = useAgendaVocabulary();
  const updateVocabulary = useUpdateAgendaVocabulary();
  const [roomLabel, setRoomLabel] = useState<string | null>(null);
  const [roomLabelPlural, setRoomLabelPlural] = useState<string | null>(null);

  const saveVocabulary = (changes: { procedureGroupId?: string | null }) =>
    updateVocabulary.mutate({
      roomLabel: (roomLabel ?? vocabulary.roomLabel).trim() || null,
      roomLabelPlural: (roomLabelPlural ?? vocabulary.roomLabelPlural).trim() || null,
      procedureGroupId: changes.procedureGroupId !== undefined ? changes.procedureGroupId : vocabulary.procedureGroupId,
    });

  const addRoom = () => {
    const name = newRoomName.trim();
    if (!name) return;
    createRoom.mutate({ name }, { onSuccess: () => setNewRoomName("") });
  };

  const saveName = (roomId: string, currentName: string) => {
    const name = editedNames[roomId]?.trim();
    if (!name || name === currentName) return;
    updateRoom.mutate({ roomId, name });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{vocabulary.roomLabelPlural}</DialogTitle>
          <DialogDescription>
            A equipe escolhe onde a consulta acontece ao agendar. Um lugar ocupado não recebe outra consulta no mesmo horário.
          </DialogDescription>
        </DialogHeader>

        {canManage && (
          <div className="space-y-3 rounded-lg border p-3">
            <p className="text-xs font-medium text-muted-foreground">Como a empresa chama</p>
            <div className="grid grid-cols-2 gap-2">
              <Input
                value={roomLabel ?? vocabulary.roomLabel}
                onChange={(event) => setRoomLabel(event.target.value)}
                onBlur={() => roomLabel !== null && saveVocabulary({})}
                placeholder="Sala"
                maxLength={30}
                aria-label="Nome no singular"
              />
              <Input
                value={roomLabelPlural ?? vocabulary.roomLabelPlural}
                onChange={(event) => setRoomLabelPlural(event.target.value)}
                onBlur={() => roomLabelPlural !== null && saveVocabulary({})}
                placeholder="Salas"
                maxLength={30}
                aria-label="Nome no plural"
              />
            </div>
            <div className="space-y-1">
              <p className="text-xs text-muted-foreground">Grupo de etiquetas que a equipe marca no agendamento (ex.: procedimentos, serviços)</p>
              <Select
                value={vocabulary.procedureGroupId ?? NO_GROUP_VALUE}
                onValueChange={(next) => saveVocabulary({ procedureGroupId: next === NO_GROUP_VALUE ? null : next })}
                disabled={updateVocabulary.isPending}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_GROUP_VALUE}>Nenhum</SelectItem>
                  {tagGroups.map((group) => (
                    <SelectItem key={group.id} value={group.id}>
                      {group.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        )}

        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            addRoom();
          }}
        >
          <Input
            value={newRoomName}
            onChange={(event) => setNewRoomName(event.target.value)}
            placeholder={`Novo(a) ${vocabulary.roomLabel.toLowerCase()}, ex.: C1`}
            maxLength={40}
            disabled={createRoom.isPending}
          />
          <Button type="submit" disabled={createRoom.isPending || !newRoomName.trim()}>
            Adicionar
          </Button>
        </form>

        <div className="max-h-80 space-y-1.5 overflow-y-auto">
          {isLoading && <p className="text-sm text-muted-foreground">Carregando…</p>}
          {!isLoading && rooms.length === 0 && <p className="text-sm text-muted-foreground">Nada cadastrado ainda.</p>}
          {rooms.map((room) => (
            <div key={room.id} className="flex items-center gap-2 rounded-lg border px-2 py-1.5">
              <Input
                value={editedNames[room.id] ?? room.name}
                onChange={(event) => setEditedNames((current) => ({ ...current, [room.id]: event.target.value }))}
                onBlur={() => saveName(room.id, room.name)}
                maxLength={40}
                className="h-8 border-0 shadow-none focus-visible:ring-1"
                aria-label={`Nome de ${room.name}`}
              />
              <span className="shrink-0 text-xs text-muted-foreground">{room.isActive ? "Em uso" : "Fora de uso"}</span>
              <Switch
                checked={room.isActive}
                onCheckedChange={(isActive) => updateRoom.mutate({ roomId: room.id, isActive })}
                disabled={updateRoom.isPending}
                aria-label={room.isActive ? `Desativar ${room.name}` : `Ativar ${room.name}`}
              />
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
