"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { DialogBody, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { BellRing, ChevronDown, Mail, MessageSquare, TriangleAlert } from "lucide-react";
import {
  usePaymentCategories,
  usePaymentContacts,
  usePaymentAccountOptions,
  useRecentEntryDescriptions,
} from "../../hooks/use-payment";
import { useDunningRules } from "../../hooks/use-payment-dunning";
import { parseCurrencyToCents, maskCurrency } from "../../lib/format";
import { todayAsDateInput } from "../../lib/dates";
import {
  entryFormSchema,
  toFieldErrors,
  MAX_INSTALLMENTS,
  type EntryFieldErrors,
} from "../../schemas/entry-form-schema";
import { AttachmentUploader } from "../attachments/attachment-uploader";
import { CustomerPicker, type PaymentCustomer } from "./customer-picker";
import { describeWhatsappPhoneProblem } from "@/utils/format-phone";
import { FieldError, fieldErrorClass } from "../shared/field-error";
import { DateField } from "../shared/date-field";
import { GUIDE_ANCHORS } from "@/features/astro-guides/lib/anchors";

interface EntryFormProps {
  type: "RECEIVABLE" | "PAYABLE";
  onSubmit: (data: {
    type: "RECEIVABLE" | "PAYABLE";
    description: string;
    amount: number;
    dueDate: string;
    categoryId?: string;
    contactId?: string;
    leadId?: string;
    accountId?: string;
    notes?: string;
    documentNumber?: string;
    installments: number;
    requiresApproval?: boolean;
    dunningRuleId?: string;
    attachmentIds?: string[];
  }) => Promise<void>;
  onCancel: () => void;
  isLoading?: boolean;
}

// Dropdown travado na largura do campo; texto longo trunca com reticências em
// vez de quebrar linha (o span do label é forçado a block + min-w-0 + truncate).
const dropdownContentClass =
  "max-h-60 w-[var(--radix-select-trigger-width)] scroll-cols-tracking " +
  "[&_[data-slot=select-item]>span:last-child]:block " +
  "[&_[data-slot=select-item]>span:last-child]:min-w-0 " +
  "[&_[data-slot=select-item]>span:last-child]:truncate";

// Trigger ocupa toda a coluna (shadcn usa w-fit por padrão) e encolhe (min-w-0)
// pra que o valor selecionado longo trunque com line-clamp-1 em vez de vazar.
const selectTriggerClass = "w-full min-w-0";

type RuleStep = { daysOffset: number; channel: "EMAIL" | "WHATSAPP" | "SMS"; enabled: boolean };

function describeRuleChannels(steps: RuleStep[]) {
  const channels = new Set(steps.filter((step) => step.enabled).map((step) => step.channel));
  return (
    <span className="inline-flex items-center gap-2">
      {channels.has("WHATSAPP") && (
        <span className="inline-flex items-center gap-1 text-success"><MessageSquare className="size-3" />WhatsApp</span>
      )}
      {channels.has("EMAIL") && (
        <span className="inline-flex items-center gap-1 text-info"><Mail className="size-3" />E-mail</span>
      )}
      {channels.size === 0 && <span>Régua sem avisos ligados</span>}
    </span>
  );
}

function describeRuleTiming(steps: RuleStep[]) {
  const offsets = [...new Set(steps.filter((step) => step.enabled).map((step) => step.daysOffset))].sort((a, b) => a - b);
  const labels = offsets.map((offset) => {
    if (offset === 0) return "no vencimento";
    return offset < 0 ? `${Math.abs(offset)}d antes` : `${offset}d depois`;
  });
  return <span>{labels.join(", ")}</span>;
}

