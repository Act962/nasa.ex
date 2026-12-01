import { AnthropicIcon, GoogleIcon, OpenAIIcon } from "@/features/tracking-settings/components/provider-icons";
import { cn } from "@/lib/utils";

/** Logo e nome da IA nos filtros e listas do dashboard "Uso de IA" (spec 0155). */

const PROVIDER_VISUALS: Record<string, { label: string; Icon: typeof OpenAIIcon }> = {
  openai: { label: "OpenAI", Icon: OpenAIIcon },
  anthropic: { label: "Anthropic", Icon: AnthropicIcon },
  google: { label: "Google", Icon: GoogleIcon },
};

export function AiProviderLabel({ provider, className }: { provider: string; className?: string }) {
  const visual = PROVIDER_VISUALS[provider];
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      {visual && <visual.Icon className="size-3.5 shrink-0" />}
      {visual?.label ?? provider}
    </span>
  );
}
