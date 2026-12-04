import { cn } from "@/lib/utils";

/** Logo da empresa, ou as iniciais quando ela não tem logo (chat unificado, spec 0160). */
export function OrganizationLogo({
  organization,
  className,
}: {
  organization: { name: string; logo: string | null };
  className?: string;
}) {
  if (organization.logo) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={organization.logo} alt="" className={cn("shrink-0 rounded-sm object-cover", className)} />;
  }
  return (
    <span
      className={cn(
        "flex shrink-0 items-center justify-center rounded-sm bg-muted font-semibold text-muted-foreground",
        className,
      )}
    >
      {organization.name.trim().slice(0, 2).toUpperCase()}
    </span>
  );
}
