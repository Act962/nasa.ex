// Conferência da spec 0202 (ligação atendida pela equipe): catálogo de impedimentos da Meta e opções do funil.
import { describeMetaCallError, formatMetaCallIssue } from "../src/features/tracking-chat/lib/human-call/meta-call-errors";
import { parseAiCapabilities } from "../src/features/tracking-chat-ai/lib/capabilities";

let failures = 0;
function check(label: string, condition: boolean) {
  console.log(`${condition ? "✔" : "✘"} ${label}`);
  if (!condition) failures += 1;
}
const metaRefusal = (code: number, message: string) => Object.assign(new Error(message), { metaError: { code, message, fbtrace_id: "TRACE123" } });

check("CA-10 permissão do app → quem resolve é a Órbita", describeMetaCallError(metaRefusal(200, "Permissions error")).owner === "orbita");
check("CA-10 texto não é o cru da Meta", !formatMetaCallIssue(describeMetaCallError(metaRefusal(200, "Permissions error"))).includes("Permissions error"));
check("RF-15 token expirado → botão reconectar", describeMetaCallError(metaRefusal(190, "Session expired")).action === "reconnect_number");
check("RF-15 número restrito", describeMetaCallError(metaRefusal(131031, "Account locked")).key === "number_restricted");
check("RF-15 muitas tentativas → espera", describeMetaCallError(metaRefusal(130429, "Rate limit")).owner === "espera");
check("RF-15 oferta de áudio recusada", describeMetaCallError(metaRefusal(100, "Invalid SDP answer")).key === "sdp_rejected");
check("RF-15 \"service\" e \"device\" não viram erro de áudio", describeMetaCallError(metaRefusal(100, "Service not available for this device")).key === "unknown");
const unknownIssue = describeMetaCallError(metaRefusal(999999, "Algo novo"));
check("CA-12 desconhecido traz código e fbtrace", unknownIssue.key === "unknown" && formatMetaCallIssue(unknownIssue).includes("999999") && formatMetaCallIssue(unknownIssue).includes("TRACE123"));
check("RF-1 padrão continua Astro (nada muda para quem já usa)", parseAiCapabilities({}).voiceCallAnsweredBy === "astro");
check("RF-2 toque fora da faixa volta ao padrão", parseAiCapabilities({ voiceCallRingSeconds: 300 }).voiceCallRingSeconds === 25);
check("CA-14 gravação desligada por padrão", parseAiCapabilities({}).voiceCallRecord === false);
check("RF-19 motivo acima de 250 caracteres é descartado", parseAiCapabilities({ voiceCallRecordPurpose: "x".repeat(300) }).voiceCallRecordPurpose === "");

console.log(failures === 0 ? "\nTudo certo" : `\n${failures} falharam`);
process.exit(failures === 0 ? 0 : 1);
