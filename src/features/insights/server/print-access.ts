import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/lib/auth";

/** Versões para imprimir ficam fora do menu do app, mas só para quem está logado na empresa do relatório. */
export async function requirePrintSession(returnPath: string) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) redirect(`/sign-in?callbackURL=${encodeURIComponent(returnPath)}`);
  const organizationId = session.session.activeOrganizationId;
  if (!organizationId) notFound();
  return { userId: session.user.id, organizationId };
}
