import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { useRef } from "react";
import { Controller, useForm } from "react-hook-form";
import { GUIDE_ANCHORS } from "@/features/astro-guides/lib/anchors";
import { useOrgMembersDetailed } from "@/features/settings/hooks/use-org-members";
import { authClient } from "@/lib/auth-client";
import { NOTICE_MESSAGE_VARIABLES } from "../lib/notice-message";
import { isAgendaManagerRole } from "../lib/agenda-roles";
import { useUpdateAgenda } from "../hooks/use-agenda";

// Aviso à equipe quando o horário muda (specs 0167 e 0168). Tudo desligado por padrão.

interface AgendaNotifications {
  id: string;
  notifyOnBooked: boolean;
  notifyOnRescheduled: boolean;
  notifyOnCancelled: boolean;
  notifyByWhatsApp: boolean;
  notifyByEmail: boolean;
  noticeMessage: string | null;
  responsibles: { userId: string }[];
}

interface NotificationsForm {
  notifyOnBooked: boolean;
  notifyOnRescheduled: boolean;
  notifyOnCancelled: boolean;
  notifyByWhatsApp: boolean;
  notifyByEmail: boolean;
  noticeMessage: string;
  responsibleIds: string[];
}

const NOTICE_MESSAGE_MAX = 1000;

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
      noticeMessage: defaultValues.noticeMessage ?? "",
      responsibleIds: defaultValues.responsibles.map((responsible) => responsible.userId),
    },
  });
  const { data: membersData, isLoading: isLoadingMembers } = useOrgMembersDetailed();
  const members = membersData?.members ?? [];
  const { data: session } = authClient.useSession();
  // Responsável também pode apagar agendamentos: só quem gerencia a empresa muda a lista (o servidor confere).
  const canEditRecipients = isAgendaManagerRole(members.find((member) => member.userId === session?.user?.id)?.role);
  const messageRef = useRef<HTMLTextAreaElement | null>(null);

  const insertVariable = (key: string) => {
    const current = form.getValues("noticeMessage");
    const token = `{{${key}}}`;
    // Cortar no limite quebraria a variável no meio.
    if (current.length + token.length > NOTICE_MESSAGE_MAX) return;
    const textarea = messageRef.current;
    const position = textarea?.selectionStart ?? current.length;
    form.setValue("noticeMessage", `${current.slice(0, position)}${token}${current.slice(position)}`, { shouldDirty: true });
    const caret = position + token.length;
    requestAnimationFrame(() => {
      textarea?.focus();
      textarea?.setSelectionRange(caret, caret);
    });
  };
  const isSubmitting = updateAgenda.isPending;
  const isAnyEventOn = form.watch(["notifyOnBooked", "notifyOnRescheduled", "notifyOnCancelled"]).some(Boolean);

  const onSubmit = (data: NotificationsForm) => {
    // Quem saiu da empresa não aparece na lista e sai ao salvar (o servidor recusaria quem não é membro).
    const memberIds = new Set(members.map((member) => member.userId));
    updateAgenda.mutate({
      agendaId: defaultValues.id,
      ...data,
      responsibleIds:
        membersData && canEditRecipients ? data.responsibleIds.filter((userId) => memberIds.has(userId)) : undefined,
      noticeMessage: data.noticeMessage.trim() || null,
    });
  };

  return (
    <form className="space-y-4" onSubmit={form.handleSubmit(onSubmit)}>
      <Card className="bg-transparent" data-guide={GUIDE_ANCHORS.agendaNoticeEvents.id}>
        <CardContent className="space-y-4">
          <div>
            <p className="font-medium">Avisar a equipe</p>
            <p className="text-sm text-muted-foreground">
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

      <Card className="bg-transparent" data-guide={GUIDE_ANCHORS.agendaNoticeRecipients.id}>
        <CardContent className="space-y-3">
          <div>
            <p className="font-medium">Quem recebe (responsáveis da agenda)</p>
            <p className="text-sm text-muted-foreground">
              Os marcados recebem o aviso e também podem apagar agendamentos desta agenda. Ninguém marcado: o aviso vai
              para o responsável pelo lead ou, sem ele, para os administradores, e só os gestores apagam agendamentos.
              {!canEditRecipients && " Só dono, administrador ou moderador muda esta lista."}
            </p>
          </div>
          {isLoadingMembers ? (
            <Spinner />
          ) : (
            <Controller
              control={form.control}
              name="responsibleIds"
              render={({ field }) => (
                <div className="space-y-2">
                  {members.map((member) => {
                    const isChecked = field.value.includes(member.userId);
                    return (
                      <label key={member.userId} className="flex items-center gap-2 text-sm">
                        <Checkbox
                          checked={isChecked}
                          disabled={isSubmitting || !canEditRecipients}
                          onCheckedChange={(checked) =>
                            field.onChange(
                              checked ? [...field.value, member.userId] : field.value.filter((userId) => userId !== member.userId),
                            )
                          }
                        />
                        <span>{member.user.name}</span>
                        <span className="text-muted-foreground">{member.user.email}</span>
                        {member.hasWhatsAppPhone === false && (
                          <span className="text-xs text-warning">· sem telefone para o WhatsApp</span>
                        )}
                      </label>
                    );
                  })}
                </div>
              )}
            />
          )}
        </CardContent>
      </Card>

      <Card className="bg-transparent" data-guide={GUIDE_ANCHORS.agendaNoticeMessage.id}>
        <CardContent className="space-y-3">
          <div>
            <p className="font-medium">Mensagem do aviso</p>
            <p className="text-sm text-muted-foreground">
              Em branco, vai o texto padrão. Clique numa variável para colocá-la no texto.
            </p>
          </div>
          <div className="flex flex-wrap gap-1">
            {NOTICE_MESSAGE_VARIABLES.map((variable) => (
              <Badge
                key={variable.key}
                variant="outline"
                className="cursor-pointer font-mono font-normal"
                title={variable.description}
                onClick={() => insertVariable(variable.key)}
              >
                {`{{${variable.key}}}`}
              </Badge>
            ))}
          </div>
          <Controller
            control={form.control}
            name="noticeMessage"
            render={({ field }) => (
              <Textarea
                {...field}
                ref={(element) => {
                  field.ref(element);
                  messageRef.current = element;
                }}
                rows={4}
                maxLength={NOTICE_MESSAGE_MAX}
                disabled={isSubmitting}
                placeholder="Ex.: {{quem}} {{evento}} para {{data}} às {{hora}} na {{agenda}}."
              />
            )}
          />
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
