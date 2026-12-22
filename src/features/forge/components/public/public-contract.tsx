"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { SignaturePad } from "@/components/signature-pad/signature-pad";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import {
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileCheck2,
  FileText,
  PenLine,
  ShieldCheck,
  User,
} from "lucide-react";
import { toast } from "sonner";
import { SignatureBlock } from "./signature-block";

// ─── Types ────────────────────────────────────────────────────────────────────

interface Signer {
  name: string;
  email: string;
  /** Vazio para os outros assinantes: só o token de quem abriu o link vem da página (spec 0189, RF-10). */
  token: string;
  signed_at: string | null;
  sign_method?: string;
  contentSha256?: string | null;
  signatureUrl?: string | null;
}

interface MissingClientField {
  field: string;
  label: string;
}

interface Contract {
  id: string;
  number: number;
  value: string;
  startDate: string;
  endDate: string;
  status: string;
  content: string | null;
  signers: Signer[];
  currentSignerToken: string;
  organization: { id: string; name: string; logo: string | null };
  clientEmail: string | null;
  missingClientFields: MissingClientField[];
  mustWaitForClient: boolean;
  consentText: string;
  proposal: {
    title: string;
    client: { name: string; email: string | null } | null;
  } | null;
  settings: {
    logoUrl: string | null;
    letterheadHeader: string | null;
    letterheadFooter: string | null;
    proposalBgColor: string;
  } | null;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const fmtBRL = (v: string) =>
  Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" });

const fmtDateTime = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

// ─── Print running header ─────────────────────────────────────────────────────
// Hidden on screen; position:fixed on every print page via globals.css

function PrintHeader({ logo, orgName, number }: { logo: string | null; orgName: string; number: number }) {
  return (
    <div className="forge-print-header" aria-hidden="true">
      <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
        {logo && (
          <img src={logo} alt={orgName} style={{ height: "26px", objectFit: "contain", maxWidth: "80px" }} />
        )}
        <span style={{ fontWeight: 700, fontSize: "10pt", color: "#1f2937" }}>{orgName}</span>
      </div>
      <span style={{ fontFamily: "monospace", fontSize: "9pt", color: "#6b7280" }}>
        CONTRATO #{String(number).padStart(4, "0")}
      </span>
    </div>
  );
}

function PrintFooter({ orgName }: { orgName: string }) {
  return (
    <div className="forge-print-footer" aria-hidden="true">
      <span>Assinatura digital — documento com validade jurídica</span>
      <span>{orgName} · FORGE · ÓRBITA®</span>
    </div>
  );
}

// ─── Signers panel ────────────────────────────────────────────────────────────

function SignersPanel({ signers }: { signers: Signer[] }) {
  return (
    <div className="space-y-2">
      {signers.map((s, signerIndex) => (
        <div
          key={`${s.name}-${signerIndex}`}
          className={cn(
            "flex items-center gap-3 px-4 py-3 rounded-xl border text-sm",
            s.signed_at
              ? "bg-success/10 border-success/30 dark:bg-success/20 dark:border-success/40"
              : "bg-muted/40 border-border"
          )}
        >
          {s.signed_at ? (
            <CheckCircle2 className="size-4 text-success shrink-0" />
          ) : (
            <Clock className="size-4 text-muted-foreground shrink-0" />
          )}
          <div className="flex-1 min-w-0">
            <p className={cn("font-medium truncate", !s.signed_at && "text-muted-foreground")}>
              {s.name}
            </p>
            {s.email && <p className="text-xs text-muted-foreground truncate">{s.email}</p>}
          </div>
          {s.signed_at ? (
            <div className="text-right shrink-0">
              <p className="text-xs text-success dark:text-success font-medium">Assinado</p>
              <p className="text-xs text-muted-foreground">{fmtDateTime(s.signed_at)}</p>
              {s.sign_method && (
                <p className="text-[10px] text-muted-foreground uppercase tracking-wide">
                  {s.sign_method === "drawn" ? "Assinatura desenhada" : "Eletrônica"}
                </p>
              )}
            </div>
          ) : (
            <span className="text-xs text-muted-foreground shrink-0">Aguardando</span>
          )}
        </div>
      ))}
    </div>
  );
}

// ─── Signature panel ──────────────────────────────────────────────────────────
// Desenho + nome + dados que faltam + declaração; tudo vai numa requisição só (spec 0189).

function SignPanel({
  contractId,
  token,
  defaultName,
  missingClientFields,
  consentText,
  onSigned,
}: {
  contractId: string;
  token: string;
  defaultName: string;
  missingClientFields: MissingClientField[];
  consentText: string;
  onSigned: () => void;
}) {
  const [accepted, setAccepted] = useState(false);
  const [fullName, setFullName] = useState(defaultName);
  const [signatureDataUrl, setSignatureDataUrl] = useState<string | null>(null);
  const [clientFields, setClientFields] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);

