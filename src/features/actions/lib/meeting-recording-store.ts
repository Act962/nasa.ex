import {
  createStore,
  del,
  delMany,
  get,
  keys,
  set,
  type UseStore,
} from "idb-keyval";

// Pedaços da gravação de reunião guardados no aparelho enquanto ela acontece
// (spec 0194, RF-2). Se a aba cair, a gravação é recuperada daqui.

export interface MeetingRecordingMeta {
  recordingId: string;
  /** Onde a gravação foi feita: `action:<id>` ou `new-action:<workspaceId>`. */
  scopeKey: string;
  /** Quem gravou: em computador compartilhado, a gravação não aparece para outra conta. */
  userId: string;
  mimeType: string;
  startedAt: number;
  updatedAt: number;
  durationSeconds: number;
  chunkCount: number;
}

const META_PREFIX = "meta:";
const CHUNK_PREFIX = "chunk:";

let recordingStore: UseStore | undefined;
function getRecordingStore(): UseStore | undefined {
  if (typeof indexedDB === "undefined") return undefined;
  recordingStore ??= createStore("orbita-meeting-recordings", "recordings");
  return recordingStore;
}

// ─── Gravação em uso ─────────────────────────────────────────────────────────
// Enquanto grava, envia ou espera a ação ser criada, uma trava do navegador segura
// a gravação. Ela cai sozinha se a aba morrer, e só então a oferta de salvar aparece.

const LOCK_PREFIX = "orbita-meeting-recording:";
/** Sem Web Locks: gravação com pedaço recente ainda está em andamento. */
const RECENT_UPDATE_MS = 30_000;
const heldRecordings = new Map<string, () => Promise<void>>();

/** Devolve `false` quando outra aba (ou outro envio nesta) já está com a gravação. */
export function holdRecording(recordingId: string): Promise<boolean> {
  if (heldRecordings.has(recordingId)) return Promise.resolve(false);
  if (!navigator.locks) {
    heldRecordings.set(recordingId, () => Promise.resolve());
    return Promise.resolve(true);
  }
  return new Promise((resolve) => {
    const lockLifetime: Promise<void> = navigator.locks
      .request(LOCK_PREFIX + recordingId, { ifAvailable: true }, (lock) => {
        if (!lock) {
          resolve(false);
          return;
        }
        return new Promise<void>((freeLock) => {
          heldRecordings.set(recordingId, async () => {
            freeLock();
            await lockLifetime;
          });
          resolve(true);
        });
      })
      .then(() => undefined)
      .catch(() => resolve(true));
  });
}

export async function releaseRecording(recordingId: string): Promise<void> {
  const free = heldRecordings.get(recordingId);
  heldRecordings.delete(recordingId);
  await free?.();
}

async function listRecordingsInUse(): Promise<Set<string>> {
  const inUse = new Set(heldRecordings.keys());
  const snapshot = await navigator.locks?.query().catch(() => undefined);
  for (const lock of snapshot?.held ?? []) {
    if (lock.name?.startsWith(LOCK_PREFIX))
      inUse.add(lock.name.slice(LOCK_PREFIX.length));
  }
  return inUse;
}

const chunkKey = (recordingId: string, index: number) =>
  `${CHUNK_PREFIX}${recordingId}:${String(index).padStart(6, "0")}`;

export async function saveRecordingChunk(
  meta: MeetingRecordingMeta,
  index: number,
  chunk: Blob,
): Promise<void> {
  const store = getRecordingStore();
  if (!store) return;
  await set(chunkKey(meta.recordingId, index), chunk, store);
  await set(`${META_PREFIX}${meta.recordingId}`, meta, store);
}

export async function listPendingRecordings(
  scopeKey: string,
  userId: string,
): Promise<MeetingRecordingMeta[]> {
  const store = getRecordingStore();
  if (!store) return [];
  const inUse = await listRecordingsInUse();
  const isInUse = (meta: MeetingRecordingMeta) =>
    inUse.has(meta.recordingId) ||
    (!navigator.locks && Date.now() - meta.updatedAt < RECENT_UPDATE_MS);
  const metaKeys = (await keys(store)).filter((key) =>
    String(key).startsWith(META_PREFIX),
  );
  const metas = await Promise.all(
    metaKeys.map((key) => get<MeetingRecordingMeta>(key, store)),
  );
  return metas
    .filter(
      (meta): meta is MeetingRecordingMeta =>
        !!meta &&
        meta.scopeKey === scopeKey &&
        meta.userId === userId &&
        meta.chunkCount > 0 &&
        !isInUse(meta),
    )
    .sort((first, second) => second.startedAt - first.startedAt);
}

export async function buildRecordingBlob(
  meta: MeetingRecordingMeta,
): Promise<Blob | null> {
  const store = getRecordingStore();
  if (!store) return null;
  const chunks: Blob[] = [];
  for (let index = 0; index < meta.chunkCount; index++) {
    const chunk = await get<Blob>(chunkKey(meta.recordingId, index), store);
    if (chunk) chunks.push(chunk);
  }
  return chunks.length > 0 ? new Blob(chunks, { type: meta.mimeType }) : null;
}

/** O áudio já está salvo (ou foi descartado): apaga a cópia e solta a trava. */
export async function dropRecording(recordingId: string): Promise<void> {
  await deleteRecording(recordingId).catch(() => undefined);
  await releaseRecording(recordingId);
}

async function deleteRecording(recordingId: string): Promise<void> {
  const store = getRecordingStore();
  if (!store) return;
  const recordingKeys = (await keys(store)).filter((key) =>
    String(key).startsWith(`${CHUNK_PREFIX}${recordingId}:`),
  );
  await delMany(recordingKeys, store);
  await del(`${META_PREFIX}${recordingId}`, store);
}
