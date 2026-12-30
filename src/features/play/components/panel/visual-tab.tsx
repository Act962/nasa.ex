"use client";

import { AlertTriangleIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { contrastRatio, PLAY_DEFAULT_BACKGROUND_IMAGE, PLAY_ORBITA_BACKGROUND, type PlayGameSettings, type PlayGameTypeValue } from "../../lib/play-settings";
import { normalizeWord, WORD_SEARCH_LEVELS, wordsForLevel, type WordSearchLevel } from "../../lib/word-search-grid";
import { MediaField } from "./media-field";
import { PuzzleSettingsSection } from "./puzzle-settings-section";

// Visual do jogo com a marca do cliente (spec 0204, RF-3a). A prévia fica ao lado, em GamePreviewPanel.

const COLOR_FIELDS: { key: keyof PlayGameSettings["colors"]; label: string }[] = [
  { key: "primary", label: "Cor principal" },
  { key: "text", label: "Texto" },
  { key: "button", label: "Botão" },
  { key: "buttonText", label: "Texto do botão" },
  { key: "surface", label: "Raspadinha / baú" },
];

const TEXT_FIELDS: { key: keyof PlayGameSettings["texts"]; label: string }[] = [
  { key: "title", label: "Título" },
  { key: "startButton", label: "Botão de começar" },
  { key: "winTitle", label: "Quando ganha" },
  { key: "loseTitle", label: "Quando não ganha" },
  { key: "resultHint", label: "Dica no resultado" },
  { key: "soldOut", label: "Prêmios esgotados" },
  { key: "alreadyPlayed", label: "Já participou" },
];

type Props = {
  type: PlayGameTypeValue;
  settings: PlayGameSettings;
  brandKitId: string | null;
  brandKits: { id: string; name: string }[];
  onChange: (settings: PlayGameSettings) => void;
  onApplyBrandKit: (brandKitId: string) => void;
};

export function VisualTab({ type, settings, brandKitId, brandKits, onChange, onApplyBrandKit }: Props) {
  const update = (partial: Partial<PlayGameSettings>) => onChange({ ...settings, ...partial });
  const textOverBackground = contrastRatio(settings.colors.text, settings.background.color);
  const buttonContrast = contrastRatio(settings.colors.buttonText, settings.colors.button);

  return (
    <div className="space-y-4">
      <div className="space-y-4">
        <section className="space-y-3 rounded-2xl border bg-card p-4 shadow-sm [&>label:first-child]:text-base [&>label:first-child]:font-semibold">
          <Label>Kit da Marca</Label>
          <div className="flex gap-2">
            <Select value={brandKitId ?? undefined} onValueChange={onApplyBrandKit}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Escolher kit do cliente" />
              </SelectTrigger>
              <SelectContent>
                {brandKits.map((brandKit) => (
                  <SelectItem key={brandKit.id} value={brandKit.id}>
                    {brandKit.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <p className="text-xs text-muted-foreground">Escolher um kit aplica as cores, o logo e a fonte. Depois dá para ajustar cada parte; o kit não muda.</p>
        </section>

        <section className="space-y-3 rounded-2xl border bg-card p-4 shadow-sm [&>label:first-child]:text-base [&>label:first-child]:font-semibold">
          <div className="flex items-center justify-between gap-2">
            <Label className="text-base font-semibold">Fundo</Label>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={settings.background.kind === "image" && settings.background.imageUrl === PLAY_DEFAULT_BACKGROUND_IMAGE}
              onClick={() => update({ background: { ...PLAY_ORBITA_BACKGROUND } })}
            >
              Usar o fundo da Órbita
            </Button>
          </div>
          <Select value={settings.background.kind} onValueChange={(kind) => update({ background: { ...settings.background, kind: kind as PlayGameSettings["background"]["kind"] } })}>
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="color">Cor</SelectItem>
              <SelectItem value="gradient">Degradê</SelectItem>
              <SelectItem value="image">Imagem</SelectItem>
              <SelectItem value="video">Vídeo em loop</SelectItem>
            </SelectContent>
          </Select>
          <div className="flex flex-wrap gap-4">
            <ColorInput label="Cor de fundo" value={settings.background.color} onChange={(color) => update({ background: { ...settings.background, color } })} />
            {settings.background.kind === "gradient" ? (
              <ColorInput label="Até" value={settings.background.gradientTo} onChange={(gradientTo) => update({ background: { ...settings.background, gradientTo } })} />
            ) : null}
          </div>
          {settings.background.kind === "image" ? (
            <MediaField label="Imagem" value={settings.background.imageUrl} onChange={(imageUrl) => update({ background: { ...settings.background, imageUrl } })} />
          ) : null}
          {settings.background.kind === "video" ? (
            <MediaField label="Vídeo" kind="video" value={settings.background.videoUrl} onChange={(videoUrl) => update({ background: { ...settings.background, videoUrl } })} />
          ) : null}
        </section>

        <section className="space-y-3 rounded-2xl border bg-card p-4 shadow-sm [&>label:first-child]:text-base [&>label:first-child]:font-semibold">
          <Label>Logo do topo</Label>
          <MediaField label="Logo" value={settings.logoUrl} onChange={(logoUrl) => update({ logoUrl })} />
        </section>

        {type === "PUZZLE" ? <PuzzleSettingsSection settings={settings} update={update} /> : null}

        {type === "WORD_SEARCH" ? <WordSearchSettingsSection settings={settings} update={update} /> : null}

        <section className="space-y-3 rounded-2xl border bg-card p-4 shadow-sm [&>label:first-child]:text-base [&>label:first-child]:font-semibold">
          <Label>Cores de cada parte</Label>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {COLOR_FIELDS.map((field) => (
              <ColorInput key={field.key} label={field.label} value={settings.colors[field.key]} onChange={(color) => update({ colors: { ...settings.colors, [field.key]: color } })} />
            ))}
          </div>
          {textOverBackground < 3 || buttonContrast < 3 ? (
            <p className="flex items-center gap-2 text-xs text-warning">
              <AlertTriangleIcon className="size-4" />
              {textOverBackground < 3 ? "O texto está difícil de ler sobre o fundo." : "O texto do botão está difícil de ler."}
            </p>
          ) : null}
        </section>

        <section className="space-y-3 rounded-2xl border bg-card p-4 shadow-sm [&>label:first-child]:text-base [&>label:first-child]:font-semibold">
          <Label htmlFor="play-font">Fonte (opcional)</Label>
          <Input id="play-font" value={settings.fontFamily ?? ""} onChange={(event) => update({ fontFamily: event.target.value || null })} placeholder="Ex.: Inter" />
        </section>

        <section className="space-y-3 rounded-2xl border bg-card p-4 shadow-sm [&>label:first-child]:text-base [&>label:first-child]:font-semibold">
          <Label>Textos</Label>
          {TEXT_FIELDS.map((field) => (
            <div key={field.key} className="space-y-1">
              <p className="text-xs text-muted-foreground">{field.label}</p>
              <Input value={settings.texts[field.key]} onChange={(event) => update({ texts: { ...settings.texts, [field.key]: event.target.value } })} />
            </div>
          ))}
        </section>
      </div>

    </div>
  );
}

function ColorInput({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="flex items-center gap-2 text-xs">
      <input type="color" value={value} onChange={(event) => onChange(event.target.value)} className="size-8 cursor-pointer rounded border" />
      <span>{label}</span>
    </label>
  );
}

/** Caça-palavras: nível de dificuldade e palavras escondidas. */
function WordSearchSettingsSection({ settings, update }: { settings: PlayGameSettings; update: (patch: Partial<PlayGameSettings>) => void }) {
  const level = WORD_SEARCH_LEVELS[settings.wordSearchLevel];
  const usedWords = wordsForLevel(settings.wordSearchWords, settings.wordSearchLevel);
  const leftOut = settings.wordSearchWords.filter((word) => !usedWords.includes(normalizeWord(word)));
  return (
    <section className="space-y-3 rounded-2xl border bg-card p-4 shadow-sm">
      <p className="text-base font-semibold">Caça-palavras</p>
      <div className="space-y-1">
        <Label>Nível de dificuldade</Label>
        <Select value={settings.wordSearchLevel} onValueChange={(value) => update({ wordSearchLevel: value as WordSearchLevel })}>
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(Object.keys(WORD_SEARCH_LEVELS) as WordSearchLevel[]).map((levelKey) => {
              const option = WORD_SEARCH_LEVELS[levelKey];
              return (
                <SelectItem key={levelKey} value={levelKey}>
                  {option.label} — grade {option.size}×{option.size}, até {option.maxWords} palavras de {option.maxLetters} letras
                </SelectItem>
              );
            })}
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">
          Palavras em linha, coluna e diagonal{level.hasBackward ? ", também de trás para frente" : ""}. {level.size} linhas e {level.size} colunas.
        </p>
      </div>
      <div className="space-y-1">
        <Label htmlFor="play-words">Palavras escondidas</Label>
        <p className="text-xs text-muted-foreground">Uma por linha, de 2 a {level.maxLetters} letras. Acentos e espaços são tirados na grade.</p>
        <textarea
          id="play-words"
          rows={6}
          className="w-full rounded-[12px] border bg-transparent px-3 py-2 text-sm uppercase"
          defaultValue={settings.wordSearchWords.join("\n")}
          onBlur={(event) => {
            const words = event.target.value
              .split(/\n|,/)
              .map((word) => word.trim())
              .filter((word) => word.length >= 2 && word.length <= 14)
              .slice(0, 12);
            if (words.length > 0) update({ wordSearchWords: words });
          }}
        />
        {leftOut.length > 0 ? (
          <p className="flex items-start gap-1.5 text-xs text-amber-600">
            <AlertTriangleIcon className="mt-0.5 size-3.5 shrink-0" />
            Ficam de fora no nível {level.label.toLowerCase()}: {leftOut.join(", ")}. Use até {level.maxWords} palavras de no máximo {level.maxLetters} letras, ou escolha um nível maior.
          </p>
        ) : null}
      </div>
    </section>
  );
}
