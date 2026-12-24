"use client";

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Settings,
  Columns,
  Users,
  AlertTriangle,
  TagIcon,
  ZapIcon,
  ListChecksIcon,
} from "lucide-react";
import { useWorkspace } from "@/features/workspace/hooks/use-workspace";
import { useQueryState } from "nuqs";
import { ToastProvider } from "@/contexts/toast-context";
import { GeneralTab } from "./tabs/general-tab";
import { ColumnsTab } from "./tabs/columns-tab";
import { MembersTab } from "./tabs/members-tab";
import { LabelsTab } from "./tabs/labels-tab";
import { AutomationsTab } from "./tabs/automations-tab";
import { DangerZoneTab } from "./tabs/danger-zone-tab";
import { TemplatesTab } from "./tabs/templates-tab";
import { WorkspaceJourneyTab } from "@/features/leads/components/client-journey-config/workspace-journey-tab";
import { AppReportButton } from "@/features/insights/components/app-report-button";

interface Props {
  workspaceId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function WorkspaceSettingsModal({
  workspaceId,
  open,
  onOpenChange,
}: Props) {
  const { data: workspaceData, isLoading } = useWorkspace(workspaceId);
  const [view, setView] = useQueryState("workspace_settings", {
    defaultValue: "general",
  });

  if (isLoading || !workspaceData?.workspace) return null;
  const workspace = workspaceData.workspace;

  return (
    <ToastProvider>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-[90vw] w-[90vw] max-h-[90vh] h-[90vh] p-0 flex flex-col gap-0 overflow-hidden">
          <DialogHeader className="flex-row items-center justify-between gap-2 px-3 py-4 pr-12 shrink-0 sm:px-6 sm:pr-14">
            <DialogTitle className="text-xl font-semibold">
              Configurações
            </DialogTitle>
            <AppReportButton appModule="workspace" />
          </DialogHeader>

          <div className="flex-1 flex flex-col overflow-hidden">
            <Tabs
              value={view}
              onValueChange={setView}
              className="flex-1 flex flex-col overflow-hidden"
            >
              <div className="w-full overflow-x-auto px-3 sm:px-6">
                <TabsList className="mt-4 h-auto">
                  <TabsTrigger value="general">
                    <Settings className="size-4 mr-2" />
                    Geral
                  </TabsTrigger>
                  <TabsTrigger value="columns">
                    <Columns className="size-4 mr-2" />
                    Colunas
                  </TabsTrigger>
                  <TabsTrigger value="members">
                    <Users className="size-4 mr-2" />
                    Participantes
                  </TabsTrigger>
                  <TabsTrigger value="labels">
                    <TagIcon className="size-4 mr-2" />
                    Etiquetas
                  </TabsTrigger>
                  <TabsTrigger value="automations">
                    <ZapIcon className="size-4 mr-2" />
                    Automações
                  </TabsTrigger>
                  <TabsTrigger value="client-journey">
                    <ListChecksIcon className="size-4 mr-2" />
                    Acompanhamento
                  </TabsTrigger>
                  <TabsTrigger value="templates">✨ Padrões</TabsTrigger>
                  <TabsTrigger value="danger">
                    <AlertTriangle className="size-4 mr-2" />
                    Zona de Perigo
                  </TabsTrigger>
                </TabsList>
              </div>

              <div className="flex-1 overflow-y-auto p-3 sm:p-8">
                <TabsContent
                  value="general"
                  className="mt-0 focus-visible:outline-none"
                >
                  <GeneralTab workspace={workspace} />
                </TabsContent>
                <TabsContent
                  value="columns"
                  className="mt-0 focus-visible:outline-none"
                >
                  <ColumnsTab workspaceId={workspaceId} />
                </TabsContent>
                <TabsContent
                  value="members"
                  className="mt-0 focus-visible:outline-none"
                >
                  <MembersTab workspaceId={workspaceId} />
                </TabsContent>
                <TabsContent
                  value="labels"
                  className="mt-0 focus-visible:outline-none"
                >
                  <LabelsTab workspaceId={workspaceId} />
                </TabsContent>
                <TabsContent
                  value="automations"
                  className="mt-0 focus-visible:outline-none"
                >
                  <AutomationsTab workspaceId={workspaceId} />
                </TabsContent>
                <TabsContent
                  value="client-journey"
                  className="mt-0 focus-visible:outline-none"
                >
                  <WorkspaceJourneyTab workspaceId={workspaceId} />
                </TabsContent>
                <TabsContent
                  value="templates"
                  className="mt-0 focus-visible:outline-none"
                >
                  <TemplatesTab
                    workspace={workspace}
                    workspaceId={workspaceId}
                  />
                </TabsContent>
                <TabsContent
                  value="danger"
                  className="mt-0 focus-visible:outline-none"
                >
                  <DangerZoneTab
                    workspace={workspace}
                    onDeleted={() => onOpenChange(false)}
                  />
                </TabsContent>
              </div>
            </Tabs>
          </div>
        </DialogContent>
      </Dialog>
    </ToastProvider>
  );
}
