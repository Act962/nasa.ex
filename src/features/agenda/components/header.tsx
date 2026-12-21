"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import dayjs from "dayjs";
import { ArrowLeftIcon, ArrowUpRightIcon, EllipsisIcon, LinkIcon, Tags, TrashIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { CopyLinkWithUtm } from "@/components/ui/copy-link-with-utm";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Switch } from "@/components/ui/switch";
import { FullscreenControls } from "@/components/fullscreen-controls/fullscreen-controls";
import { AppReportButton } from "@/features/insights/components/app-report-button";
import { cn } from "@/lib/utils";
import {
  useDeleteAgenda,
  useQueryAppointmentsByOrg,
  useSuspenseAgenda,
  useToggleActiveAgenda,
} from "../hooks/use-agenda";
import { DeleteAgendaModal } from "./delete-agenda-modal";

// Cabeçalho da configuração de uma agenda (spec 0184, opção B): nome, resumo da semana e ações.

const UPCOMING_DAYS = 7;

interface HeaderAgendaProps {
  agendaId: string;
}

function useUpcomingSummary(agendaId: string) {
  const [period] = useState(() => ({
    from: dayjs().startOf("day").toDate(),
    to: dayjs().startOf("day").add(UPCOMING_DAYS, "day").toDate(),
  }));
  const { appointments } = useQueryAppointmentsByOrg(agendaId, period);
  return useMemo(() => {
    const active = appointments.filter((appointment) => appointment.status !== "CANCELLED");
    return {
      upcomingCount: active.length,
      pendingCount: active.filter((appointment) => appointment.status === "PENDING").length,
    };
  }, [appointments]);
}

export function HeaderAgenda({ agendaId }: HeaderAgendaProps) {
  const router = useRouter();
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const { data } = useSuspenseAgenda(agendaId);
  const [isActive, setIsActive] = useState(data.agenda.isActive);
  const toggleActiveAgenda = useToggleActiveAgenda();
  const deleteAgenda = useDeleteAgenda();
  const { upcomingCount, pendingCount } = useUpcomingSummary(agendaId);

  const publicUrl = `${process.env.NEXT_PUBLIC_BASE_URL}/agenda/${data.agenda.organization.slug}/${data.agenda.slug}`;

  const handleToggleActive = (checked: boolean) => {
    toggleActiveAgenda.mutate({ agendaId, isActive: checked });
    setIsActive(checked);
  };

  const handleCopyLink = () => {
    navigator.clipboard.writeText(publicUrl);
    toast.success("Link copiado para a área de transferência", { position: "bottom-center" });
  };

  const handleDelete = (agendaIdToDelete: string) => {
    deleteAgenda.mutate({ agendaId: agendaIdToDelete }, { onSuccess: () => router.push("/agendas") });
    setIsDeleteOpen(false);
  };

  const summaryParts = [
    upcomingCount === 1 ? "1 agendamento nos próximos 7 dias" : `${upcomingCount} agendamentos nos próximos 7 dias`,
    pendingCount > 0 ? `${pendingCount} a confirmar` : null,
  ].filter(Boolean);

  return (
    <>
      <div className="flex flex-wrap items-center gap-3 px-5 py-3">
        <Button asChild variant="outline" size="icon" className="size-9 shrink-0 rounded-full" aria-label="Voltar para a Agenda">
          <Link href="/agendas">
            <ArrowLeftIcon />
          </Link>
        </Button>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-lg font-semibold">{data.agenda.name}</h1>
          <p className="truncate text-xs text-muted-foreground">{summaryParts.join(" · ")}</p>
        </div>

        <div className="flex items-center gap-2 max-sm:w-full max-sm:flex-wrap">

        <label
          className={cn(
            "flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium",
            isActive ? "border-success/30 bg-success/15 text-success" : "text-muted-foreground",
          )}
          title={isActive ? "O link recebe agendamentos. Desligue para pausar." : "Link pausado: ninguém consegue marcar."}
        >
          <Switch checked={isActive} onCheckedChange={handleToggleActive} />
          {isActive ? "Ativa" : "Pausada"}
        </label>

        <AppReportButton appModule="spacetime" isCompactOnMobile />
        <Button size="sm" variant="outline" onClick={handleCopyLink}>
          <LinkIcon />
          <span className="max-sm:hidden">Copiar link</span>
        </Button>
        <CopyLinkWithUtm
          baseUrl={publicUrl}
          trigger={
            <Button size="sm" variant="outline" className="max-sm:hidden" title="Copiar link com UTM" aria-label="Copiar link com UTM">
              <Tags />
            </Button>
          }
        />
        <Button size="sm" variant="outline" onClick={() => window.open(publicUrl, "_blank")}>
          <ArrowUpRightIcon />
          <span className="max-sm:hidden">Ver página</span>
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="sm" variant="outline" aria-label="Mais ações">
              <EllipsisIcon />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem variant="destructive" onSelect={() => setIsDeleteOpen(true)}>
              <TrashIcon /> Excluir agenda
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <FullscreenControls />
        </div>
      </div>

      <DeleteAgendaModal open={isDeleteOpen} onOpenChange={setIsDeleteOpen} agendaId={agendaId} onDelete={handleDelete} />
    </>
  );
}
