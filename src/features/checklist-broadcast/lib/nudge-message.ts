// Cobrança que acompanha o checklist: tokens de menção, renderização e texto de reserva quando a IA não responde.

import {
  type ChecklistAudience,
  type ChecklistPerson,
  type ChecklistSummary,
  type PendingAssignment,
  firstName,
} from "./checklist-message";

export interface MentionablePerson extends ChecklistPerson {
  token: string;
  whatsappNumber: string | null;
}

export interface RenderedNudge {
  text: string;
  mentions: string[];
}

const TOKEN_PATTERN = /\[\[P\d+\]\]/g;

export function toWhatsappNumber(phone: string | null): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 10) return null;
  return digits.length <= 11 ? `55${digits}` : digits;
}

export function collectPeople(
  pending: PendingAssignment[],
): MentionablePerson[] {
  const peopleById = new Map<string, MentionablePerson>();
  for (const assignment of pending) {
    for (const person of assignment.responsibles) {
      if (peopleById.has(person.id)) continue;
      peopleById.set(person.id, {
        ...person,
        token: `[[P${peopleById.size + 1}]]`,
        whatsappNumber: toWhatsappNumber(person.phone),
      });
    }
  }
  return [...peopleById.values()];
}

export function renderMentions(
  text: string,
  people: MentionablePerson[],
): RenderedNudge {
  const mentions = new Set<string>();
  const peopleByToken = new Map(people.map((person) => [person.token, person]));
  const rendered = text.replace(TOKEN_PATTERN, (token) => {
    const person = peopleByToken.get(token);
    if (!person) return "";
    if (person.whatsappNumber) {
      mentions.add(person.whatsappNumber);
      return `@${person.whatsappNumber}`;
    }
    return `*${firstName(person.name)}*`;
  });
  return { text: rendered.trim(), mentions: [...mentions] };
}

function describeDeadline(assignment: PendingAssignment): string {
  if (assignment.daysFromToday === null || !assignment.finishDateLabel) {
    return "sem prazo definido";
  }
  if (assignment.daysFromToday < -1)
    return `venceu em ${assignment.finishDateLabel}`;
  if (assignment.daysFromToday === -1)
    return `venceu ontem (${assignment.finishDateLabel})`;
  if (assignment.daysFromToday === 0)
    return `vence hoje (${assignment.finishDateLabel})`;
  if (assignment.daysFromToday === 1)
    return `vence amanhã (${assignment.finishDateLabel})`;
  return `até ${assignment.finishDateLabel}`;
}

export function describePendingForPrompt(
  pending: PendingAssignment[],
  people: MentionablePerson[],
): string {
  const tokenById = new Map(people.map((person) => [person.id, person]));
  return pending
    .map((assignment) => {
      const owners = assignment.responsibles
        .map((person) => {
          const mentionable = tokenById.get(person.id);
          return mentionable
            ? `${mentionable.token} (${firstName(person.name)})`
            : firstName(person.name);
        })
        .join(", ");
      return `- "${assignment.itemTitle}" — ${describeDeadline(assignment)} — responsável: ${owners || "ninguém"}`;
    })
    .join("\n");
}

export function buildFallbackNudge(params: {
  audience: ChecklistAudience;
  pending: PendingAssignment[];
  people: MentionablePerson[];
  summary: ChecklistSummary;
  actionDueLabel: string | null;
}): string | null {
  const { audience, pending, people, summary, actionDueLabel } = params;

  if (audience === "CLIENT") {
    if (summary.total === 0) return null;
    const progress = `${summary.done} de ${summary.total} etapas já estão concluídas`;
    const delivery = actionDueLabel
      ? ` A entrega segue prevista para ${actionDueLabel}.`
      : "";
    return pending.length === 0
      ? `Olá! Todas as etapas foram concluídas ✅.${delivery}`
      : `Olá! Passando para atualizar: ${progress}, e as demais seguem em produção.${delivery}`;
  }

  const attention = pending.filter(
    (assignment) =>
      assignment.status === "overdue" || assignment.status === "due_soon",
  );
  if (attention.length === 0) return null;

  const lines: string[] = [];
  for (const person of people) {
    const items = attention.filter((assignment) =>
      assignment.responsibles.some((owner) => owner.id === person.id),
    );
    if (items.length === 0) continue;
    const list = items
      .map(
        (assignment) =>
          `*${assignment.itemTitle}* — ${describeDeadline(assignment)}`,
      )
      .join("; ");
    lines.push(
      `${person.token}, está no seu nome: ${list}. Consegue finalizar dentro do prazo?`,
    );
  }
  const unassigned = attention.filter(
    (assignment) => assignment.responsibles.length === 0,
  );
  if (unassigned.length > 0) {
    const list = unassigned
      .map((assignment) => `*${assignment.itemTitle}*`)
      .join(", ");
    lines.push(`Sem responsável definido: ${list}. Quem assume?`);
  }
  return lines.length > 0 ? lines.join("\n\n") : null;
}