export function EntryForm({ type, onSubmit, onCancel, isLoading }: EntryFormProps) {
  const [description, setDescription] = useState("");
  const [amountStr, setAmountStr] = useState("");
  // `todayAsDateInput` usa o calendário local: `toISOString()` devolvia o dia
  // seguinte pra quem preenchia depois das 21h no horário de Brasília.
  const [dueDate, setDueDate] = useState(todayAsDateInput());
  const [categoryId, setCategoryId] = useState<string>("__none__");
  const [contactId, setContactId] = useState<string>("__none__");
  const [customer, setCustomer] = useState<PaymentCustomer | null>(null);
  const [accountId, setAccountId] = useState<string>("__none__");
  const [notes, setNotes] = useState("");
  const [documentNumber, setDocumentNumber] = useState("");
  const [installments, setInstallments] = useState(1);
  const [requiresApproval, setRequiresApproval] = useState(false);
  const [dunningRuleId, setDunningRuleId] = useState<string>("__none__");
  const [hasPickedRule, setHasPickedRule] = useState(false);
  const [attachmentIds, setAttachmentIds] = useState<string[]>([]);
  const [showMoreOptions, setShowMoreOptions] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<EntryFieldErrors>({});

  // Some com o erro assim que o campo é corrigido — manter a mensagem até o
  // próximo submit faz o formulário parecer quebrado enquanto se digita.
  function clearFieldError(field: keyof EntryFieldErrors) {
    setFieldErrors((current) =>
      current[field] ? { ...current, [field]: undefined } : current,
    );
  }

  const { data: categoriesData } = usePaymentCategories(
    type === "RECEIVABLE" ? "REVENUE" : "EXPENSE"
  );
  const { data: contactsData } = usePaymentContacts();
  const { data: accountsData } = usePaymentAccountOptions();
  // Régua só faz sentido em RECEIVABLE — pedimos só nesse caso pra economizar
  // 1 request/render quando o user tá cadastrando A pagar.
  const { data: dunningData } = useDunningRules();
  const { data: recentData } = useRecentEntryDescriptions(type);
  const recentDescriptions = recentData?.descriptions ?? [];
  const availableRules = type === "RECEIVABLE"
    ? (dunningData?.rules ?? []).filter((r) => r.isActive)
    : [];

  // A régua marcada com estrela vem sugerida; continua opcional ("Sem cobrança automática").
  const defaultRule = availableRules.find((rule) => rule.isDefault);
  if (!hasPickedRule && defaultRule && dunningRuleId === "__none__") {
    setDunningRuleId(defaultRule.id);
  }
  const selectedRule = availableRules.find((rule) => rule.id === dunningRuleId);
  const ruleUsesWhatsapp = !!selectedRule?.steps.some((step) => step.enabled && step.channel === "WHATSAPP");
  const ruleUsesEmail = !!selectedRule?.steps.some((step) => step.enabled && step.channel === "EMAIL");
  const customerWarning = !customer
    ? "Escolha o cliente: sem ele os avisos não têm para quem ir."
    : ruleUsesWhatsapp && !customer.phone
      ? "Este cliente não tem telefone: os avisos por WhatsApp vão falhar."
      : ruleUsesWhatsapp && describeWhatsappPhoneProblem(customer.phone)
        ? `Telefone do cliente: ${describeWhatsappPhoneProblem(customer.phone)}`
        : ruleUsesEmail && !customer.email
          ? "Este cliente não tem e-mail: os avisos por e-mail vão falhar."
          : null;

  function handleRuleChange(ruleId: string) {
    setHasPickedRule(true);
    setDunningRuleId(ruleId);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    // Validação por campo em vez de um toast genérico: a mensagem aparece
    // embaixo do input que está errado, e todos os problemas de uma vez.
    const parsed = entryFormSchema.safeParse({
      description,
      amount: parseCurrencyToCents(amountStr),
      dueDate,
      installments,
    });

    if (!parsed.success) {
      setFieldErrors(toFieldErrors(parsed.error));
      return;
    }

    setFieldErrors({});
    await onSubmit({
      type,
      description: parsed.data.description,
      amount: parsed.data.amount,
      dueDate,
      categoryId: categoryId === "__none__" ? undefined : categoryId,
      ...(type === "RECEIVABLE"
        ? {
            contactId: customer?.kind === "contact" ? customer.id : undefined,
            leadId: customer?.kind === "lead" ? customer.id : undefined,
          }
        : { contactId: contactId === "__none__" ? undefined : contactId }),
      accountId: accountId === "__none__" ? undefined : accountId,
      notes: notes || undefined,
      documentNumber: documentNumber || undefined,
      installments,
      requiresApproval,
      dunningRuleId: dunningRuleId === "__none__" ? undefined : dunningRuleId,
      attachmentIds: attachmentIds.length > 0 ? attachmentIds : undefined,
    });
  }

  return (
    <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
      <DialogBody className="space-y-4">
        <div className="space-y-2">
          <Label>Descrição *</Label>
          <Input
            placeholder="Ex: Mensalidade cliente..."
            value={description}
            data-guide={GUIDE_ANCHORS.paymentEntryDescription.id}
            aria-invalid={!!fieldErrors.description}
            className={fieldErrors.description ? fieldErrorClass : undefined}
            onChange={(e) => {
              setDescription(e.target.value);
              clearFieldError("description");
            }}
          />
          <FieldError message={fieldErrors.description} />
          {recentDescriptions.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {recentDescriptions.map((recent) => (
                <button
                  key={recent}
                  type="button"
                  onClick={() => {
                    setDescription(recent);
                    clearFieldError("description");
                  }}
                  className="max-w-full truncate rounded-full border border-border bg-muted/50 px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                  title={recent}
                >
                  {recent}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-2">
            <Label>Valor *</Label>
            <Input
              placeholder="R$ 0,00"
              inputMode="numeric"
              value={amountStr}
              data-guide={GUIDE_ANCHORS.paymentEntryAmount.id}
              aria-invalid={!!fieldErrors.amount}
              className={fieldErrors.amount ? fieldErrorClass : undefined}
              onChange={(e) => {
                setAmountStr(maskCurrency(e.target.value));
                clearFieldError("amount");
              }}
            />
            <FieldError message={fieldErrors.amount} />
          </div>
          <div className="space-y-2">
            <Label>Vencimento *</Label>
            <DateField
              value={dueDate}
              isInvalid={!!fieldErrors.dueDate}
              className={fieldErrors.dueDate ? fieldErrorClass : undefined}
              onChange={(value) => {
                setDueDate(value);
                clearFieldError("dueDate");
              }}
            />
            <FieldError message={fieldErrors.dueDate} />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-2">
            <Label>Categoria</Label>
            <Select value={categoryId} onValueChange={setCategoryId}>
              <SelectTrigger className={selectTriggerClass}><SelectValue placeholder="Selecionar..." /></SelectTrigger>
              <SelectContent position="popper" className={dropdownContentClass}>
                <SelectItem value="__none__">Sem categoria</SelectItem>
                {categoriesData?.categories.map((c) => (
                  <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Conta Bancária</Label>
            <Select value={accountId} onValueChange={setAccountId}>
              <SelectTrigger className={selectTriggerClass}><SelectValue placeholder="Selecionar..." /></SelectTrigger>
              <SelectContent position="popper" className={dropdownContentClass}>
                <SelectItem value="__none__">Sem conta</SelectItem>
                {accountsData?.accounts.map((a) => (
                  <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {type === "RECEIVABLE" && (
          <div
            className="space-y-3 rounded-lg border border-border/60 p-3"
            data-guide={GUIDE_ANCHORS.paymentEntryChargeSettings.id}
          >
            <div className="flex items-center gap-2">
              <BellRing className="size-4 text-muted-foreground" />
              <p className="text-sm font-medium">Cobrança automática</p>
              <span className="text-[11px] text-muted-foreground">opcional</span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label>Cliente</Label>
                <CustomerPicker value={customer} onChange={setCustomer} />
              </div>
              <div className="space-y-2">
                <Label>Régua de cobrança</Label>
                <Select value={dunningRuleId} onValueChange={handleRuleChange}>
                  <SelectTrigger className={selectTriggerClass}><SelectValue placeholder="Selecionar..." /></SelectTrigger>
                  <SelectContent position="popper" className={dropdownContentClass}>
                    <SelectItem value="__none__">Sem cobrança automática</SelectItem>
                    {availableRules.map((rule) => (
                      <SelectItem key={rule.id} value={rule.id}>
                        {rule.name}{rule.isDefault ? " (padrão)" : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            {availableRules.length === 0 ? (
              <p className="text-[11px] text-muted-foreground">
                Nenhuma régua ativa. Crie uma em Cobranças → Réguas e mensagens para avisar o cliente sozinho.
              </p>
            ) : selectedRule ? (
              <div className="space-y-1">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
                  {describeRuleChannels(selectedRule.steps)}
                  <span>·</span>
                  {describeRuleTiming(selectedRule.steps)}
                </p>
                {customerWarning && (
                  <p className="flex items-start gap-1 text-[11px] text-warning">
                    <TriangleAlert className="mt-px size-3 shrink-0" />
                    {customerWarning}
                  </p>
                )}
              </div>
            ) : null}
          </div>
        )}

        <div className="overflow-hidden rounded-lg border border-border/60">
          <button
            type="button"
            onClick={() => setShowMoreOptions((open) => !open)}
            className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-sm font-medium transition-colors hover:bg-muted/60"
            aria-expanded={showMoreOptions}
          >
            Mais opções
            <ChevronDown
              className={`size-4 shrink-0 text-muted-foreground transition-transform ${
                showMoreOptions ? "rotate-180" : ""
              }`}
            />
          </button>

          {showMoreOptions && (
            <div className="space-y-3 border-t p-3">
              <div className="grid grid-cols-2 gap-3">
                {type === "PAYABLE" && (
                  <div className="space-y-2">
                    <Label>Fornecedor</Label>
                    <Select value={contactId} onValueChange={setContactId}>
                      <SelectTrigger className={selectTriggerClass}><SelectValue placeholder="Selecionar..." /></SelectTrigger>
                      <SelectContent position="popper" className={dropdownContentClass}>
                        <SelectItem value="__none__">Sem contato</SelectItem>
                        {contactsData?.contacts.map((c) => (
                          <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
                <div className="space-y-2">
                  <Label>Parcelas</Label>
                  <Select value={String(installments)} onValueChange={(v) => setInstallments(Number(v))}>
                    <SelectTrigger className={selectTriggerClass}><SelectValue /></SelectTrigger>
                    <SelectContent position="popper" className={dropdownContentClass}>
                      {Array.from({ length: MAX_INSTALLMENTS }, (_, i) => i + 1).map((n) => (
                        <SelectItem key={n} value={String(n)}>{n}x</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-2">
                <Label>Nº do Documento</Label>
                <Input placeholder="Ex: NF-0001" value={documentNumber} onChange={(e) => setDocumentNumber(e.target.value)} />
              </div>
            </div>
          )}
        </div>

        <div className="space-y-2">
          <Label>Anexos</Label>
          <AttachmentUploader onChange={setAttachmentIds} disabled={isLoading} />
        </div>

        <div className="space-y-2">
          <Label>Observações</Label>
          <Textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="max-h-32 overflow-y-auto scroll-cols-tracking resize-none"
          />
        </div>

        <label
          className="flex items-start gap-3 rounded-md border border-warning/30 bg-warning/5 p-3 cursor-pointer hover:bg-warning/10 transition-colors"
          title="Marca esse lançamento como exigindo aprovação manual antes de virar PENDENTE no fluxo de pagamento"
        >
          <input
            type="checkbox"
            checked={requiresApproval}
            onChange={(e) => setRequiresApproval(e.target.checked)}
            className="mt-0.5 size-4 accent-warning"
          />
          <div className="space-y-0.5">
            <p className="text-xs font-medium">Exigir aprovação manual</p>
            <p className="text-[11px] text-muted-foreground">
              Vai pra aba "Aprovações" e só entra em PENDENTE depois que um aprovador
              (Master, Adm ou usuário permissionado) liberar. Configuração de threshold
              automático fica em Settings → Governança.
            </p>
          </div>
        </label>
      </DialogBody>
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onCancel}>Cancelar</Button>
        <Button
          type="submit"
          disabled={isLoading}
          className="min-w-36 bg-info hover:bg-info/90 text-white"
          data-guide={GUIDE_ANCHORS.paymentEntrySave.id}
        >
          {isLoading ? "Salvando..." : "Salvar"}
        </Button>
      </DialogFooter>
    </form>
  );
}
