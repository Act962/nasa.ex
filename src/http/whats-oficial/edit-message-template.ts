"use server";
import { graphFetch } from "./client";
import type { EditMessageTemplateRequest } from "./types";

/** `POST /{template_id}` — o modelo volta para análise da Meta. */
export async function editMessageTemplate(
  accessToken: string,
  templateId: string,
  payload: EditMessageTemplateRequest,
): Promise<{ success: boolean }> {
  return graphFetch<{ success: boolean }>(`/${encodeURIComponent(templateId)}`, {
    method: "POST",
    accessToken,
    body: payload,
  });
}
