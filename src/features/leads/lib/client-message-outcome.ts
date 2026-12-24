import { toast } from "sonner";

/** Diz a quem marcou o item se a mensagem do cliente saiu (spec 0193, RF-20). */
export function notifyClientMessageOutcome(outcome: { status: "sent" } | { status: "skipped"; reason: string } | null | undefined) {
  if (!outcome) return;
  if (outcome.status === "sent") toast.success("Mensagem enviada ao cliente");
  else toast.warning("Item concluído, mas a mensagem ao cliente não saiu", { description: outcome.reason });
}
