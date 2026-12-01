"use client";
import { useMutation } from "@tanstack/react-query";
import { orpc } from "@/lib/orpc";

/** Gera blocos do formulário com o Astro. Não salva nada: o construtor aplica e o autosave grava. */
export const useGenerateFormWithAi = () => useMutation(orpc.form.generateWithAi.mutationOptions());
