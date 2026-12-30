// Câmera escolhida no próprio aparelho (spec 0211, seção 3.1): cada totem tem as suas, então fica no navegador.

const CAMERA_KEY = "orbita-play:camera";
const FALLBACK_KEY = "orbita-play:camera-fallback";

export type CameraOption = { id: string; label: string };

export function getChosenCameraId(): string | null {
  try {
    return window.localStorage.getItem(CAMERA_KEY);
  } catch {
    return null;
  }
}

export function setChosenCameraId(cameraId: string | null) {
  try {
    if (cameraId) window.localStorage.setItem(CAMERA_KEY, cameraId);
    else window.localStorage.removeItem(CAMERA_KEY);
    window.localStorage.removeItem(FALLBACK_KEY);
  } catch {
    // Navegador sem armazenamento: usa a câmera padrão.
  }
}

/** A câmera escolhida não abriu e o totem usou outra: o aviso aparece nos ajustes. */
export function markCameraFallback(hasFallenBack: boolean) {
  try {
    if (hasFallenBack) window.localStorage.setItem(FALLBACK_KEY, "1");
    else window.localStorage.removeItem(FALLBACK_KEY);
  } catch {
    // ignora
  }
}

export function hasCameraFallback() {
  try {
    return window.localStorage.getItem(FALLBACK_KEY) === "1";
  } catch {
    return false;
  }
}

/** Lista as câmeras. Alguns navegadores só dão o nome depois da primeira permissão: pede uma vez se precisar. */
export async function listCameras(): Promise<CameraOption[]> {
  if (!navigator.mediaDevices?.enumerateDevices) return [];
  let devices = (await navigator.mediaDevices.enumerateDevices()).filter((device) => device.kind === "videoinput");
  if (devices.length && devices.every((device) => !device.label) && navigator.mediaDevices.getUserMedia) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      stream.getTracks().forEach((track) => track.stop());
      devices = (await navigator.mediaDevices.enumerateDevices()).filter((device) => device.kind === "videoinput");
    } catch {
      // Sem permissão: segue com os nomes vazios.
    }
  }
  return devices.map((device, index) => ({ id: device.deviceId, label: device.label || `Câmera ${index + 1}` }));
}

/** Abre a câmera escolhida; se ela não existir mais, abre a padrão e marca o aviso. */
export async function openCameraStream(facingMode: "user" | "environment"): Promise<MediaStream> {
  const size = { width: { ideal: 1920 }, height: { ideal: 1080 } };
  const chosenId = getChosenCameraId();
  if (chosenId) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { deviceId: { exact: chosenId }, ...size }, audio: false });
      markCameraFallback(false);
      return stream;
    } catch {
      markCameraFallback(true);
    }
  }
  return navigator.mediaDevices.getUserMedia({ video: { facingMode, ...size }, audio: false });
}
