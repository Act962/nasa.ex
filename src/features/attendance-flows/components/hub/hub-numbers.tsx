"use client";

import Link from "next/link";
import { MessageCircleIcon, SmartphoneIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { formatPhoneWithCountry } from "@/utils/format-phone";
import { useAttendanceHubOverview } from "../../hooks/use-attendance-hub";
import { HubEmpty, HubHeader, HubPill, HubRow, HubSection } from "./hub-list";

// Aba Números (spec 0186, RF-7). Conectar e reconectar continuam na aba Integrações do funil.

const settingsHref = (trackingId: string) => `/tracking/${trackingId}/settings?tab=instance`;

export function HubNumbers() {
  const { data, isLoading } = useAttendanceHubOverview();
  const header = (
    <HubHeader
      title="Números"
      description="Os números de WhatsApp da empresa. Cada número pertence a um funil: é por ele que respondem os fluxos, a IA e os lembretes."
      action={
        <Button asChild className="rounded-full">
          <Link href="/tracking">Conectar número</Link>
        </Button>
      }
    />
  );

  if (isLoading || !data) {
    return (
      <>
        {header}
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      </>
    );
  }

  return (
    <>
      {header}
      {data.numbers.length === 0 ? (
        <HubEmpty
          icon={SmartphoneIcon}
          title="Nenhum número ainda"
          description="Abra um funil, vá em Configurações › Integrações e conecte pelo cadastro da Meta (oficial) ou pelo QR Code."
        />
      ) : (
        <HubSection title="Números da empresa" count={data.numbers.length}>
          {data.numbers.map((number) => (
            <HubRow
              key={number.id}
              icon={MessageCircleIcon}
              tone={number.isConnected ? "success" : "destructive"}
              title={`${number.trackingName} · ${formatPhoneWithCountry(number.phoneNumber) || "sem número"}`}
              detail={`${number.isOfficial ? "API oficial da Meta" : "Não oficial (QR Code)"}${number.profileName ? ` · ${number.profileName}` : ""} · ${number.activeFlows.length} fluxo(s) ligado(s)`}
              trailing={
                <>
                  <HubPill tone={number.isConnected ? "success" : "destructive"}>{number.isConnected ? "conectado" : "desconectado"}</HubPill>
                  <Button asChild size="sm" variant={number.isConnected ? "outline" : "default"} className="h-8 rounded-full">
                    <Link href={settingsHref(number.trackingId)}>{number.isConnected ? "Configurar" : "Reconectar"}</Link>
                  </Button>
                </>
              }
            />
          ))}
        </HubSection>
      )}
    </>
  );
}
