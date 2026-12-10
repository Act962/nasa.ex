import { z } from "zod";

export const wsSendChecklistGroupSchema = z
  .object({
    groupMode: z.enum(["CARD", "CUSTOM"]),
    groupJid: z.string().nullable(),
    groupName: z.string().nullable(),
    audience: z.enum(["INHERIT", "TEAM", "CLIENT"]),
    useAi: z.boolean(),
  })
  .refine((config) => config.groupMode === "CARD" || !!config.groupJid, {
    message: "Escolha o grupo",
    path: ["groupJid"],
  });

export type WsSendChecklistGroupConfig = z.infer<
  typeof wsSendChecklistGroupSchema
>;

export const DEFAULT_SEND_CHECKLIST_GROUP_CONFIG: WsSendChecklistGroupConfig = {
  groupMode: "CARD",
  groupJid: null,
  groupName: null,
  audience: "INHERIT",
  useAi: true,
};
