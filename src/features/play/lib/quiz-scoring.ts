import type { PlayQuizSettings } from "./play-settings";

// Pontuação do Quiz (fase 3): 1.000 pontos por acerto + bônus por rapidez (até 500 por pergunta).
// Calculada só no servidor, com o gabarito que não vai para o totem.

export type QuizAnswer = { questionId: string; optionIndex: number | null; elapsedMs: number };
export type QuizScore = { correct: number; total: number; score: number; durationMs: number };

const POINTS_PER_CORRECT = 1000;
const MAX_SPEED_BONUS = 500;
/** Ninguém lê e responde mais rápido que isso: tempo menor, informado pelo navegador, não rende bônus a mais. */
const MIN_ANSWER_MS = 700;

export function scoreQuiz(quiz: PlayQuizSettings, answers: QuizAnswer[]): QuizScore {
  const limitMs = quiz.secondsPerQuestion * 1000;
  const answerByQuestion = new Map(answers.map((answer) => [answer.questionId, answer]));
  let correct = 0;
  let score = 0;
  let durationMs = 0;
  for (const question of quiz.questions) {
    const answer = answerByQuestion.get(question.id);
    // Tempo além do limite não conta: o totem pode ter ficado parado.
    const elapsedMs = Math.min(Math.max(answer?.elapsedMs ?? limitMs, MIN_ANSWER_MS), limitMs);
    durationMs += elapsedMs;
    if (answer?.optionIndex !== question.correctIndex) continue;
    correct += 1;
    score += POINTS_PER_CORRECT + Math.round(MAX_SPEED_BONUS * (1 - elapsedMs / limitMs));
  }
  return { correct, total: quiz.questions.length, score, durationMs };
}

/** Mínimo de acertos para o prêmio, nunca acima do número de perguntas (jogos salvos antes de apagar perguntas). */
export function requiredCorrectAnswers(quiz: PlayQuizSettings): number {
  return Math.min(quiz.minCorrect, quiz.questions.length);
}

/** Nome curto para o telão, sem expor o sobrenome inteiro (LGPD): "Maria Souza" vira "Maria S." */
export function rankingDisplayName(fullName: string | null | undefined): string {
  const parts = (fullName ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "Jogador";
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.`;
}
