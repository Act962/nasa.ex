"use client";

import { useEffect, useRef, useState } from "react";
import type { GameRendererProps, PlayResult, QuizFinishResult } from "../../lib/play-types";
import { DrawRetry } from "./draw-retry";
import { decodeQuizProgress } from "../../lib/game-progress";
import { useProgressAutosave } from "./use-progress-autosave";

// Quiz (fase 3). Uma pergunta por vez com tempo; no fim, o servidor corrige (o gabarito não vem para o totem),
// grava a pontuação para o ranking do telão e sorteia se a pessoa acertou o mínimo.

type Answer = { questionId: string; optionIndex: number | null; elapsedMs: number };
const OPTION_LETTERS = ["A", "B", "C", "D"];
const NEXT_QUESTION_DELAY_MS = 450;

export function QuizGame({ settings, onPlay, onQuizFinish, onFinished, isDisabled, savedProgress, onSaveProgress }: GameRendererProps) {
  const { questions, secondsPerQuestion } = settings.quiz;
  // Voltou depois de sair (spec 0210): segue da próxima pergunta; a que estava na tela conta como não respondida (RF-3).
  const [resumedAnswers] = useState<Answer[] | null>(() => {
    const saved = decodeQuizProgress(savedProgress);
    if (!saved) return null;
    const isSameQuiz = saved.answers.every((saved, index) => questions[index]?.id === saved.questionId);
    if (!isSameQuiz) return null;
    const answered = [...saved.answers];
    const openQuestion = saved.openIndex !== null && saved.openIndex === answered.length ? questions[saved.openIndex] : undefined;
    if (openQuestion) answered.push({ questionId: openQuestion.id, optionIndex: null, elapsedMs: secondsPerQuestion * 1000 });
    return answered;
  });
  const [questionIndex, setQuestionIndex] = useState(() => resumedAnswers?.length ?? 0);
  const [answers, setAnswers] = useState<Answer[]>(() => resumedAnswers ?? []);
  const { schedule } = useProgressAutosave(onSaveProgress);
  const [pickedOption, setPickedOption] = useState<number | null>(null);
  const [remainingMs, setRemainingMs] = useState(secondsPerQuestion * 1000);
  const [summary, setSummary] = useState<QuizFinishResult | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);
  const questionStartedAtRef = useRef(0);
  const isLockedRef = useRef(false);
  const question = questions[questionIndex];

  const finish = (allAnswers: Answer[]) => {
    setHasFailed(false);
    setIsSending(true);
    const request: Promise<QuizFinishResult | null> = onQuizFinish
      ? onQuizFinish(allAnswers)
      : onPlay().then((played: PlayResult | null) => (played ? { ...played, correct: allAnswers.length, total: questions.length, rankPosition: null } : null));
    void request
      .catch(() => null)
      .then((result) => {
        setIsSending(false);
        if (!result) return setHasFailed(true);
        setSummary(result);
        // No modo ranking o resumo já é o resultado: não há prêmio para mostrar depois.
        window.setTimeout(() => onFinished(result), settings.quiz.prizeMode === "ranking" ? 6000 : 3200);
      });
  };

  const answer = (optionIndex: number | null, now: number) => {
    if (isLockedRef.current || !question) return;
    isLockedRef.current = true;
    setPickedOption(optionIndex);
    const nextAnswers = [...answers, { questionId: question.id, optionIndex, elapsedMs: Math.round(now - questionStartedAtRef.current) }];
    setAnswers(nextAnswers);
    schedule({ v: 1, kind: "QUIZ", answers: nextAnswers, openIndex: null });
    window.setTimeout(() => {
      if (questionIndex + 1 >= questions.length) return finish(nextAnswers);
      setPickedOption(null);
      setQuestionIndex((index) => index + 1);
    }, NEXT_QUESTION_DELAY_MS);
  };

  // Cronômetro de cada pergunta: acabou o tempo, conta como sem resposta.
  useEffect(() => {
    if (!question) return;
    schedule({ v: 1, kind: "QUIZ", answers, openIndex: questionIndex });
    questionStartedAtRef.current = performance.now();
    isLockedRef.current = false;
    const limitMs = secondsPerQuestion * 1000;
    const timer = window.setInterval(() => {
      const left = Math.max(0, limitMs - (performance.now() - questionStartedAtRef.current));
      setRemainingMs(left);
      if (left === 0) {
        window.clearInterval(timer);
        answer(null, performance.now());
      }
    }, 100);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reinicia só ao trocar de pergunta
  }, [questionIndex]);

  // Respondeu tudo antes de fechar: manda as respostas ao abrir.
  useEffect(() => {
    if (!resumedAnswers || resumedAnswers.length < questions.length) return;
    const timer = window.setTimeout(() => finish(resumedAnswers), 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só ao abrir
  }, []);

  if (summary) {
    return (
      <div className="flex flex-col items-center gap-4" style={{ color: settings.colors.text }}>
        <p className="text-5xl font-extrabold">
          {summary.correct} de {summary.total}
        </p>
        <p className="text-2xl font-semibold">acertos</p>
        {summary.rankPosition ? <p className="rounded-full bg-white/15 px-6 py-2 text-2xl font-bold">{summary.rankPosition}º lugar no ranking</p> : null}
        {settings.quiz.prizeMode === "ranking" ? <p className="max-w-xl text-center text-xl opacity-90">{settings.quiz.rankingPrizeText}</p> : null}
      </div>
    );
  }
  // As respostas ficam guardadas: tentar de novo reenvia as mesmas.
  if (hasFailed) return <DrawRetry settings={settings} onRetry={() => finish(answers)} />;
  if (isSending || !question) return <p className="text-3xl font-bold">Conferindo suas respostas…</p>;

  const progress = remainingMs / (secondsPerQuestion * 1000);
  return (
    <div className="flex w-full max-w-3xl flex-col items-center gap-6" style={{ color: settings.colors.text }}>
      <div className="flex w-full items-center justify-between text-lg font-semibold">
        <span>
          Pergunta {questionIndex + 1} de {questions.length}
        </span>
        <span>{Math.ceil(remainingMs / 1000)}s</span>
      </div>
      <div className="h-3 w-full overflow-hidden rounded-full bg-white/20">
        <div className="h-full rounded-full transition-[width] duration-100" style={{ width: `${progress * 100}%`, backgroundColor: progress < 0.25 ? "#ef4444" : settings.colors.button }} />
      </div>
      <h2 className="text-center text-3xl font-extrabold leading-tight md:text-5xl">{question.text}</h2>
      <div className="grid w-full gap-4 md:grid-cols-2">
        {question.options.map((option, optionIndex) => {
          const isPicked = pickedOption === optionIndex;
          return (
            <button
              key={optionIndex}
              type="button"
              disabled={isDisabled || pickedOption !== null}
              onClick={(event) => answer(optionIndex, event.timeStamp)}
              className="flex items-center gap-4 rounded-2xl px-6 py-5 text-left text-2xl font-bold shadow-xl transition active:scale-95 disabled:cursor-default"
              style={{
                backgroundColor: isPicked ? settings.colors.button : "rgba(255,255,255,0.14)",
                color: isPicked ? settings.colors.buttonText : settings.colors.text,
                outline: isPicked ? "4px solid rgba(255,255,255,0.8)" : undefined,
                opacity: pickedOption !== null && !isPicked ? 0.5 : 1,
              }}
            >
              <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-black/20 text-xl">{OPTION_LETTERS[optionIndex]}</span>
              {option}
            </button>
          );
        })}
      </div>
    </div>
  );
}