  const hasAllClientFields = missingClientFields.every((item) => (clientFields[item.field] ?? "").trim().length >= 2);
  const canSign = accepted && fullName.trim().length >= 3 && !!signatureDataUrl && hasAllClientFields;

  const handleSign = async () => {
    if (!canSign) return;
    setLoading(true);
    try {
      const response = await fetch("/api/forge/sign-contract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contractId,
          token,
          name: fullName.trim(),
          signatureDataUrl,
          clientFields,
          consentAccepted: true,
        }),
      });
      const responseBody = await response.json();
      if (!response.ok) throw new Error(responseBody.error ?? "Erro");
      onSigned();
      toast.success("Documento assinado com sucesso!");
    } catch (error: unknown) {
      toast.error((error as Error).message ?? "Erro ao assinar. Tente novamente.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      {missingClientFields.length > 0 && (
        <div className="space-y-3 rounded-xl border border-border bg-muted/30 p-4">
          <p className="text-sm font-medium">Complete os seus dados</p>
          <p className="text-xs text-muted-foreground">
            Só pedimos o que ainda não temos. Os dados entram no documento antes da assinatura.
          </p>
          {missingClientFields.map((item) => (
            <div key={item.field} className="space-y-1.5">
              <Label htmlFor={`client-${item.field}`} className="text-sm">
                {item.label}
              </Label>
              <Input
                id={`client-${item.field}`}
                value={clientFields[item.field] ?? ""}
                onChange={(event) => setClientFields((current) => ({ ...current, [item.field]: event.target.value }))}
                inputMode={item.field === "document" || item.field === "phone" ? "numeric" : undefined}
                type={item.field === "email" ? "email" : "text"}
                maxLength={item.field === "address" ? 300 : 120}
              />
            </div>
          ))}
        </div>
      )}

      <div className="space-y-1.5">
        <Label htmlFor="sign-name" className="text-sm">
          Nome completo
        </Label>
        <Input
          id="sign-name"
          value={fullName}
          onChange={(event) => setFullName(event.target.value)}
          placeholder="Digite seu nome completo"
          autoComplete="name"
          maxLength={160}
        />
      </div>

      <div className="space-y-1.5">
        <Label className="text-sm">Sua assinatura</Label>
        <SignaturePad onChange={setSignatureDataUrl} disabled={loading} />
      </div>

      <div className="flex items-start gap-3">
        <Checkbox id="accept-terms" checked={accepted} onCheckedChange={(value) => setAccepted(!!value)} />
        <Label htmlFor="accept-terms" className="text-xs font-normal leading-relaxed text-muted-foreground">
          {consentText}
        </Label>
      </div>

      <Button
        onClick={handleSign}
        disabled={!canSign || loading}
        size="lg"
        className="w-full bg-[#7C3AED] hover:bg-[#6D28D9] text-white"
      >
        {loading ? "Assinando..." : "Assinar documento"}
      </Button>
      <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
        <ShieldCheck className="size-3.5" />
        Registramos data, hora, IP, aparelho e um código do texto assinado. Você recebe a cópia por e-mail.
      </p>
    </div>
  );
}

// ─── Success state ────────────────────────────────────────────────────────────

function SignedSuccess({ signerName, hasEmail }: { signerName: string; hasEmail: boolean }) {
  return (
    <div className="flex flex-col items-center gap-3 py-8 text-center">
      <div className="size-16 rounded-full bg-success/15 dark:bg-success/15 flex items-center justify-center">
        <CheckCircle2 className="size-8 text-success" />
      </div>
      <div>
        <p className="font-bold text-lg">Assinado com sucesso!</p>
        <p className="text-sm text-muted-foreground mt-1">
          {signerName}, sua assinatura foi registrada.
        </p>
        <p className="text-xs text-muted-foreground mt-1">
          {hasEmail
            ? "Enviamos uma cópia para o seu e-mail."
            : "Use o botão Baixar PDF para guardar uma cópia."}
        </p>
      </div>
    </div>
  );
}

