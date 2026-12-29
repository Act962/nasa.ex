"use client";

import Link from "next/link";
import { toast } from "sonner";
import { useSetRoundScreenStatus, usePlayRounds } from "../../hooks/use-play";

// Quem jogou, o que ganhou e se o aviso saiu (spec 0204, RF-5, RF-20).

type NoticeRound = { contactConsent: boolean; whatsappSentAt: Date | string | null; whatsappError: string | null; emailSentAt: Date | string | null; emailError: string | null };

function describeNotices(round: NoticeRound): { text: string; isError: boolean } {
  const parts: string[] = [];
  let isError = false;
  if (round.whatsappSentAt) parts.push("WhatsApp enviado");
  else if (round.whatsappError) {
    parts.push(`WhatsApp: ${round.whatsappError}`);
    isError = true;
  }
  if (round.emailSentAt) parts.push("E-mail enviado");
  else if (round.emailError) {
    parts.push(`E-mail: ${round.emailError}`);
    isError = true;
  }
  if (parts.length === 0) return { text: round.contactConsent ? "—" : "Sem aceite de contato", isError: false };
  return { text: parts.join(" · "), isError };
}

export function RoundsTab({ gameId }: { gameId: string }) {
  const { data, isLoading } = usePlayRounds(gameId);
  const setScreen = useSetRoundScreenStatus();
  const hasScreenColumn = Boolean(data?.rounds.some((round) => round.screenConsent));
  const changeScreen = (roundId: string, status: "APPROVED" | "HIDDEN") =>
    setScreen.mutate({ gameId, roundId, status }, { onSuccess: () => toast.success(status === "HIDDEN" ? "Foto tirada do slide." : "Foto aprovada para o slide."), onError: (error) => toast.error(error.message) });
  if (isLoading) return <p className="text-sm text-muted-foreground">Carregando…</p>;
  if (!data?.rounds.length) return <p className="text-sm text-muted-foreground">Ninguém jogou ainda.</p>;
  return (
    <div className="overflow-x-auto rounded-xl border">
      <table className="w-full text-sm">
        <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
          <tr>
            <th className="p-3">Quando</th>
            <th className="p-3">Quem</th>
            <th className="p-3">Resultado</th>
            <th className="p-3">Código</th>
            <th className="p-3">Aviso</th>
            <th className="p-3">Onde</th>
            {hasScreenColumn ? <th className="p-3">Slide do totem</th> : null}
          </tr>
        </thead>
        <tbody>
          {data.rounds.map((round) => (
            <tr key={round.id} className="border-t">
              <td className="p-3 whitespace-nowrap">{round.playedAt ? new Date(round.playedAt).toLocaleString("pt-BR") : "—"}</td>
              <td className="p-3">
                {round.lead ? (
                  <Link href={`/contatos/${round.lead.id}`} className="text-primary hover:underline">
                    {round.lead.name}
                  </Link>
                ) : (
                  <span className="text-muted-foreground">Sem cadastro</span>
                )}
              </td>
              <td className="p-3">{round.prize ? (round.prize.isLosing ? "Não ganhou" : round.prize.name) : "—"}</td>
              <td className="p-3 font-mono font-semibold">{round.prizeCode ?? "—"}</td>
              <td className="p-3">
                {round.prize && !round.prize.isLosing ? (
                  <span className={describeNotices(round).isError ? "text-destructive" : "text-muted-foreground"}>{describeNotices(round).text}</span>
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}
              </td>
              <td className="p-3 text-muted-foreground">{round.channel === "ONLINE" ? "Link online" : (round.device?.name ?? "—")}</td>
              {hasScreenColumn ? (
                <td className="p-3 whitespace-nowrap">
                  {!round.screenConsent || !round.screenStatus ? (
                    <span className="text-muted-foreground">Sem aceite</span>
                  ) : (
                    <span className="flex items-center gap-2">
                      <span className={round.screenStatus === "APPROVED" ? "text-emerald-600" : round.screenStatus === "PENDING" ? "text-amber-600" : "text-muted-foreground"}>
                        {round.screenStatus === "APPROVED" ? "No slide" : round.screenStatus === "PENDING" ? "Esperando aprovação" : "Tirada"}
                      </span>
                      {round.screenStatus !== "APPROVED" ? (
                        <button type="button" disabled={setScreen.isPending} onClick={() => changeScreen(round.id, "APPROVED")} className="text-primary hover:underline disabled:opacity-50">
                          Aprovar
                        </button>
                      ) : null}
                      {round.screenStatus !== "HIDDEN" ? (
                        <button type="button" disabled={setScreen.isPending} onClick={() => changeScreen(round.id, "HIDDEN")} className="text-destructive hover:underline disabled:opacity-50">
                          Tirar do slide
                        </button>
                      ) : null}
                    </span>
                  )}
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
