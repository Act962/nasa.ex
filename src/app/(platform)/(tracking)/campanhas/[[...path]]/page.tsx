import { redirect } from "next/navigation";

// Campanhas mora dentro do FlowAstro (spec 0186). Links antigos, notificações gravadas e favoritos continuam valendo.
export default async function LegacyCampanhasRedirect({
  params,
  searchParams,
}: {
  params: Promise<{ path?: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ path }, query] = await Promise.all([params, searchParams]);
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    for (const item of Array.isArray(value)
      ? value
      : value === undefined
        ? []
        : [value])
      search.append(key, item);
  }
  const suffix = path?.length
    ? `/${path.map(encodeURIComponent).join("/")}`
    : "";
  const queryString = search.toString();
  redirect(
    `/flowastro/campanhas${suffix}${queryString ? `?${queryString}` : ""}`,
  );
}
