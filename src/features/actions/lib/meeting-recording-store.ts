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
): Promise<MeetingRecordingMeta[]> {
  const store = getRecordingStore();
  if (!store) return [];
  const metaKeys = (await keys(store)).filter((key) =>
    String(key).startsWith(META_PREFIX),
  );
  const metas = await Promise.all(
    metaKeys.map((key) => get<MeetingRecordingMeta>(key, store)),
  );
  return metas
    .filter(
      (meta): meta is MeetingRecordingMeta =>
        !!meta && meta.scopeKey === scopeKey && meta.chunkCount > 0,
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

export async function deleteRecording(recordingId: string): Promise<void> {
  const store = getRecordingStore();
  if (!store) return;
  const recordingKeys = (await keys(store)).filter((key) =>
    String(key).startsWith(`${CHUNK_PREFIX}${recordingId}:`),
  );
  await delMany(recordingKeys, store);
  await del(`${META_PREFIX}${recordingId}`, store);
}
