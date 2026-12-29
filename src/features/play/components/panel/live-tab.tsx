"use client";

import { useState } from "react";
import { PlusIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PLAY_WORD_GAME_DEFAULT_CATEGORIES, WORD_GAME_LEAVE_TOLERANCE_SECONDS, type PlayBingoSettings, type PlayWordGameSettings } from "../../lib/play-settings";

// Regras da partida ao vivo (spec 0205, RF-2): Bingo (marcação e regra) e Adedonha (categorias, tempo, rodadas, letras).

const cardClass = "space-y-3 rounded-2xl border bg-card p-4 shadow-sm";

function HowToRun() {
  return (
    <div className={`${cardClass} text-sm`}>
      <p className="text-base font-semibold">Como fazer a partida</p>
      <ol className="list-decimal space-y-1 pl-5 text-muted-foreground">
        <li>Na aba Totem, gere o link do aparelho e abra no computador ligado ao telão.</li>
        <li>Toque na engrenagem do telão, digite a senha e toque em &quot;Abrir partida&quot;.</li>
        <li>As pessoas leem o QR Code com o celular e entram na sala.</li>
        <li>Toque em &quot;Começar&quot; e conduza a partida pelos botões do telão.</li>
      </ol>
    </div>
  );
}

export function BingoTab({ bingo, isSaving, onSave }: { bingo: PlayBingoSettings; isSaving: boolean; onSave: (bingo: PlayBingoSettings) => void }) {
  const [draft, setDraft] = useState(bingo);
  const isDirty = JSON.stringify(draft) !== JSON.stringify(bingo);
  return (
    <div className="grid max-w-5xl gap-6 lg:grid-cols-[1fr_320px]">
      <div className="space-y-4">
        <div className={cardClass}>
          <Label className="text-base font-semibold">Regra para ganhar</Label>
          <Select value={draft.winRule} onValueChange={(value) => setDraft({ ...draft, winRule: value as PlayBingoSettings["winRule"] })}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="line">Uma linha (horizontal, vertical ou diagonal)</SelectItem>
              <SelectItem value="corners">Os quatro cantos</SelectItem>
              <SelectItem value="full">Cartela cheia</SelectItem>
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">Depois de um bingo, dá para continuar a partida valendo o próximo prêmio.</p>
        </div>
        <div className={cardClass}>
          <Label className="text-base font-semibold">Marcação da cartela</Label>
          <Select value={draft.markMode} onValueChange={(value) => setDraft({ ...draft, markMode: value as PlayBingoSettings["markMode"] })}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="auto">Automática: o número sorteado já aparece marcado</SelectItem>
              <SelectItem value="manual">Manual: a pessoa toca para marcar</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className={`${cardClass} flex items-center justify-between`}>
          <div>
            <p className="font-semibold">Aceitar quem chegar atrasado</p>
            <p className="text-xs text-muted-foreground">O QR continua no canto do telão durante a partida.</p>
          </div>
          <Switch checked={draft.allowLateJoin} onCheckedChange={(checked) => setDraft({ ...draft, allowLateJoin: checked })} />
        </div>
        <Button disabled={!isDirty || isSaving} onClick={() => onSave(draft)}>
          Salvar regras do Bingo
        </Button>
      </div>
      <HowToRun />
    </div>
  );
}

