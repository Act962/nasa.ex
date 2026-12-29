import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusField } from "./status-field";
import { PriorityField } from "./priority-field";
import { DateFields } from "./date-fields";
import { SidebarField } from "./sidebar-field";
import { RecurrenceField } from "../../recurrence-field";
import { ParticipantsField } from "./participant-field";
import { InfoFields } from "./info-fields";
import { TagsField } from "./tags-field";
import { CoverImageField } from "./cover-image-field";
import { OrgProjectField } from "./org-project-field";
import { LinkedLeadField } from "./linked-lead-field";
import { GeneratedFromFormField } from "./generated-from-form-field";
import { Action } from "../../../types";
import { ScrollArea } from "@/components/ui/scroll-area";
import { PublicVisibilityField } from "@/features/public-calendar/components/public-visibility-field";
import { ActionShareTargetsField } from "./share-targets-field";

interface SidebarProps {
  action?: Action;
  isLoading: boolean;
  columns: any[];
  members: any[];
  onUpdateAction: (data: any) => void;
  onUpdateFields?: (data: any) => void;
  onToggleParticipant: (userId: string) => void;
  isUpdating: boolean;
  isUpdatingFields?: boolean;
  isAddingParticipant: boolean;
  isRemovingParticipant: boolean;
}

export function ActionSidebar({
  action,
  isLoading,
  columns,
  members,
  onUpdateAction,
  onUpdateFields,
  onToggleParticipant,
  isUpdating,
  isUpdatingFields,
  isAddingParticipant,
  isRemovingParticipant,
}: SidebarProps) {
  if (isLoading) {
    return (
      <div className="h-full overflow-y-auto border-l bg-panel">
        <div className="p-4 space-y-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="space-y-1.5">
              <Skeleton className="h-3 w-16" />
              <Skeleton className="h-8 w-full" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <ScrollArea className="h-full w-full border-l bg-panel">
      <div className="space-y-4 p-4">
        <PublicVisibilityField
          isPublic={action?.isPublic}
          publicSlug={action?.publicSlug}
          eventCategory={action?.eventCategory}
          state={action?.state}
          city={action?.city}
          address={action?.address}
          registrationUrl={action?.registrationUrl}
          onUpdate={(data) => onUpdateAction(data)}
          disabled={isUpdating}
        />

        {action?.id && action.canShareWithOrgs && (
          <ActionShareTargetsField
            actionId={action.id}
            disabled={isUpdating}
          />
        )}

        {action?.lead && <LinkedLeadField lead={action.lead} />}
        {action?.formResponse && action?.id && (
          <GeneratedFromFormField
            actionId={action.id}
            formResponse={action.formResponse}
          />
        )}

        <OrgProjectField
          value={action?.orgProjectId}
          onValueChange={(orgProjectId) => onUpdateAction({ orgProjectId })}
          disabled={isUpdating}
        />

        <StatusField
          value={action?.columnId ?? ""}
          columns={columns}
          onValueChange={(columnId) => onUpdateAction({ columnId })}
          disabled={isUpdating}
        />

        <PriorityField
          value={action?.priority ?? "NONE"}
          onValueChange={(priority) => onUpdateAction({ priority })}
          disabled={isUpdating}
        />

        <DateFields
          dueDate={action?.dueDate ?? undefined}
          startDate={action?.startDate ?? undefined}
          onDueDateChange={(date) => onUpdateAction({ dueDate: date })}
          onStartDateChange={(date) => onUpdateAction({ startDate: date })}
        />

        <SidebarField label="Repetir">
          <RecurrenceField
            compact
            recurrence={action?.recurrence ?? null}
            endsAt={action?.recurrenceEndsAt ?? null}
            hasDueDate={Boolean(action?.dueDate)}
            disabled={isUpdating}
            onChange={(value) => onUpdateAction(value)}
          />
          {action?.isDone && action.recurrenceNextActionId && (
            <p className="mt-1 text-xs text-muted-foreground">A próxima desta série já foi criada.</p>
          )}
        </SidebarField>

        <Separator />

        <ParticipantsField
          participants={action?.participants}
          members={members}
          onToggle={onToggleParticipant}
          isAdding={isAddingParticipant}
          isRemoving={isRemovingParticipant}
        />

        {action?.workspaceId && (
          <>
            <Separator />
            <CoverImageField
              coverImage={action.coverImage ?? null}
              onUpdate={(url) => onUpdateFields?.({ coverImage: url })}
              disabled={isUpdatingFields}
            />
            <Separator />
            <TagsField
              actionId={action.id}
              workspaceId={action.workspaceId}
              tags={action.tags ?? []}
              disabled={isUpdating}
            />
          </>
        )}

        <Separator />

        <InfoFields
          user={action?.user}
          createdAt={action?.createdAt ? new Date(action.createdAt) : undefined}
        />
      </div>
    </ScrollArea>
  );
}
