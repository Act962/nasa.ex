"use client";

import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import {
  COUNTDOWN_OPTIONS,
  DEFAULT_TEXT_BOX,
  FONT_SIZE_MAX,
  FONT_SIZE_MIN,
  useTeleprompterSettings,
} from "./use-teleprompter-settings";

// Configurações do teleprompter (spec 0177, RF-4), no estilo do app de referência.

export function TeleprompterSettingsPanel() {
  const settings = useTeleprompterSettings();

  return (
    <div className="mx-auto flex max-h-[55dvh] w-full max-w-md flex-col gap-5 overflow-y-auto rounded-t-3xl bg-black/80 p-5 text-white backdrop-blur">
      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold uppercase tracking-wide">
            Tamanho da letra
          </h3>
          <span className="text-sm tabular-nums">{settings.fontSize} pt</span>
        </div>
        <div className="flex items-center gap-3 text-sm">
          <span>Pequeno</span>
          <Slider
            value={[settings.fontSize]}
            min={FONT_SIZE_MIN}
            max={FONT_SIZE_MAX}
            step={1}
            onValueChange={([fontSize]) => settings.set({ fontSize })}
            className="flex-1"
            aria-label="Tamanho da letra"
          />
          <span>Grande</span>
        </div>
      </section>

      <SegmentedSetting
        title="Alinhamento do texto"
        value={settings.align}
        options={[
          { value: "left", label: "Esquerda" },
          { value: "center", label: "Centro" },
          { value: "right", label: "Direita" },
        ]}
        onChange={(align) => settings.set({ align })}
      />

      <SegmentedSetting
        title="Espelho"
        value={settings.mirror}
        options={[
          { value: "off", label: "Desligado" },
          { value: "horizontal", label: "Horizontal" },
          { value: "vertical", label: "Vertical" },
        ]}
        onChange={(mirror) => settings.set({ mirror })}
      />

      <SegmentedSetting
        title="Contagem antes de gravar"
        value={String(settings.countdownSeconds)}
        options={COUNTDOWN_OPTIONS.map((seconds) => ({
          value: String(seconds),
          label: seconds === 0 ? "Sem" : `${seconds} s`,
        }))}
        onChange={(seconds) =>
          settings.set({ countdownSeconds: Number(seconds) })
        }
      />

      <SegmentedSetting
        title="Câmera"
        value={settings.camera}
        options={[
          { value: "user", label: "Frente" },
          { value: "environment", label: "Trás" },
        ]}
        onChange={(camera) => settings.set({ camera })}
      />

      <label className="flex items-center justify-between gap-3">
        <span className="flex flex-col">
          <span className="text-sm font-semibold uppercase tracking-wide">
            Segurar a tela pausa o texto
          </span>
          <span className="text-xs text-white/70">
            Enquanto o dedo estiver no texto, ele para. A gravação continua.
          </span>
        </span>
        <Switch
          checked={settings.holdToPause}
          onCheckedChange={(holdToPause) => settings.set({ holdToPause })}
        />
      </label>

      <button
        type="button"
        onClick={() => settings.set({ textBox: DEFAULT_TEXT_BOX })}
        className="self-start text-xs text-white/70 underline underline-offset-4"
      >
        Voltar o texto para a posição inicial
      </button>
    </div>
  );
}

function SegmentedSetting<Value extends string>({
  title,
  value,
  options,
  onChange,
}: {
  title: string;
  value: Value;
  options: { value: Value; label: string }[];
  onChange: (value: Value) => void;
}) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold uppercase tracking-wide">{title}</h3>
      <div className="flex rounded-full border border-white/30 bg-white/10 p-0.5">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            onClick={() => onChange(option.value)}
            className={cn(
              "flex-1 rounded-full px-3 py-1.5 text-sm font-medium transition-colors",
              option.value === value
                ? "bg-white font-semibold text-black"
                : "text-white/80",
            )}
          >
            {option.label}
          </button>
        ))}
      </div>
    </section>
  );
}
