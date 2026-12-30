"use client";

import { useState } from "react";
import { phoneMaskFull } from "@/utils/format-phone";
import type { PlayGameSettings } from "../../lib/play-settings";

// Cadastro rápido do totem (spec 0204, RF-16): nome, telefone com máscara e, se o jogo pedir, e-mail.

export type QuickRegistrationPayload = {
  name: string;
  phone: string;
  email: string | null;
  acceptsPrivacy: boolean;
  acceptsContact: boolean;
  /** Uso de imagem: só no Foto Totem (spec 0206). */
  acceptsImage?: boolean;
  acceptsScreen?: boolean;
};

const MAX_LOCAL_PHONE_DIGITS = 11;
const COUNTRY_CODE = "55";

/** Colado ou preenchido pelo navegador vem com +55. Digitado número a número, 55 é o DDD de Santa Maria. */
function toLocalPhoneDigits(typedValue: string, previousDigits: string): string {
  const digits = typedValue.replace(/\D/g, "");
  const isPasted = digits.length - previousDigits.length > 1;
  const hasCountryCode = isPasted && digits.length >= 12 && digits.startsWith(COUNTRY_CODE);
  return (hasCountryCode ? digits.slice(COUNTRY_CODE.length) : digits).slice(0, MAX_LOCAL_PHONE_DIGITS);
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function QuickRegistration({
  settings,
  isSubmitting,
  onSubmit,
  isPhoneHidden = false,
  imageConsentText,
  screenConsentText,
}: {
  settings: Pick<PlayGameSettings, "registration" | "colors">;
  isSubmitting: boolean;
  /** Partida ao vivo sem funil configurado: pede só o nome (spec 0205). */
  isPhoneHidden?: boolean;
  onSubmit: (payload: QuickRegistrationPayload) => void;
  /** Foto Totem: mostra o aceite de uso de imagem (spec 0206, RF-3). */
  imageConsentText?: string;
  /** Foto Totem com slide: aceite separado para aparecer na tela do totem (spec 0213, RF-6). */
  screenConsentText?: string;
}) {
  const { registration, colors } = settings;
  const [name, setName] = useState("");
  const [phoneDigits, setPhoneDigits] = useState("");
  const [email, setEmail] = useState("");
  const [acceptsPrivacy, setAcceptsPrivacy] = useState(false);
  const [acceptsContact, setAcceptsContact] = useState(false);
  const [acceptsImage, setAcceptsImage] = useState(false);
  const [acceptsScreen, setAcceptsScreen] = useState(false);
  const [showErrors, setShowErrors] = useState(false);

  const isEmailShown = registration.emailField !== "hidden";
  const trimmedEmail = email.trim();
  const errors = {
    name: name.trim().length < 2 ? "Digite seu nome." : null,
    phone: !isPhoneHidden && phoneDigits.length < 10 ? "Digite o telefone com DDD." : null,
    email:
      registration.emailField === "required" && !trimmedEmail
        ? "Digite seu e-mail."
        : trimmedEmail && !EMAIL_PATTERN.test(trimmedEmail)
          ? "E-mail inválido."
          : null,
    privacy: acceptsPrivacy ? null : "Marque o aceite para jogar.",
  };
  const hasErrors = Object.values(errors).some(Boolean);

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (hasErrors) return setShowErrors(true);
    onSubmit({ name: name.trim(), phone: phoneDigits, email: isEmailShown && trimmedEmail ? trimmedEmail : null, acceptsPrivacy, acceptsContact, ...(imageConsentText ? { acceptsImage } : {}), ...(screenConsentText ? { acceptsScreen } : {}) });
  };

  const fieldClass = "w-full rounded-2xl border-2 border-slate-200 bg-white px-5 py-4 text-2xl text-slate-900 outline-none focus:border-slate-900";

  return (
    <form onSubmit={handleSubmit} className="w-full max-w-xl space-y-5 rounded-3xl bg-white p-6 text-left text-slate-900 shadow-2xl md:p-8" noValidate>
      <h2 className="text-center text-3xl font-extrabold">{registration.title}</h2>

      <label className="block space-y-2">
        <span className="text-lg font-semibold">Nome</span>
        <input className={fieldClass} value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" maxLength={80} />
        {showErrors && errors.name ? <span className="text-base text-red-600">{errors.name}</span> : null}
      </label>

      {isPhoneHidden ? null : (
      <label className="block space-y-2">
        <span className="text-lg font-semibold">Telefone (WhatsApp)</span>
        <input
          className={fieldClass}
          value={phoneMaskFull(phoneDigits)}
          onChange={(event) => setPhoneDigits(toLocalPhoneDigits(event.target.value, phoneDigits))}
          inputMode="tel"
          autoComplete="tel"
          placeholder="(00) 00000-0000"
        />
        {showErrors && errors.phone ? <span className="text-base text-red-600">{errors.phone}</span> : null}
      </label>
      )}

      {isEmailShown ? (
        <label className="block space-y-2">
          <span className="text-lg font-semibold">E-mail{registration.emailField === "optional" ? " (opcional)" : ""}</span>
          <input className={fieldClass} value={email} onChange={(event) => setEmail(event.target.value)} inputMode="email" autoComplete="email" maxLength={160} />
          {showErrors && errors.email ? <span className="text-base text-red-600">{errors.email}</span> : null}
        </label>
      ) : null}

      <label className="flex items-start gap-3 text-base">
        <input type="checkbox" className="mt-1 size-6 shrink-0" checked={acceptsPrivacy} onChange={(event) => setAcceptsPrivacy(event.target.checked)} />
        <span>{registration.privacyText}</span>
      </label>
      {showErrors && errors.privacy ? <p className="text-base text-red-600">{errors.privacy}</p> : null}

      <label className="flex items-start gap-3 text-base">
        <input type="checkbox" className="mt-1 size-6 shrink-0" checked={acceptsContact} onChange={(event) => setAcceptsContact(event.target.checked)} />
        <span>{registration.contactText}</span>
      </label>

      {imageConsentText ? (
        <label className="flex items-start gap-3 text-base">
          <input type="checkbox" className="mt-1 size-6 shrink-0" checked={acceptsImage} onChange={(event) => setAcceptsImage(event.target.checked)} />
          <span>{imageConsentText}</span>
        </label>
      ) : null}

      {screenConsentText ? (
        <label className="flex items-start gap-3 text-base">
          <input type="checkbox" className="mt-1 size-6 shrink-0" checked={acceptsScreen} onChange={(event) => setAcceptsScreen(event.target.checked)} />
          <span>{screenConsentText}</span>
        </label>
      ) : null}

      <button
        type="submit"
        disabled={isSubmitting}
        className="w-full rounded-full py-5 text-2xl font-extrabold shadow-lg active:scale-[0.98] disabled:opacity-60"
        style={{ backgroundColor: colors.button, color: colors.buttonText }}
      >
        {isSubmitting ? "Enviando…" : registration.submitButton}
      </button>
    </form>
  );
}