export function WordGameTab({ wordGame, isSaving, onSave }: { wordGame: PlayWordGameSettings; isSaving: boolean; onSave: (wordGame: PlayWordGameSettings) => void }) {
  const [draft, setDraft] = useState(wordGame);
  const [newCategory, setNewCategory] = useState("");
  const isDirty = JSON.stringify(draft) !== JSON.stringify(wordGame);
  const isValid = draft.categories.length >= 3 && draft.categories.length <= 8 && draft.categories.every((category) => category.trim());
  const addCategory = () => {
    const category = newCategory.trim();
    if (!category || draft.categories.length >= 8) return;
    setDraft({ ...draft, categories: [...draft.categories, category] });
    setNewCategory("");
  };
  const setNumber = (key: "roundSeconds" | "rounds" | "winners", value: string, min: number, max: number) =>
    setDraft({ ...draft, [key]: Math.min(max, Math.max(min, Number(value) || min)) });

  return (
    <div className="grid max-w-5xl gap-6 lg:grid-cols-[1fr_320px]">
      <div className="space-y-4">
        <div className={cardClass}>
          <Label className="text-base font-semibold">Categorias (de 3 a 8)</Label>
          <div className="flex flex-wrap gap-2">
            {draft.categories.map((category, index) => (
              <span key={`${category}-${index}`} className="flex items-center gap-1 rounded-full border bg-muted px-3 py-1 text-sm">
                {category}
                <button
                  type="button"
                  aria-label={`Tirar ${category}`}
                  disabled={draft.categories.length <= 3}
                  onClick={() => setDraft({ ...draft, categories: draft.categories.filter((_value, position) => position !== index) })}
                  className="disabled:opacity-30"
                >
                  <XIcon className="size-3.5" />
                </button>
              </span>
            ))}
          </div>
          <div className="flex gap-2">
            <Input value={newCategory} maxLength={30} placeholder="Nova categoria (ex.: Cor)" onChange={(event) => setNewCategory(event.target.value)} onKeyDown={(event) => event.key === "Enter" && addCategory()} />
            <Button variant="outline" disabled={!newCategory.trim() || draft.categories.length >= 8} onClick={addCategory}>
              <PlusIcon className="size-4" /> Adicionar
            </Button>
          </div>
          <button type="button" className="text-xs text-muted-foreground underline" onClick={() => setDraft({ ...draft, categories: PLAY_WORD_GAME_DEFAULT_CATEGORIES })}>
            Voltar às categorias padrão
          </button>
        </div>
        <div className={`${cardClass} grid gap-4 sm:grid-cols-3`}>
          <label className="space-y-1">
            <Label>Tempo da rodada (s)</Label>
            <Input type="number" min={20} max={300} value={draft.roundSeconds} onChange={(event) => setNumber("roundSeconds", event.target.value, 20, 300)} />
          </label>
          <label className="space-y-1">
            <Label>Rodadas</Label>
            <Input type="number" min={1} max={15} value={draft.rounds} onChange={(event) => setNumber("rounds", event.target.value, 1, 15)} />
          </label>
          <label className="space-y-1">
            <Label>Quantos ganham prêmio</Label>
            <Input type="number" min={1} max={10} value={draft.winners} onChange={(event) => setNumber("winners", event.target.value, 1, 10)} />
          </label>
          <p className="text-xs text-muted-foreground sm:col-span-3">Pontos: resposta só sua vale 10, repetida vale 5, vazia ou com a letra errada vale 0. Empate: quem respondeu mais rápido.</p>
        </div>
        <div className={`${cardClass} space-y-4`}>
          <div className="flex items-center justify-between">
            <div>
              <p className="font-semibold">Incluir letras difíceis</p>
              <p className="text-xs text-muted-foreground">K, W, X, Y e Z entram no sorteio.</p>
            </div>
            <Switch checked={draft.includeHardLetters} onCheckedChange={(checked) => setDraft({ ...draft, includeHardLetters: checked })} />
          </div>
          <div className="flex items-center justify-between">
            <div>
              <p className="font-semibold">Aceitar quem chegar atrasado</p>
              <p className="text-xs text-muted-foreground">Quem entra no meio começa com 0 ponto.</p>
            </div>
            <Switch checked={draft.allowLateJoin} onCheckedChange={(checked) => setDraft({ ...draft, allowLateJoin: checked })} />
          </div>
          <div className="space-y-1">
            <Label>Quando o jogador sai da tela na rodada</Label>
            <Select value={draft.leavePolicy} onValueChange={(value) => setDraft({ ...draft, leavePolicy: value as PlayWordGameSettings["leavePolicy"] })}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="warn">Só avisar no telão (o responsável decide)</SelectItem>
                <SelectItem value="zero">Zerar a rodada dele</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              Sair do jogo para pesquisar no Google ou numa IA aparece na conferência. Saídas de até {WORD_GAME_LEAVE_TOLERANCE_SECONDS} segundos (uma notificação, por exemplo) não contam. Quem pesquisa em outro aparelho não é percebido.
            </p>
          </div>
        </div>
        <Button disabled={!isDirty || !isValid || isSaving} onClick={() => onSave(draft)}>
          Salvar regras da Adedonha
        </Button>
      </div>
      <HowToRun />
    </div>
  );
}