// ─── Main view ────────────────────────────────────────────────────────────────

export function PublicContractView({ contract }: { contract: Contract }) {
  const currentSigner = contract.signers.find((s) => s.token === contract.currentSignerToken);
  const alreadySigned = !!currentSigner?.signed_at;

  const [signed, setSigned] = useState(alreadySigned);

  const logo = contract.settings?.logoUrl ?? contract.organization.logo;
  const contractTitle =
    contract.proposal?.title ?? `Contrato #${String(contract.number).padStart(4, "0")}`;

  // Document title for PDF
  useEffect(() => {
    const prev = document.title;
    const orgSlug = contract.organization.name.replace(/\s+/g, "_").replace(/[^a-zA-Z0-9_]/g, "");
    document.title = `${orgSlug}_Contrato_${String(contract.number).padStart(4, "0")}`;
    return () => { document.title = prev; };
  }, [contract.organization.name, contract.number]);

  // Recarrega para mostrar o texto congelado e a imagem da assinatura no documento (spec 0189, RF-8 e RF-13).
  const handleSigned = () => {
    setSigned(true);
    window.setTimeout(() => window.location.reload(), 2500);
  };

  return (
    <div className="min-h-screen bg-muted dark:bg-background print:bg-white">
      {/* Print running elements */}
      <PrintHeader logo={logo} orgName={contract.organization.name} number={contract.number} />
      <PrintFooter orgName={contract.organization.name} />

      {/* Floating PDF button */}
      <button
        onClick={() => window.print()}
        className="forge-pdf-btn fixed bottom-6 right-6 z-50 flex items-center gap-2 bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-sm font-semibold px-4 py-2.5 rounded-xl shadow-xl shadow-info/30 transition-all hover:scale-105 active:scale-95"
      >
        <Download className="size-4" /> Baixar PDF
      </button>

      <div className="max-w-3xl mx-auto py-8 px-4 space-y-4">

        {/* ── Header card ──────────────────────────────────────────────────── */}
        <div className="forge-avoid-break bg-white dark:bg-card rounded-2xl shadow-sm border border-border overflow-hidden">
          {/* Letterhead or default */}
          {contract.settings?.letterheadHeader ? (
            <div
              className="px-8 py-4 border-b"
              dangerouslySetInnerHTML={{ __html: contract.settings.letterheadHeader }}
            />
          ) : (
            <div className="flex items-center gap-4 px-8 py-6 border-b bg-gradient-to-r from-[#7C3AED]/10 to-transparent">
              {logo && <img src={logo} alt="Logo" className="h-12 object-contain" />}
              <p className="font-black text-lg">{contract.organization.name}</p>
            </div>
          )}

          {/* Contract meta */}
          <div className="px-8 py-6 space-y-3">
            <div className="flex items-start justify-between flex-wrap gap-2">
              <div>
                <p className="text-xs font-mono text-muted-foreground flex items-center gap-1">
                  <FileText className="size-3" /> CONTRATO #{String(contract.number).padStart(4, "0")}
                </p>
                <h1 className="text-2xl font-black mt-1 leading-tight">{contractTitle}</h1>
              </div>
              <span className={cn(
                "text-xs font-bold px-2.5 py-1 rounded-full uppercase tracking-wide",
                contract.status === "ATIVO"
                  ? "bg-success/15 text-success dark:bg-success/15 dark:text-success"
                  : contract.status === "ENCERRADO"
                  ? "bg-destructive/15 text-destructive dark:bg-destructive/15 dark:text-destructive"
                  : "bg-muted text-muted-foreground"
              )}>
                {contract.status}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-1">
              <div className="bg-muted/40 rounded-xl p-3">
                <p className="text-[10px] text-muted-foreground uppercase tracking-wide mb-0.5">Valor</p>
                <p className="font-bold text-[#7C3AED] text-sm">{fmtBRL(contract.value)}</p>
              </div>
              <div className="bg-muted/40 rounded-xl p-3">
                <p className="text-[10px] text-muted-foreground uppercase tracking-wide mb-0.5">Início</p>
                <p className="font-semibold text-sm">{fmtDate(contract.startDate)}</p>
              </div>
              <div className="bg-muted/40 rounded-xl p-3">
                <p className="text-[10px] text-muted-foreground uppercase tracking-wide mb-0.5">Término</p>
                <p className="font-semibold text-sm">{fmtDate(contract.endDate)}</p>
              </div>
            </div>

            {contract.proposal?.client && (
              <p className="text-sm text-muted-foreground pt-1">
                Parte contratante:{" "}
                <strong className="text-foreground">{contract.proposal.client.name}</strong>
              </p>
            )}
          </div>
        </div>

        {/* ── Contract content ─────────────────────────────────────────────── */}
        {contract.content && (
          <div className="forge-avoid-break bg-white dark:bg-card rounded-2xl shadow-sm border border-border px-8 py-6">
            <h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-widest mb-4 flex items-center gap-2">
              <FileText className="size-3.5" /> Termos do Contrato
            </h2>
            <div
              className="prose prose-sm dark:prose-invert max-w-none text-sm leading-relaxed whitespace-pre-wrap"
              dangerouslySetInnerHTML={{ __html: contract.content }}
            />
            <SignatureBlock signers={contract.signers} />
          </div>
        )}

        {/* ── Signers status ───────────────────────────────────────────────── */}
        <div className="forge-avoid-break forge-no-print bg-white dark:bg-card rounded-2xl shadow-sm border border-border px-8 py-6">
          <h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-widest mb-4 flex items-center gap-2">
            <User className="size-3.5" /> Assinantes
          </h2>
          <SignersPanel signers={contract.signers} />
        </div>

        {/* ── Signature action ─────────────────────────────────────────────── */}
        <div className="bg-white dark:bg-card rounded-2xl shadow-sm border border-border px-8 py-6 space-y-6">

          {signed ? (
            <SignedSuccess
              signerName={currentSigner?.name ?? ""}
              hasEmail={!!(currentSigner?.email || contract.clientEmail)}
            />
          ) : alreadySigned ? (
            <div className="flex flex-col items-center gap-2 py-6 text-center">
              <FileCheck2 className="size-10 text-muted-foreground" />
              <p className="font-semibold">Você já assinou este contrato</p>
              <p className="text-sm text-muted-foreground">
                Assinatura registrada em{" "}
                {currentSigner?.signed_at ? fmtDateTime(currentSigner.signed_at) : "—"}
              </p>
            </div>
          ) : (
            <div className="space-y-5 forge-no-print">
              <div>
                <h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-widest mb-1 flex items-center gap-2">
                  <PenLine className="size-3.5" /> Sua Assinatura
                </h2>
                <p className="text-xs text-muted-foreground">
                  Leia o documento acima e assine no quadro abaixo
                </p>
              </div>

              {contract.mustWaitForClient ? (
                <p className="rounded-xl border border-border bg-muted/30 p-4 text-sm text-muted-foreground">
                  Este documento ainda precisa dos dados do cliente. A sua assinatura fica liberada depois que o
                  cliente assinar.
                </p>
              ) : (
                <SignPanel
                  contractId={contract.id}
                  token={contract.currentSignerToken}
                  defaultName={currentSigner?.name ?? ""}
                  missingClientFields={contract.missingClientFields}
                  consentText={contract.consentText}
                  onSigned={handleSigned}
                />
              )}
            </div>
          )}
        </div>

        {/* ── Footer ───────────────────────────────────────────────────────── */}
        <div className="forge-avoid-break bg-white dark:bg-card rounded-2xl shadow-sm border border-border overflow-hidden">
          {contract.settings?.letterheadFooter ? (
            <div
              className="px-8 py-4"
              dangerouslySetInnerHTML={{ __html: contract.settings.letterheadFooter }}
            />
          ) : (
            <div className="px-8 py-4 text-xs text-muted-foreground text-center">
              {contract.organization.name} — Assinatura digital via FORGE · ÓRBITA®
            </div>
          )}
        </div>

      </div>
    </div>
  );
}
