"use server";
import { graphFetch } from "./client";

/** `DELETE /{waba_id}/message_templates` com `hsm_id` + `name`: apaga só aquele idioma (só `name` apagaria todos). */
export async function deleteMessageTemplate(
  accessToken: string,
  wabaId: string,
  template: { id: string; name: string },
): Promise<{ success: boolean }> {
  const params = new URLSearchParams({ hsm_id: template.id, name: template.name });
  return graphFetch<{ success: boolean }>(
    `/${wabaId}/message_templates?${params.toString()}`,
    { method: "DELETE", accessToken },
  );
}
