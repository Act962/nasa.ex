"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { MicIcon, MicOffIcon, PhoneIcon, PhoneOffIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";
import { pusherClient } from "@/lib/pusher";
import { cn } from "@/lib/utils";
import {
  HUMAN_CALL_EVENTS,
  type HumanCallEndedPayload,
  type HumanCallRingingPayload,
  type HumanCallTakenPayload,
} from "../../lib/human-call/human-call-events";
import { startBrowserCallAudio, startRingtone, type BrowserCallAudio } from "../../lib/human-call/browser-call-audio";
import { useAnswerHumanCall, useDeclineHumanCall, useGiveUpHumanCall, useHangUpHumanCall } from "../../hooks/use-human-call";

// Toque e controles da ligação do WhatsApp em qualquer tela do Órbita, no computador e no celular (spec 0202, RF-4 a RF-9).

type ActiveCall = HumanCallRingingPayload & { answeredAt: number };

function formatElapsed(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  return `${String(minutes).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

export function HumanCallRinger() {
  const { data: session } = authClient.useSession();
  const userId = session?.user?.id ?? null;
  const [ringing, setRinging] = useState<HumanCallRingingPayload | null>(null);
  const [active, setActive] = useState<ActiveCall | null>(null);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const audioRef = useRef<BrowserCallAudio | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const activeMessageIdRef = useRef<string | null>(null);

  const answerMutation = useAnswerHumanCall();
  const declineMutation = useDeclineHumanCall();
  const giveUpMutation = useGiveUpHumanCall();
  const hangUpMutation = useHangUpHumanCall();

  const closeAudio = useCallback(() => {
    audioRef.current?.close();
    audioRef.current = null;
    activeMessageIdRef.current = null;
    setActive(null);
    setIsMuted(false);
    setElapsedSeconds(0);
  }, []);

  useEffect(() => {
    if (!userId) return;
    // Outro componente cancela e refaz a assinatura deste mesmo canal; escutar no cliente inteiro não perde o evento.
    pusherClient.subscribe(`private-user-${userId}`);
    const onRinging = (payload: HumanCallRingingPayload) => {
      if (activeMessageIdRef.current) return;
      setRinging(payload);
    };
    const onTaken = (payload: HumanCallTakenPayload) => {
      setRinging((current) => {
        if (current?.messageId === payload.messageId && payload.answeredByUserId !== userId) {
          toast.info(`${payload.answeredByName} atendeu a ligação.`);
          return null;
        }
        return current;
      });
    };
    const onEnded = (payload: HumanCallEndedPayload) => {
      setRinging((current) => (current?.messageId === payload.messageId ? null : current));
      if (activeMessageIdRef.current === payload.messageId) {
        toast.info(payload.status === "completed" ? "A ligação terminou." : "A ligação caiu.");
        closeAudio();
      }
    };
    pusherClient.bind(HUMAN_CALL_EVENTS.ringing, onRinging);
    pusherClient.bind(HUMAN_CALL_EVENTS.taken, onTaken);
    pusherClient.bind(HUMAN_CALL_EVENTS.ended, onEnded);
    return () => {
      pusherClient.unbind(HUMAN_CALL_EVENTS.ringing, onRinging);
      pusherClient.unbind(HUMAN_CALL_EVENTS.taken, onTaken);
      pusherClient.unbind(HUMAN_CALL_EVENTS.ended, onEnded);
    };
  }, [userId, closeAudio]);

  useEffect(() => {
    if (!ringing) return;
    const stopRingtone = startRingtone();
    const msUntilGiveUp = Math.max(0, ringing.ringUntil - Date.now());
    const timeout = window.setTimeout(() => {
      giveUpMutation.mutate({ messageId: ringing.messageId });
      setRinging((current) => (current?.messageId === ringing.messageId ? null : current));
    }, msUntilGiveUp + 500);
    return () => {
      stopRingtone();
      window.clearTimeout(timeout);
    };
    // giveUpMutation muda a cada render; o toque depende só da ligação.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ringing]);

  const hangUp = useCallback(() => {
    const messageId = activeMessageIdRef.current;
    if (!messageId) return;
    hangUpMutation.mutate({ messageId });
    closeAudio();
  }, [closeAudio, hangUpMutation]);

  useEffect(() => {
    if (!active) return;
    const interval = window.setInterval(() => {
      const seconds = Math.floor((Date.now() - active.answeredAt) / 1000);
      setElapsedSeconds(seconds);
      if (seconds >= active.maxMinutes * 60) {
        toast.info("A ligação chegou ao tempo máximo do funil.");
        hangUp();
      }
    }, 1000);
    return () => window.clearInterval(interval);
  }, [active, hangUp]);

  const answer = async () => {
    if (!ringing || !remoteAudioRef.current) return;
    const call = ringing;
    setIsConnecting(true);
    try {
      const audio = await startBrowserCallAudio(call.sdpOffer, remoteAudioRef.current);
      audioRef.current = audio;
      activeMessageIdRef.current = call.messageId;
      await answerMutation.mutateAsync({ messageId: call.messageId, sdpAnswer: audio.sdpAnswer });
      audio.onDisconnected(() => {
        if (activeMessageIdRef.current === call.messageId) {
          toast.warning("O áudio caiu. A ligação foi encerrada.");
          hangUp();
        }
      });
      setRinging(null);
      setActive({ ...call, answeredAt: Date.now() });
    } catch (answerError) {
      audioRef.current?.close();
      audioRef.current = null;
      activeMessageIdRef.current = null;
      setRinging(null);
      const isMicrophoneBlocked = answerError instanceof DOMException && answerError.name === "NotAllowedError";
      toast.error(
        isMicrophoneBlocked
          ? "O navegador bloqueou o microfone. Libere o microfone para o Órbita e atenda de novo."
          : answerError instanceof Error
            ? answerError.message
            : "Não foi possível atender.",
        { duration: 10000 },
      );
    } finally {
      setIsConnecting(false);
    }
  };

  const decline = () => {
    if (!ringing) return;
    const { messageId, ringUntil } = ringing;
    declineMutation.mutate({ messageId });
    // Quem recusou ainda fecha o toque no fim do tempo: quem tocou para colegas sem o Órbita aberto não fica tocando para sempre.
    window.setTimeout(() => giveUpMutation.mutate({ messageId }), Math.max(0, ringUntil - Date.now()) + 500);
    setRinging(null);
  };

  return (
    <>
      <audio ref={remoteAudioRef} autoPlay className="hidden" />
      {ringing && !active && (
        <div
          role="alertdialog"
          aria-label="Ligação do WhatsApp"
          className={cn(
            "fixed z-[100] flex flex-col gap-4 border bg-background p-5 shadow-2xl",
            "inset-0 items-center justify-center sm:inset-auto sm:bottom-24 sm:right-6 sm:w-80 sm:items-stretch sm:rounded-2xl",
          )}
        >
          <div className="flex flex-col items-center gap-2 text-center sm:items-start sm:text-left">
            <span className="flex size-14 animate-pulse items-center justify-center rounded-full bg-success/15 sm:size-10">
              <PhoneIcon className="size-7 text-success sm:size-5" />
            </span>
            <p className="text-xs text-muted-foreground">Ligação do WhatsApp{ringing.trackingName ? ` · ${ringing.trackingName}` : ""}</p>
            <p className="text-2xl font-semibold sm:text-lg">{ringing.leadName}</p>
            <p className="text-sm text-muted-foreground">{ringing.callerPhone}</p>
          </div>
          <div className="flex w-full gap-3">
            <Button variant="destructive" className="h-14 flex-1 sm:h-10" onClick={decline} disabled={isConnecting}>
              <PhoneOffIcon className="mr-2 size-4" /> Recusar
            </Button>
            <Button className="h-14 flex-1 bg-success text-white hover:bg-success/90 sm:h-10" onClick={answer} disabled={isConnecting}>
              <PhoneIcon className="mr-2 size-4" /> {isConnecting ? "Conectando…" : "Atender"}
            </Button>
          </div>
        </div>
      )}
      {active && (
        <div
          role="dialog"
          aria-label="Ligação em andamento"
          className="fixed inset-x-3 bottom-3 z-[100] flex items-center gap-3 rounded-2xl border bg-background p-3 shadow-2xl sm:inset-x-auto sm:right-6 sm:bottom-24 sm:w-96"
        >
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-success/15">
            <PhoneIcon className="size-5 text-success" />
          </span>
          <div className="min-w-0 flex-1">
            <Link href={`/tracking-chat/${active.conversationId}`} className="block truncate font-medium hover:underline">
              {active.leadName}
            </Link>
            <p className="text-xs tabular-nums text-muted-foreground">{formatElapsed(elapsedSeconds)}</p>
          </div>
          <Button
            size="icon"
            variant={isMuted ? "secondary" : "outline"}
            aria-label={isMuted ? "Ligar o microfone" : "Mudo"}
            onClick={() => {
              audioRef.current?.setMuted(!isMuted);
              setIsMuted(!isMuted);
            }}
          >
            {isMuted ? <MicOffIcon className="size-4" /> : <MicIcon className="size-4" />}
          </Button>
          <Button size="icon" variant="destructive" aria-label="Desligar" onClick={hangUp}>
            <PhoneOffIcon className="size-4" />
          </Button>
        </div>
      )}
    </>
  );
}
