// Áudio direto entre o navegador e a Meta (spec 0202, RF-6). A Meta é ICE-lite, então o navegador conecta sozinho.

const ICE_GATHERING_TIMEOUT_MS = 3000;
const STUN_SERVERS: RTCIceServer[] = [{ urls: "stun:stun.l.google.com:19302" }];

export interface BrowserCallAudio {
  sdpAnswer: string;
  setMuted: (isMuted: boolean) => void;
  close: () => void;
  onDisconnected: (listener: () => void) => void;
}

function waitForIceGathering(peerConnection: RTCPeerConnection): Promise<void> {
  if (peerConnection.iceGatheringState === "complete") return Promise.resolve();
  return new Promise((resolve) => {
    const timeout = window.setTimeout(resolve, ICE_GATHERING_TIMEOUT_MS);
    peerConnection.addEventListener("icegatheringstatechange", () => {
      if (peerConnection.iceGatheringState === "complete") {
        window.clearTimeout(timeout);
        resolve();
      }
    });
  });
}

export async function startBrowserCallAudio(sdpOffer: string, remoteAudio: HTMLAudioElement): Promise<BrowserCallAudio> {
  const microphone = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  const peerConnection = new RTCPeerConnection({ iceServers: STUN_SERVERS });
  microphone.getTracks().forEach((track) => peerConnection.addTrack(track, microphone));
  peerConnection.ontrack = (trackEvent) => {
    remoteAudio.srcObject = trackEvent.streams[0] ?? new MediaStream([trackEvent.track]);
    void remoteAudio.play().catch(() => undefined);
  };
  await peerConnection.setRemoteDescription({ type: "offer", sdp: sdpOffer });
  const answer = await peerConnection.createAnswer();
  await peerConnection.setLocalDescription(answer);
  await waitForIceGathering(peerConnection);

  const disconnectListeners: Array<() => void> = [];
  peerConnection.addEventListener("connectionstatechange", () => {
    if (peerConnection.connectionState === "failed" || peerConnection.connectionState === "closed") {
      disconnectListeners.forEach((listener) => listener());
    }
  });

  return {
    sdpAnswer: peerConnection.localDescription?.sdp ?? answer.sdp ?? "",
    setMuted: (isMuted) => microphone.getAudioTracks().forEach((track) => (track.enabled = !isMuted)),
    close: () => {
      microphone.getTracks().forEach((track) => track.stop());
      peerConnection.close();
      remoteAudio.srcObject = null;
    },
    onDisconnected: (listener) => disconnectListeners.push(listener),
  };
}

/** Toque de chamada sem arquivo de som: dois bipes a cada 2 s. */
export function startRingtone(): () => void {
  const AudioContextClass = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextClass) return () => undefined;
  const audioContext = new AudioContextClass();
  const beep = (startsAt: number) => {
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.frequency.value = 440;
    gain.gain.setValueAtTime(0.15, startsAt);
    gain.gain.exponentialRampToValueAtTime(0.001, startsAt + 0.4);
    oscillator.connect(gain).connect(audioContext.destination);
    oscillator.start(startsAt);
    oscillator.stop(startsAt + 0.4);
  };
  const ring = () => {
    beep(audioContext.currentTime);
    beep(audioContext.currentTime + 0.5);
  };
  ring();
  const interval = window.setInterval(ring, 2000);
  return () => {
    window.clearInterval(interval);
    void audioContext.close();
  };
}
