import {
  Database,
  Mail,
  ShoppingCart,
  MessageCircle,
  MessageCircleReply,
  CalendarPlus,
  CalendarCheck,
  CalendarX,
  ArrowRightLeft,
  Tag,
  UserPlus,
  QrCode,
  Megaphone,
  PhoneCall,
  Globe,
  Trophy,
  XCircle,
  ClipboardCheck,
  Activity,
  Inbox,
  StickyNote,
  Timer,
  Eye,
  Trash2,
  GitBranch,
  FileText,
  FileCheck,
  FileX,
  FilePlus,
  Send,
  PenLine,
  MessageCircleWarning,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { LeadJourneyEventKind } from "@/lib/lead-journey/track";

// Mapa de ícones aceita LeadJourneyEventKind + kinds extras vindos do
// LeadHistory (tracking_changed, tag_removed, file_uploaded, note,
// sla_breached, public_link_viewed, deleted) — type-cast como string pra
// não exigir mudança no enum compartilhado.
const ICON_MAP: Record<string, { icon: typeof MessageCircle; color: string; bg: string }> = {
  message_in: { icon: MessageCircle, color: "text-info", bg: "bg-info/10" },
  voice_call: { icon: PhoneCall, color: "text-info", bg: "bg-info/10" },
  message_out: { icon: MessageCircleReply, color: "text-success", bg: "bg-success/10" },
  first_response: { icon: MessageCircleReply, color: "text-success", bg: "bg-success/15" },
  appointment_created: { icon: CalendarPlus, color: "text-info", bg: "bg-info/10" },
  appointment_done: { icon: CalendarCheck, color: "text-success", bg: "bg-success/15" },
  appointment_no_show: { icon: CalendarX, color: "text-destructive", bg: "bg-destructive/10" },
  status_changed: { icon: ArrowRightLeft, color: "text-info", bg: "bg-info/10" },
  tracking_changed: { icon: GitBranch, color: "text-info", bg: "bg-info/10" },
  tag_added: { icon: Tag, color: "text-info", bg: "bg-info/10" },
  tag_removed: { icon: Tag, color: "text-muted-foreground", bg: "bg-muted" },
  lead_assigned: { icon: UserPlus, color: "text-warning", bg: "bg-warning/10" },
  linnker_scan: { icon: QrCode, color: "text-info", bg: "bg-info/10" },
  ctwa_referral: { icon: Megaphone, color: "text-success", bg: "bg-success/15" },
  utm_landing: { icon: Globe, color: "text-info", bg: "bg-info/10" },
  form_submit: { icon: ClipboardCheck, color: "text-info", bg: "bg-info/10" },
  file_uploaded: { icon: Inbox, color: "text-info", bg: "bg-info/10" },
  note: { icon: StickyNote, color: "text-muted-foreground", bg: "bg-muted" },
  sla_breached: { icon: Timer, color: "text-destructive", bg: "bg-destructive/10" },
  public_link_viewed: { icon: Eye, color: "text-success", bg: "bg-success/10" },
  won: { icon: Trophy, color: "text-success", bg: "bg-success/15" },
  lost: { icon: XCircle, color: "text-destructive", bg: "bg-destructive/10" },
  deleted: { icon: Trash2, color: "text-muted-foreground", bg: "bg-muted" },
  erp_purchase: { icon: ShoppingCart, color: "text-success", bg: "bg-success/10" },
  erp_customer_since: { icon: Database, color: "text-info", bg: "bg-info/10" },
  email_sent: { icon: Mail, color: "text-info", bg: "bg-info/10" },
  attendance_section: { icon: StickyNote, color: "text-info", bg: "bg-info/10" },
  attendance_score: { icon: Trophy, color: "text-warning", bg: "bg-warning/10" },
  appointment_cancelled: { icon: CalendarX, color: "text-destructive", bg: "bg-destructive/10" },
  appointment_rescheduled: { icon: CalendarPlus, color: "text-info", bg: "bg-info/10" },
  appointment_check: { icon: ClipboardCheck, color: "text-info", bg: "bg-info/10" },
  appointment_presence: { icon: ClipboardCheck, color: "text-info", bg: "bg-info/10" },
  appointment_outcome: { icon: ClipboardCheck, color: "text-success", bg: "bg-success/10" },
  proposal_sent: { icon: Send, color: "text-info", bg: "bg-info/10" },
  proposal_viewed: { icon: FileText, color: "text-info", bg: "bg-info/10" },
  proposal_accepted: { icon: FileCheck, color: "text-success", bg: "bg-success/15" },
  proposal_rejected: { icon: FileX, color: "text-destructive", bg: "bg-destructive/10" },
  contract_created: { icon: FilePlus, color: "text-info", bg: "bg-info/10" },
  contract_signed: { icon: PenLine, color: "text-success", bg: "bg-success/15" },
  contract_canceled: { icon: FileX, color: "text-destructive", bg: "bg-destructive/10" },
  proposal_message_skipped: { icon: MessageCircleWarning, color: "text-warning", bg: "bg-warning/10" },
  journey_message_skipped: { icon: MessageCircleWarning, color: "text-warning", bg: "bg-warning/10" },
};

const FALLBACK = { icon: Activity, color: "text-muted-foreground", bg: "bg-muted" };

const LABELS: Record<string, string> = {
  message_in: "Mensagem recebida",
  voice_call: "Ligação de voz atendida pelo Astro",
  message_out: "Mensagem enviada",
  first_response: "Primeira resposta da equipe",
  appointment_created: "Agendamento criado",
  appointment_done: "Agendamento concluído",
  appointment_no_show: "Agendamento — no-show",
  status_changed: "Mudança de etapa",
  tracking_changed: "Mudança de setor",
  tag_added: "Tag aplicada",
  tag_removed: "Tag removida",
  lead_assigned: "Atribuído a um responsável",
  linnker_scan: "Lead capturado via Linnker",
  ctwa_referral: "Veio de anúncio (Click-to-WhatsApp)",
  utm_landing: "Veio de link com UTM",
  form_submit: "Preencheu um formulário",
  file_uploaded: "Arquivo enviado",
  note: "Nota adicionada",
  sla_breached: "Prazo (SLA) excedido",
  public_link_viewed: "Cliente abriu o acompanhamento",
  consent_accepted: "Aceitou os termos",
  consent_refused: "Recusou os termos",
  won: "Lead ganho",
  lost: "Lead perdido",
  deleted: "Lead arquivado",
  erp_purchase: "Compra no ERP",
  erp_customer_since: "Cliente cadastrado no ERP",
  email_sent: "Recebeu email de campanha",
  attendance_section: "Atendimento",
  attendance_score: "Score de atendimento",
  appointment_cancelled: "Agendamento cancelado",
  appointment_rescheduled: "Agendamento remarcado",
  appointment_check: "Conferência do agendamento",
  appointment_presence: "Painel do dia",
  appointment_outcome: "Desfecho do atendimento",
  lead_origin: "Origem do lead",
  proposal_sent: "Proposta enviada",
  proposal_viewed: "Cliente abriu a proposta",
  proposal_accepted: "Proposta aceita",
  proposal_rejected: "Proposta recusada",
  contract_created: "Contrato gerado",
  contract_signed: "Contrato assinado",
  contract_canceled: "Contrato cancelado",
  proposal_message_skipped: "Mensagem da proposta não enviada",
  journey_message_skipped: "Mensagem do acompanhamento não enviada",
};

export function kindLabel(kind: LeadJourneyEventKind | string) {
  return LABELS[kind] ?? kind.replaceAll("_", " ");
}

export function JourneyEventIcon({
  kind,
  className,
}: {
  kind: LeadJourneyEventKind | string;
  className?: string;
}) {
  const { icon: Icon, color, bg } = ICON_MAP[kind] ?? FALLBACK;
  return (
    <div
      className={cn(
        "size-6 rounded-full flex items-center justify-center ring-2 ring-background",
        bg,
        className,
      )}
    >
      <Icon className={cn("size-3.5", color)} />
    </div>
  );
}
