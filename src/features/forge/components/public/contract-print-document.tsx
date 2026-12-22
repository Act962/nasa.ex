"use client";

// Versão A4 do contrato para "Baixar PDF" (spec 0189, RF-14): texto corrido, sem os cartões da tela, e a rubrica de
// quem já assinou no rodapé de todas as páginas, como nos documentos assinados no ZapSign/DocuSign.

interface PrintSigner {
  name: string;
  signed_at: string | null;
  sign_method?: string;
  contentSha256?: string | null;
  signatureUrl?: string | null;
}

interface ContractPrintDocumentProps {
  orgName: string;
  logo: string | null;
  number: number;
  title: string;
  value: string;
  startDate: string;
  endDate: string;
  clientName: string | null;
  content: string | null;
  signers: PrintSigner[];
}

// Só existe no DOM da página do contrato: a margem zero não afeta a impressão das propostas.
// As margens do papel viram os espaços do thead/tfoot, que se repetem em todas as páginas.
const PRINT_CSS = `
.forge-contract-print { display: none; }
@media print {
  @page { size: A4 portrait; margin: 0; }
  html, body { background: #fff !important; }
  .forge-contract-screen, .forge-pdf-btn { display: none !important; }
  .forge-contract-print {
    display: block !important;
    color: #111827;
    font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
    font-size: 10.5pt;
    line-height: 1.5;
  }
  .forge-contract-print table.forge-print-frame { width: 100%; border-collapse: collapse; }
  .forge-contract-print thead { display: table-header-group; }
  .forge-contract-print tfoot { display: table-footer-group; }
  .forge-contract-print .forge-print-space-top { height: 24mm; }
  .forge-contract-print .forge-print-space-bottom { height: 32mm; }
  .forge-contract-print td.forge-print-body { padding: 0 18mm; vertical-align: top; }
  .forge-contract-print .forge-print-running-header {
    position: fixed; top: 0; left: 0; right: 0; height: 20mm;
    padding: 8mm 18mm 0; box-sizing: border-box;
    display: flex; align-items: center; justify-content: space-between;
    border-bottom: 0.5pt solid #e5e7eb; background: #fff;
  }
  .forge-contract-print .forge-print-running-footer {
    position: fixed; bottom: 0; left: 0; right: 0; height: 28mm;
    padding: 2mm 18mm 7mm; box-sizing: border-box;
    display: flex; align-items: flex-end; justify-content: space-between; gap: 6mm;
    border-top: 0.5pt solid #e5e7eb; background: #fff;
    font-size: 7.5pt; color: #6b7280;
  }
  .forge-contract-print .forge-print-rubricas { display: flex; gap: 5mm; align-items: flex-end; flex-wrap: wrap; }
  .forge-contract-print .forge-print-rubrica { display: flex; flex-direction: column; align-items: center; max-width: 40mm; }
  .forge-contract-print .forge-print-rubrica img { height: 11mm; max-width: 36mm; object-fit: contain; }
  .forge-contract-print .forge-print-rubrica span.forge-print-rubrica-name {
    border-top: 0.5pt solid #9ca3af; padding-top: 0.5mm; font-size: 6.5pt; white-space: nowrap;
    overflow: hidden; text-overflow: ellipsis; max-width: 40mm;
  }
  .forge-contract-print .forge-print-content p { margin: 0 0 2.2mm; }
  .forge-contract-print .forge-print-content img { max-width: 100%; break-inside: avoid; page-break-inside: avoid; }
  .forge-contract-print .forge-print-content table { width: 100%; border-collapse: collapse; }
  .forge-contract-print .forge-print-content tr { break-inside: avoid; page-break-inside: avoid; }
  .forge-contract-print .forge-print-avoid-break { break-inside: avoid; page-break-inside: avoid; }
}
`;

const fmtBRL = (value: string) => Number(value).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" });

const fmtDateTime = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });

const methodLabel = (method?: string) =>
  method === "drawn" ? "assinatura desenhada" : method === "govbr" ? "eletrônica (registro antigo)" : "eletrônica";

// Modelo em HTML (parágrafos) usa espaçamento normal; modelo em texto puro precisa das quebras de linha.
const isHtmlContent = (content: string) => /<(p|div|table|ul|ol|h[1-6]|br)[\s>/]/i.test(content);

function Rubrica({ signer }: { signer: PrintSigner }) {
  return (
    <div className="forge-print-rubrica">
      {signer.signatureUrl ? (
        <img src={signer.signatureUrl} alt={`Rubrica de ${signer.name}`} />
      ) : (
        <span style={{ fontFamily: "Georgia, serif", fontStyle: "italic", fontSize: "9pt" }}>{signer.name}</span>
      )}
      <span className="forge-print-rubrica-name">{signer.name}</span>
    </div>
  );
}

