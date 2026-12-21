"use client";

import Link from "next/link";
import { BellRingIcon, CalendarCheck2Icon, FileSignatureIcon, ScaleIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useCheckPermission } from "@/hooks/use-check-permission";
import { HubHeader, HubRow, HubSection } from "./hub-list";

// Lembretes › Avisos da equipe (spec 0187, RF-7): atalhos para onde cada aviso ao time é configurado.

const TEAM_NOTICES = [
  {
    appView: "spacetime",
    icon: CalendarCheck2Icon,
    title: "Agenda",
    detail: "Avisa a equipe quando alguém agenda, remarca ou cancela. Fica em cada agenda, na aba Avisos da equipe.",
    href: "/agendas",
  },
  {
    appView: "payment",
    icon: BellRingIcon,
    title: "Cobranças e despesas",
    detail: "Régua de cobrança, aviso de despesa vencendo e aprovação de pagamento.",
    href: "/payment?tab=charges",
  },
  {
    appView: "payment",
    icon: ScaleIcon,
    title: "Contábil",
    detail: "Impostos e documentos vencendo, avisados por WhatsApp aos números da equipe.",
    href: "/payment?tab=accounting",
  },
  {
    appView: "forge",
    icon: FileSignatureIcon,
    title: "Propostas e contratos",
    detail: "Proposta vista, aceita ou assinada e contrato criado ou cancelado.",
    href: "/forge?tab=automation",
  },
] as const;

export function HubTeamNotices() {
  const { isAppHidden } = useCheckPermission();
  const notices = TEAM_NOTICES.filter((notice) => !isAppHidden(notice.appView));
  return (
    <>
      <HubHeader
        title="Avisos da equipe"
        description="O que avisa você e o seu time. Cada aviso continua configurado no próprio app; aqui ficam os atalhos."
      />
      <HubSection title="Onde configurar" count={notices.length}>
        {notices.map((notice) => (
          <HubRow
            key={notice.href}
            icon={notice.icon}
            tone="info"
            title={notice.title}
            detail={notice.detail}
            trailing={
              <Button asChild size="sm" variant="outline" className="h-8 rounded-full">
                <Link href={notice.href}>Configurar</Link>
              </Button>
            }
          />
        ))}
      </HubSection>
    </>
  );
}
