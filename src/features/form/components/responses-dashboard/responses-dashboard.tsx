"use client";

import { useState } from "react";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { BarChart3, ChevronDown, EyeIcon, EyeOffIcon, GripVerticalIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { useCheckPermission } from "@/hooks/use-check-permission";
import { GUIDE_ANCHORS } from "@/features/astro-guides/lib/anchors";
import {
  useFormResponsesSummary,
  useUpdateResponsesDashboard,
} from "@/features/form/hooks/use-form-responses-summary";
import type { QuestionSummary } from "@/features/form/lib/responses-summary";

// Painel de respostas por pergunta (spec 0176): um cartão por pergunta, com
// barras nas alternativas e só a contagem nas respostas livres.

export const RESPONSES_DASHBOARD_SECTION_ID = "painel-respostas";

type DashboardQuestion = QuestionSummary & { isHidden: boolean };

export function ResponsesDashboard({ formId }: { formId: string }) {
  const { data, isLoading } = useFormResponsesSummary(formId);
  const updateDashboard = useUpdateResponsesDashboard(formId);
  const { checkPermission } = useCheckPermission();
  const canArrange = checkPermission("formularios", "canEdit");

  const questions: DashboardQuestion[] = data?.questions ?? [];
  const [isShowingHidden, setIsShowingHidden] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(false);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const saveLayout = (nextQuestions: DashboardQuestion[]) => {
    updateDashboard.mutate(
      {
        formId,
        order: nextQuestions.map((question) => question.blockId),
        hidden: nextQuestions.filter((question) => question.isHidden).map((question) => question.blockId),
      },
      {
        onError: (error) => toast.error(error.message),
      },
    );
  };

  const toggleHidden = (blockId: string) =>
    saveLayout(
      questions.map((question) =>
        question.blockId === blockId ? { ...question, isHidden: !question.isHidden } : question,
      ),
    );

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const fromIndex = questions.findIndex((question) => question.blockId === active.id);
    const toIndex = questions.findIndex((question) => question.blockId === over.id);
    if (fromIndex < 0 || toIndex < 0) return;
    saveLayout(arrayMove(questions, fromIndex, toIndex));
  };

  if (isLoading) {
    return (
      <div className="grid gap-3 pb-6 md:grid-cols-2 xl:grid-cols-3">
        <Skeleton className="h-36 w-full rounded-2xl" />
        <Skeleton className="h-36 w-full rounded-2xl" />
        <Skeleton className="h-36 w-full rounded-2xl" />
      </div>
    );
  }
  if (!data || questions.length === 0) return null;

  const hiddenCount = questions.filter((question) => question.isHidden).length;
  const shownQuestions = isShowingHidden ? questions : questions.filter((question) => !question.isHidden);

  return (
    <section
      id={RESPONSES_DASHBOARD_SECTION_ID}
      data-guide={GUIDE_ANCHORS.formResponsesDashboard.id}
      className="scroll-mt-16 pb-6"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setIsCollapsed((collapsed) => !collapsed)}
          className="flex items-center gap-2 text-base font-semibold"
        >
          <BarChart3 className="size-4" />
          Respostas por pergunta
          <ChevronDown className={cn("size-4 text-muted-foreground transition-transform", isCollapsed && "-rotate-90")} />
        </button>
        <div className="flex items-center gap-3 text-sm text-muted-foreground">
          <span>
            {data.totalResponses} {data.totalResponses === 1 ? "resposta enviada" : "respostas enviadas"}
          </span>
          {hiddenCount > 0 && (
            <button
              type="button"
              onClick={() => setIsShowingHidden((isShowing) => !isShowing)}
              className="underline-offset-4 hover:underline"
            >
              {hiddenCount} {hiddenCount === 1 ? "pergunta oculta" : "perguntas ocultas"} —{" "}
              {isShowingHidden ? "esconder" : "mostrar"}
            </button>
          )}
        </div>
      </div>

      {!isCollapsed && (
        <>
          {data.totalResponses === 0 && (
            <p className="mb-3 text-sm text-muted-foreground">Ainda sem respostas enviadas.</p>
          )}
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
            <SortableContext items={shownQuestions.map((question) => question.blockId)} strategy={rectSortingStrategy}>
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {shownQuestions.map((question) => (
                  <QuestionCard
                    key={question.blockId}
                    question={question}
                    totalResponses={data.totalResponses}
                    canArrange={canArrange}
                    onToggleHidden={() => toggleHidden(question.blockId)}
                  />
                ))}
              </div>
            </SortableContext>
          </DndContext>
        </>
      )}
    </section>
  );
}

function QuestionCard({
  question,
  totalResponses,
  canArrange,
  onToggleHidden,
}: {
  question: DashboardQuestion;
  totalResponses: number;
  canArrange: boolean;
  onToggleHidden: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: question.blockId,
    disabled: !canArrange,
  });
  const blankCount = Math.max(totalResponses - question.answeredCount, 0);

  return (
    <article
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        "flex flex-col gap-3 rounded-2xl border bg-card p-4",
        isDragging && "z-10 shadow-lg",
        question.isHidden && "opacity-50",
      )}
    >
      <header className="flex items-start gap-2">
        {canArrange && (
          <button
            type="button"
            aria-label="Arrastar para mudar a ordem"
            className="mt-0.5 cursor-grab touch-none text-muted-foreground active:cursor-grabbing"
            {...attributes}
            {...listeners}
          >
            <GripVerticalIcon className="size-4" />
          </button>
        )}
        <h3 className="min-w-0 flex-1 text-sm font-medium leading-snug">{question.label}</h3>
        {canArrange && (
          <Button
            type="button"
            size="icon-xs"
            variant="ghost"
            aria-label={question.isHidden ? "Mostrar pergunta" : "Ocultar pergunta"}
            onClick={onToggleHidden}
          >
            {question.isHidden ? <EyeIcon /> : <EyeOffIcon />}
          </Button>
        )}
      </header>

      {question.kind === "choice" && question.options ? (
        <ChoiceBars options={question.options} answeredCount={question.answeredCount} />
      ) : (
        <p className="text-3xl font-semibold tabular-nums">{question.answeredCount}</p>
      )}

      <p className="text-xs text-muted-foreground">
        {question.answeredCount} de {totalResponses} responderam
        {blankCount > 0 && ` · ${blankCount} em branco`}
      </p>
    </article>
  );
}

function ChoiceBars({ options, answeredCount }: { options: NonNullable<QuestionSummary["options"]>; answeredCount: number }) {
  return (
    <ul className="flex flex-col gap-2">
      {options.map((option, index) => {
        const percent = answeredCount > 0 ? Math.round((option.count / answeredCount) * 100) : 0;
        return (
          <li key={`${index}-${option.label}`} className="flex flex-col gap-1">
            <div className="flex items-baseline justify-between gap-2 text-sm">
              <span className="min-w-0 truncate">{option.label}</span>
              <span className="shrink-0 tabular-nums text-muted-foreground">
                {option.count} · {percent}%
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-primary" style={{ width: `${percent}%` }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
