"use client";

import dayjs from "dayjs";
import { CheckCircle2Icon, CircleIcon, ClipboardListIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { buildPublicFormUrl } from "@/features/form/lib/public-form-url";
import { usePublicClientJourney } from "../hooks/use-lead-client-panel";

// "O que falta" no link do cliente (spec 0193, RF-9): etapas e só os itens que a empresa marcou como visíveis.

export function ClientJourneyPublicCard({ token }: { token: string }) {
  const { journey } = usePublicClientJourney(token);
  if (!journey) return null;
  const currentIndex = journey.stages.findIndex((stage) => stage.id === journey.currentStageId);
  const pendingCount = journey.groups.reduce((sum, group) => sum + group.items.filter((item) => !item.isDone).length, 0);

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">{journey.labels.panelLabel}</CardTitle>
        <p className="text-sm text-muted-foreground">
          {pendingCount === 0 ? "Nada pendente com você agora." : `${pendingCount} ${pendingCount === 1 ? "item pendente" : "itens pendentes"}.`}
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        <ol className="flex flex-wrap gap-1.5" aria-label={journey.labels.stageLabel}>
          {journey.stages.map((stage, index) => (
            <li
              key={stage.id}
              className={cn(
                "rounded-full border px-2.5 py-1 text-xs",
                index === currentIndex && "border-primary bg-primary text-primary-foreground",
                index < currentIndex && "text-muted-foreground line-through",
              )}
            >
              {stage.name}
            </li>
          ))}
        </ol>

        {journey.groups.map((group) => (
          <div key={group.id} className="space-y-1.5">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{group.name}</p>
            {group.items.map((item) => (
              <div key={item.id} className="flex items-center gap-2">
                {item.isDone ? <CheckCircle2Icon className="size-4 shrink-0 text-success" /> : <CircleIcon className="size-4 shrink-0 text-muted-foreground" />}
                <span className={cn("min-w-0 flex-1 text-sm", item.isDone && "text-muted-foreground line-through")}>{item.title}</span>
                {!item.isDone && item.finishDate && <span className="shrink-0 text-xs text-muted-foreground">até {dayjs(item.finishDate).format("DD/MM")}</span>}
                {item.formId && (
                  <Button asChild size="sm" variant="outline" className="h-7 shrink-0 rounded-full">
                    <a href={buildPublicFormUrl({ formId: item.formId, leadPublicToken: token })}>
                      <ClipboardListIcon className="size-3.5" />
                      Preencher
                    </a>
                  </Button>
                )}
              </div>
            ))}
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
