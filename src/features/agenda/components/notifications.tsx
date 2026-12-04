import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Controller, useForm } from "react-hook-form";
import { GUIDE_ANCHORS } from "@/features/astro-guides/lib/anchors";
import { useUpdateAgenda } from "../hooks/use-agenda";

// Aviso à equipe quando o horário muda (spec 0167, RF-5 a RF-10). Tudo desligado por padrão.

interface AgendaNotifications {
  id: string;
  notifyOnBooked: boolean;
  notifyOnRescheduled: boolean;
  notifyOnCancelled: boolean;
  notifyByWhatsApp: boolean;
  notifyByEmail: boolean;
}

type NotificationsForm = Omit<AgendaNotifications, "id">;

const EVENT_TOGGLES = [
  { name: "notifyOnBooked", label: "Cliente marcou", description: "Novo horário na agenda." },
  { name: "notifyOnRescheduled", label: "Cliente remarcou", description: "Com o horário antigo e o novo." },
  { name: "notifyOnCancelled", label: "Cliente cancelou", description: "Horário liberado na agenda." },
] as const;

const CHANNEL_TOGGLES = [
  {
    name: "notifyByWhatsApp",
    label: "WhatsApp",
    description:
      "Pelo número do funil da agenda, para o telefone do membro. No número oficial, só chega se o membro escreveu para esse número nas últimas 24h. A resposta do membro chega nesse número como conversa: sem um fluxo isolado para a equipe no FlowAstro, ela vira lead. Cada aviso consome Stars.",
  },
  { name: "notifyByEmail", label: "E-mail", description: "Para o e-mail da conta do membro." },
] as const;

function ToggleRow(props: { label: string; description: string; checked: boolean; disabled: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="flex items-start justify-between gap-4">
      <span>
        <span className="block text-sm font-medium">{props.label}</span>
        <span className="block text-sm text-muted-foreground">{props.description}</span>
      </span>
      <Switch checked={props.checked} disabled={props.disabled} onCheckedChange={props.onChange} />
    </label>
  );
}

export function Notifications({ defaultValues }: { defaultValues: AgendaNotifications }) {
  const updateAgenda = useUpdateAgenda();
  const form = useForm<NotificationsForm>({
    defaultValues: {
      notifyOnBooked: defaultValues.notifyOnBooked,
      notifyOnRescheduled: defaultValues.notifyOnRescheduled,
      notifyOnCancelled: defaultValues.notifyOnCancelled,
      notifyByWhatsApp: defaultValues.notifyByWhatsApp,
      notifyByEmail: defaultValues.notifyByEmail,
    },
  });
  const isSubmitting = updateAgenda.isPending;
  const isAnyEventOn = form.watch(["notifyOnBooked", "notifyOnRescheduled", "notifyOnCancelled"]).some(Boolean);

  const onSubmit = (data: NotificationsForm) => updateAgenda.mutate({ agendaId: defaultValues.id, ...data });

  return (
    <form className="space-y-4" onSubmit={form.handleSubmit(onSubmit)}>
      <Card className="bg-transparent" data-guide={GUIDE_ANCHORS.agendaNoticeEvents.id}>
        <CardContent className="space-y-4">
          <div>
            <p className="font-medium">Avisar a equipe</p>
            <p className="text-sm text-muted-foreground">
              Vai para os responsáveis desta agenda; sem responsável, para o responsável pelo lead ou os administradores.
              Quem fez a mudança não é avisado. Sai no sino e no push do celular.
            </p>
          </div>
          {EVENT_TOGGLES.map((toggle) => (
            <Controller
              key={toggle.name}
              control={form.control}
              name={toggle.name}
              render={({ field }) => (
                <ToggleRow {...toggle} checked={field.value} disabled={isSubmitting} onChange={field.onChange} />
              )}
            />
          ))}
        </CardContent>
      </Card>

      <Card className="bg-transparent" data-guide={GUIDE_ANCHORS.agendaNoticeChannels.id}>
        <CardContent className="space-y-4">
          <div>
            <p className="font-medium">Canais extras</p>
            <p className="text-sm text-muted-foreground">Além do sino e do push, quando algum aviso acima estiver ligado.</p>
          </div>
          {CHANNEL_TOGGLES.map((toggle) => (
            <Controller
              key={toggle.name}
              control={form.control}
              name={toggle.name}
              render={({ field }) => (
                <ToggleRow {...toggle} checked={field.value} disabled={isSubmitting || !isAnyEventOn} onChange={field.onChange} />
              )}
            />
          ))}
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button disabled={isSubmitting} type="submit">
          {isSubmitting && <Spinner />}
          Salvar
        </Button>
      </div>
    </form>
  );
}
