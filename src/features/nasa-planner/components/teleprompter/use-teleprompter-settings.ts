import { create } from "zustand";
import { persist } from "zustand/middleware";

// Preferências do teleprompter (spec 0177, D-2): ficam no aparelho de quem grava.

export type TeleprompterAlign = "left" | "center" | "right";
export type TeleprompterMirror = "off" | "horizontal" | "vertical";
export type TeleprompterCamera = "user" | "environment";

export const FONT_SIZE_MIN = 12;
export const FONT_SIZE_MAX = 48;
export const SPEED_MIN = 1;
export const SPEED_MAX = 10;
export const COUNTDOWN_OPTIONS = [0, 3, 5, 10] as const;

export interface TextBoxRect {
  /** Em % da tela, para valer em qualquer tamanho. */
  top: number;
  left: number;
  width: number;
  height: number;
}

export const DEFAULT_TEXT_BOX: TextBoxRect = {
  top: 8,
  left: 2,
  width: 96,
  height: 55,
};

interface TeleprompterSettings {
  fontSize: number;
  align: TeleprompterAlign;
  mirror: TeleprompterMirror;
  speed: number;
  countdownSeconds: number;
  camera: TeleprompterCamera;
  holdToPause: boolean;
  textBox: TextBoxRect;
  set: (partial: Partial<Omit<TeleprompterSettings, "set">>) => void;
}

export const useTeleprompterSettings = create<TeleprompterSettings>()(
  persist(
    (setState) => ({
      fontSize: 22,
      align: "left",
      mirror: "off",
      speed: 3,
      countdownSeconds: 3,
      camera: "user",
      holdToPause: true,
      textBox: DEFAULT_TEXT_BOX,
      set: (partial) => setState(partial),
    }),
    { name: "orbita-teleprompter-settings" },
  ),
);
