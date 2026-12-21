import { FlowAstroHubShell } from "@/features/attendance-flows/components/hub/flowastro-hub-shell";

// Central do atendimento (spec 0186): todas as abas do FlowAstro, menos o editor de fluxo.
export default function FlowAstroHubLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <FlowAstroHubShell>{children}</FlowAstroHubShell>;
}
