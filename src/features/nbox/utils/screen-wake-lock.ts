// Mantém a tela ligada durante um envio longo. No iPhone, a tela apaga sozinha e o Safari suspende a página,
// derrubando o envio no meio. Navegador sem suporte (ou que recusa) segue normal, sem a trava.

interface WakeLockHandle {
  release: () => Promise<void>;
}

interface WakeLockNavigator {
  wakeLock?: { request: (type: "screen") => Promise<WakeLockHandle> };
}

export function holdScreenAwake(): () => void {
  if (typeof navigator === "undefined") return () => {};
  const wakeLockApi = (navigator as Navigator & WakeLockNavigator).wakeLock;
  if (!wakeLockApi) return () => {};

  let wakeLock: WakeLockHandle | null = null;
  let isReleased = false;

  const acquire = async () => {
    if (isReleased || document.visibilityState !== "visible") return;
    try {
      const acquiredLock = await wakeLockApi.request("screen");
      // O envio pode ter terminado enquanto o pedido estava pendente: aí a trava chega tarde e é solta na hora.
      if (isReleased) {
        void acquiredLock.release().catch(() => null);
        return;
      }
      void wakeLock?.release().catch(() => null);
      wakeLock = acquiredLock;
    } catch {
      wakeLock = null;
    }
  };
  // O navegador solta a trava quando a aba some; ao voltar, pede de novo.
  const onVisibilityChange = () => {
    if (document.visibilityState === "visible") void acquire();
  };

  document.addEventListener("visibilitychange", onVisibilityChange);
  void acquire();

  return () => {
    isReleased = true;
    document.removeEventListener("visibilitychange", onVisibilityChange);
    void wakeLock?.release().catch(() => null);
    wakeLock = null;
  };
}
