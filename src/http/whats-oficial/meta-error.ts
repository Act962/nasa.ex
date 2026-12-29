import type { MetaApiError } from "./types";

/** Campos da recusa da Meta anexados pelo `graphFetch` (`error.metaError`), ou `null` quando o erro não veio da Meta. */
export interface MetaErrorDetails {
  code: number | null;
  subcode: number | null;
  fbtraceId: string | null;
  detail: string;
}

export function readMetaError(error: unknown): MetaErrorDetails | null {
  const metaError = (error as { metaError?: MetaApiError["error"] } | null)?.metaError;
  if (!metaError) return null;
  return {
    code: typeof metaError.code === "number" ? metaError.code : null,
    subcode: typeof metaError.error_subcode === "number" ? metaError.error_subcode : null,
    fbtraceId: typeof metaError.fbtrace_id === "string" ? metaError.fbtrace_id : null,
    detail: metaError.error_user_msg ?? metaError.error_data?.details ?? metaError.message ?? "erro sem descrição",
  };
}
