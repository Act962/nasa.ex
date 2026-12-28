"use client";

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Separator } from "@/components/ui/separator";
import { useCheckPermission } from "@/hooks/use-check-permission";
import { PERMISSION_DENIED_MESSAGE } from "@/features/permissions/lib/permission-denied";
import { DuplicatesBanner } from "./duplicates-banner";
import { TagCreateForm } from "./tag-create-form";
import { TagList } from "./tag-list";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trackingId?: string;
}

export function TagSheet({ open, onOpenChange, trackingId }: Props) {
  const { checkPermission, isLoading } = useCheckPermission();
  // Sem "Criar" em Tracking › Tags (spec 0201), o campo some; o servidor também recusa.
  const canCreateTag = isLoading || checkPermission("tracking:tags", "canCreate");
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>Tags</SheetTitle>
          <SheetDescription>
            Adicione tags para categorizar seus leads.
          </SheetDescription>
        </SheetHeader>

        <DuplicatesBanner />

        <div className="space-y-4 flex flex-col flex-1 min-h-0 overflow-y-auto scroll-cols-tracking">
          {canCreateTag ? (
            <TagCreateForm open={open} trackingId={trackingId} />
          ) : (
            <p className="rounded-lg border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
              {PERMISSION_DENIED_MESSAGE}
            </p>
          )}

          <Separator className="my-4" />

          <TagList />
        </div>
      </SheetContent>
    </Sheet>
  );
}

export { TagItem } from "./tag-item";
export { ArchivedTagItem } from "./archived-tag-item";
export type { TagItemProps } from "./types";
