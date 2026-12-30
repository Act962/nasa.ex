"use client";

import { Suspense, useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { XIcon } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useIsMobileOrTablet } from "@/hooks/use-mobile";
import { AgendaList, SkeletonAgendaList } from "./agenda";
import { AgendaHeaderDate } from "./agenda-header-date";
import { AGENDA_HEADER_ACTIONS_ID } from "./agenda-toolbar";

// Agenda aberta a partir do Chat: janela de 95% por cima da conversa; fechar volta para onde a pessoa estava.
export function AgendaModalFromChat() {
  const router = useRouter();
  const pathname = usePathname();
  const isCompactScreen = useIsMobileOrTablet();

  // No celular a janela atrapalha: recarrega o mesmo endereço, que abre a página normal da Agenda.
  useEffect(() => {
    if (isCompactScreen && pathname === "/agendas") window.location.reload();
  }, [isCompactScreen, pathname]);

  // Ao seguir para outra tela (ex.: WhatsApp do agendamento), a janela some.
  if (pathname !== "/agendas" || isCompactScreen !== false) return null;

  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && router.back()}>
      <DialogContent
        showCloseButton={false}
        className="flex h-[95dvh] w-[95vw] max-w-none flex-col gap-0 overflow-hidden p-0 sm:max-w-none"
      >
        <DialogTitle className="sr-only">Agenda</DialogTitle>
        <div className="flex h-14 shrink-0 items-center gap-2 border-b px-4">
          <AgendaHeaderDate />
          <div className="flex-1" />
          <div id={AGENDA_HEADER_ACTIONS_ID} className="flex items-center" />
          <button
            type="button"
            onClick={() => router.back()}
            aria-label="Fechar a Agenda"
            className="ml-1 grid size-9 place-items-center rounded-full bg-knob text-muted-foreground transition-colors hover:text-foreground"
          >
            <XIcon className="size-4" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-hidden px-4 py-3">
          <Suspense fallback={<SkeletonAgendaList />}>
            <AgendaList isEmbedded />
          </Suspense>
        </div>
      </DialogContent>
    </Dialog>
  );
}
