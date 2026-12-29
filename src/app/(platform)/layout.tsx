import { ModalProvider } from "@/components/providers/modal-provider";
import { requireAuth } from "@/lib/auth-utils";
import { HumanCallRinger } from "@/features/tracking-chat/components/human-call/human-call-ringer";
import { isHumanCallsEnabled } from "@/features/tracking-chat/lib/human-call/human-call-events";

export default async function RouteLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireAuth();

  return (
    <>
      <ModalProvider />
      {isHumanCallsEnabled() && <HumanCallRinger />}
      {children}
    </>
  );
}