export function ContractPrintDocument(props: ContractPrintDocumentProps) {
  const contractNumber = String(props.number).padStart(4, "0");
  const signedSigners = props.signers.filter((signer) => signer.signed_at);
  const documentHash = signedSigners.find((signer) => signer.contentSha256)?.contentSha256 ?? null;

  return (
    <div className="forge-contract-print" aria-hidden="true">
      <style>{PRINT_CSS}</style>

      <div className="forge-print-running-header">
        <div style={{ display: "flex", alignItems: "center", gap: "3mm" }}>
          {props.logo && <img src={props.logo} alt="" style={{ height: "9mm", maxWidth: "30mm", objectFit: "contain" }} />}
          <strong style={{ fontSize: "10pt" }}>{props.orgName}</strong>
        </div>
        <span style={{ fontFamily: "monospace", fontSize: "8.5pt", color: "#6b7280" }}>CONTRATO Nº {contractNumber}</span>
      </div>

      <div className="forge-print-running-footer">
        <div className="forge-print-rubricas">
          {signedSigners.length > 0 ? (
            signedSigners.map((signer, signerIndex) => <Rubrica key={`${signer.name}-${signerIndex}`} signer={signer} />)
          ) : (
            <span>Documento ainda não assinado</span>
          )}
        </div>
        <div style={{ textAlign: "right" }}>
          <div>Contrato nº {contractNumber} · {props.orgName}</div>
          {documentHash && <div style={{ fontFamily: "monospace" }}>Registro {documentHash.slice(0, 16)}</div>}
        </div>
      </div>

      <table className="forge-print-frame">
        <thead>
          <tr>
            <td>
              <div className="forge-print-space-top" />
            </td>
          </tr>
        </thead>
        <tfoot>
          <tr>
            <td>
              <div className="forge-print-space-bottom" />
            </td>
          </tr>
        </tfoot>
        <tbody>
          <tr>
            <td className="forge-print-body">
              <div className="forge-print-avoid-break" style={{ marginBottom: "6mm" }}>
                <div style={{ fontSize: "14pt", fontWeight: 700 }}>{props.title}</div>
                <div style={{ fontSize: "9pt", color: "#4b5563", marginTop: "1mm" }}>
                  Valor: {fmtBRL(props.value)} · Início: {fmtDate(props.startDate)} · Término: {fmtDate(props.endDate)}
                  {props.clientName ? ` · Cliente: ${props.clientName}` : ""}
                </div>
              </div>

              {props.content && (
                <div
                  className="forge-print-content"
                  style={{ whiteSpace: isHtmlContent(props.content) ? "normal" : "pre-wrap" }}
                  dangerouslySetInnerHTML={{ __html: props.content }}
                />
              )}

              <div className="forge-print-avoid-break" style={{ marginTop: "10mm" }}>
                <div style={{ fontSize: "9pt", fontWeight: 700, letterSpacing: "0.05em", marginBottom: "4mm" }}>
                  REGISTRO DAS ASSINATURAS
                </div>
                {props.signers.map((signer, signerIndex) => (
                  <div
                    key={`${signer.name}-${signerIndex}`}
                    className="forge-print-avoid-break"
                    style={{ display: "flex", alignItems: "flex-end", gap: "6mm", marginBottom: "5mm" }}
                  >
                    <div style={{ width: "60mm", height: "16mm", borderBottom: "0.75pt solid #111827", display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
                      {signer.signed_at && signer.signatureUrl ? (
                        <img src={signer.signatureUrl} alt={`Assinatura de ${signer.name}`} style={{ maxHeight: "15mm", maxWidth: "58mm", objectFit: "contain" }} />
                      ) : null}
                    </div>
                    <div style={{ fontSize: "8.5pt", lineHeight: 1.35 }}>
                      <div style={{ fontWeight: 600 }}>{signer.name}</div>
                      {signer.signed_at ? (
                        <>
                          <div>Assinado em {fmtDateTime(signer.signed_at)} (horário de Brasília), por {methodLabel(signer.sign_method)}</div>
                          {signer.contentSha256 && (
                            <div style={{ fontFamily: "monospace", color: "#6b7280" }}>Registro (SHA-256): {signer.contentSha256}</div>
                          )}
                        </>
                      ) : (
                        <div style={{ color: "#6b7280" }}>Aguardando assinatura</div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}
