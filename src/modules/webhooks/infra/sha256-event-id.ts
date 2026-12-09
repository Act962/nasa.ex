import { createHash } from "node:crypto";
import type { EventIdFactory } from "../ports";

export const sha256EventIds: EventIdFactory = {
  fromSource: (source) => `evt_${createHash("sha256").update(source).digest("base64url").slice(0, 24)}`,
};
