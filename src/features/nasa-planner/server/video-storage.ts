import "server-only";
import { readFile } from "fs/promises";
import { join, normalize } from "path";
import { GetObjectCommand } from "@aws-sdk/client-s3";
import { S3 } from "@/lib/s3-client";
import { isLocalUploadEnabled, LOCAL_UPLOAD_PREFIX } from "@/features/external-ai/server/local-upload";

// O `videoKey` do post pode ser a chave do R2 (upload pela tela) ou o link
// público dela (vídeo anexado pelo MCP, spec 0177). Só lê do armazenamento do
// ÓRBITA: link de outro site nunca é baixado aqui.

export interface StoredVideo {
  bytes: Uint8Array;
  contentType: string;
  extension: string;
}

function publicStorageHost(): string | null {
  const publicBase = process.env.NEXT_PUBLIC_S3_BUCKET_CONSTRUCTOR_URL;
  if (!publicBase || publicBase === "undefined") return null;
  return publicBase.replace(/^https?:\/\//, "").replace(/\/+$/, "").split("/")[0].toLowerCase();
}

type VideoLocation = { kind: "bucket"; key: string } | { kind: "local"; relativePath: string } | null;

export function resolveVideoLocation(videoKey: string): VideoLocation {
  if (!videoKey.startsWith("http") && !videoKey.startsWith("/")) return { kind: "bucket", key: videoKey };

  let pathname: string;
  let hostname: string | null = null;
  try {
    const url = new URL(videoKey, "http://local.invalid");
    pathname = decodeURIComponent(url.pathname);
    if (videoKey.startsWith("http")) hostname = url.hostname.toLowerCase();
  } catch {
    return null;
  }
  const relativePath = pathname.replace(/^\/+/, "");
  if (!relativePath || relativePath.includes("..")) return null;

  if (hostname && hostname === publicStorageHost()) return { kind: "bucket", key: relativePath };
  if (relativePath.startsWith(LOCAL_UPLOAD_PREFIX) && isLocalUploadEnabled()) return { kind: "local", relativePath };
  return null;
}

export async function readStoredVideo(videoKey: string): Promise<StoredVideo | null> {
  const location = resolveVideoLocation(videoKey);
  if (!location) return null;
  const extension = (location.kind === "bucket" ? location.key : location.relativePath).split(".").pop()?.toLowerCase() ?? "mp4";

  if (location.kind === "local") {
    const publicDir = join(process.cwd(), "public");
    const filePath = normalize(join(publicDir, location.relativePath));
    if (!filePath.startsWith(publicDir)) return null;
    const bytes = await readFile(filePath).catch(() => null);
    return bytes ? { bytes: new Uint8Array(bytes), contentType: `video/${extension === "mov" ? "quicktime" : extension}`, extension } : null;
  }

  const object = await S3.send(new GetObjectCommand({ Bucket: process.env.NEXT_PUBLIC_S3_BUCKET_NAME_IMAGES!, Key: location.key }));
  const bytes = await object.Body?.transformToByteArray();
  return bytes ? { bytes, contentType: object.ContentType ?? "video/mp4", extension } : null;
}
