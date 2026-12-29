"use client";

import { useState } from "react";
import { CheckCircle2Icon, CircleIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { PlayQuizSettings } from "../../lib/play-settings";

// Perguntas do Quiz, mínimo de acertos para o sorteio e ranking do telão (fase 3 do Órbita Play).

const MAX_QUESTIONS = 20;

export function QuizTab({ quiz, isSaving, onSave }: { quiz: PlayQuizSettings; isSaving: boolean; onSave: (quiz: PlayQuizSettings) => void }) {
  const [draft, setDraft] = useState<PlayQuizSettings>(quiz);
  const isDirty = JSON.stringify(draft) !== JSON.stringify(quiz);
  const isValid = draft.questions.every((question) => question.text.trim() && question.options.length >= 2 && question.options.every((option) => option.trim()));

  const updateQuestion = (index: number, changes: Partial<PlayQuizSettings["questions"][number]>) =>
    setDraft((current) => ({ ...current, questions: current.questions.map((question, position) => (position === index ? { ...question, ...changes } : question)) }));

  const addQuestion = () =>
    setDraft((current) => ({
      ...current,
      questions: [...current.questions, { id: `q${Date.now().toString(36)}`, text: "", options: ["", ""], correctIndex: 0 }],
    }));

  const removeQuestion = (index: number) =>
    setDraft((current) => {
      const questions = current.questions.filter((_, position) => position !== index);
      return { ...current, questions, minCorrect: Math.min(current.minCorrect, questions.length) };
    });

  return (
    <div className="grid max-w-5xl gap-8 lg:grid-cols-[1fr_280px]">
      <div className="space-y-4">
        {draft.questions.map((question, index) => (
          <div key={question.id} className="space-y-3 rounded-2xl border bg-card p-4 shadow-sm">
            <div className="flex items-center gap-2">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">{index + 1}</span>
              <Input value={question.text} placeholder="Escreva a pergunta" maxLength={200} onChange={(event) => updateQuestion(index, { text: event.target.value })} />
              <Button
                variant="ghost"
                size="icon"
                aria-label="Excluir pergunta"
                disabled={draft.questions.length <= 1}
                onClick={() => removeQuestion(index)}
              >
                <Trash2Icon className="size-4" />
              </Button>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {question.options.map((option, optionIndex) => {
                const isCorrect = question.correctIndex === optionIndex;
                return (
                  <div key={optionIndex} className={`flex items-center gap-2 rounded-lg border p-1.5 ${isCorrect ? "border-emerald-500 bg-emerald-500/10" : ""}`}>
                    <button type="button" aria-label="Marcar como certa" onClick={() => updateQuestion(index, { correctIndex: optionIndex })} className="shrink-0 p-1">
                      {isCorrect ? <CheckCircle2Icon className="size-5 text-emerald-500" /> : <CircleIcon className="size-5 text-muted-foreground" />}
                    </button>
                    <Input
                      value={option}
                      placeholder={`Opção ${optionIndex + 1}`}
                      maxLength={80}
                      className="h-8 border-0 shadow-none focus-visible:ring-0"
                      onChange={(event) => updateQuestion(index, { options: question.options.map((value, position) => (position === optionIndex ? event.target.value : value)) })}
                    />
                    {question.options.length > 2 ? (
                      <button
                        type="button"
                        aria-label="Tirar opção"
                        className="shrink-0 p-1 text-muted-foreground hover:text-foreground"
                        onClick={() => {
                          const options = question.options.filter((_, position) => position !== optionIndex);
                          updateQuestion(index, { options, correctIndex: Math.min(question.correctIndex >= optionIndex && question.correctIndex > 0 ? question.correctIndex - (question.correctIndex > optionIndex ? 1 : 0) : question.correctIndex, options.length - 1) });
                        }}
                      >
                        <Trash2Icon className="size-3.5" />
                      </button>
                    ) : null}
                  </div>
                );
              })}
            </div>
            {question.options.length < 4 ? (
              <Button variant="ghost" size="sm" onClick={() => updateQuestion(index, { options: [...question.options, ""] })}>
                <PlusIcon className="size-4" /> Opção
              </Button>
            ) : null}
          </div>
        ))}
        <Button variant="outline" onClick={addQuestion} disabled={draft.questions.length >= MAX_QUESTIONS}>
          <PlusIcon className="size-4" /> Adicionar pergunta
        </Button>
      </div>

      <aside className="h-fit space-y-4 rounded-2xl border bg-card p-4 shadow-sm lg:sticky lg:top-4">
        <div className="space-y-2">
          <Label>Como o jogador ganha</Label>
          <div className="grid gap-2">
            {(
              [
                { value: "correct_wins", title: "Acertou, ganhou", hint: "Atingiu o mínimo de acertos, leva um prêmio do estoque na hora." },
                { value: "ranking", title: "Ranking premia", hint: "Sem prêmio na hora. Os primeiros do ranking ganham no fim do evento." },
              ] as const
            ).map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => setDraft((current) => ({ ...current, prizeMode: option.value }))}
                className={`rounded-xl border p-3 text-left text-sm transition ${draft.prizeMode === option.value ? "border-primary bg-primary/10 ring-1 ring-primary" : "hover:bg-muted"}`}
              >
                <p className="font-semibold">{option.title}</p>
                <p className="text-xs text-muted-foreground">{option.hint}</p>
              </button>
            ))}
          </div>
        </div>
        {draft.prizeMode === "ranking" ? (
          <div className="space-y-1">
            <Label>Aviso no fim do quiz</Label>
            <Input value={draft.rankingPrizeText} maxLength={160} onChange={(event) => setDraft((current) => ({ ...current, rankingPrizeText: event.target.value }))} />
          </div>
        ) : null}
        <div className={`space-y-1 ${draft.prizeMode === "ranking" ? "hidden" : ""}`}>
          <Label>Acertos para ganhar</Label>
          <Input
            type="number"
            min={0}
            max={draft.questions.length}
            value={draft.minCorrect}
            onChange={(event) => setDraft((current) => ({ ...current, minCorrect: Math.max(0, Math.min(Number(event.target.value) || 0, current.questions.length)) }))}
          />
          <p className="text-xs text-muted-foreground">
            De {draft.questions.length} perguntas. Quem acerta menos vê &quot;Não foi dessa vez&quot;, mas entra no ranking. Quem ganha leva sempre um prêmio de verdade (o &quot;não foi dessa vez&quot; não entra no sorteio).
          </p>
        </div>
        <div className="space-y-1">
          <Label>Segundos por pergunta</Label>
          <Input type="number" min={5} max={120} value={draft.secondsPerQuestion} onChange={(event) => setDraft((current) => ({ ...current, secondsPerQuestion: Math.max(5, Math.min(Number(event.target.value) || 20, 120)) }))} />
        </div>
        <div className="space-y-1">
          <Label>Título do ranking no telão</Label>
          <Input value={draft.rankingTitle} maxLength={80} onChange={(event) => setDraft((current) => ({ ...current, rankingTitle: event.target.value }))} />
        </div>
        <div className="space-y-1">
          <Label>Ranking conta</Label>
          <Select value={draft.rankingPeriod} onValueChange={(value) => setDraft((current) => ({ ...current, rankingPeriod: value === "all" ? "all" : "today" }))}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="today">Só as jogadas de hoje</SelectItem>
              <SelectItem value="all">Todas as jogadas</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <p className="text-xs text-muted-foreground">Pontos: 1.000 por acerto + até 500 por rapidez. O gabarito fica no servidor; o totem não recebe a resposta certa.</p>
        <Button className="w-full" disabled={!isDirty || !isValid || isSaving} onClick={() => onSave(draft)}>
          Salvar perguntas
        </Button>
      </aside>
    </div>
  );
}
