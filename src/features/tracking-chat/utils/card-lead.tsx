import { LeadSource } from "@/generated/prisma/enums";

export const colorsByTemperature: Record<
  string,
  { color: string; label: string }
> = {
  COLD: { color: "#3498db", label: "Frio" },
  WARM: { color: "#f1c40f", label: "Morno" },
  HOT: { color: "#e67e22", label: "Quente" },
  VERY_HOT: { color: "#e74c3c", label: "Muito Quente" },
};
export const LeadSourceColors: Record<
  LeadSource,
  { color: string; label: string }
> = {
  [LeadSource.WHATSAPP]:    { color: "#25D366", label: "WhatsApp" },
  [LeadSource.FORM]:        { color: "#3498db", label: "Formulário" },
  [LeadSource.AGENDA]:      { color: "#e67e22", label: "Agenda" },
  [LeadSource.DEFAULT]:     { color: "#95a5a6", label: "Padrão" },
  [LeadSource.OTHER]:       { color: "#9b59b6", label: "Outro" },
  [LeadSource.INSTAGRAM]:   { color: "#E1306C", label: "Instagram" },
  [LeadSource.TIKTOK]:      { color: "#010101", label: "TikTok" },
  [LeadSource.LINKEDIN]:    { color: "#0077B5", label: "LinkedIn" },
  [LeadSource.GMAIL]:       { color: "#EA4335", label: "Gmail" },
  [LeadSource.GOOGLE_MAPS]: { color: "#4285F4", label: "Google Maps" },
  [LeadSource.IN_CHAT]:     { color: "#8b5cf6", label: "In-Chat" },
  [LeadSource.ASTRO_CHAT]:  { color: "#7c3aed", label: "ASTRO CHAT" },
  [LeadSource.NERP_CATALOG]: { color: "#10b981", label: "Catálogo online" },
  [LeadSource.FACEBOOK]:    { color: "#1877F2", label: "Facebook" },
  [LeadSource.LINNKER]:     { color: "#0ea5e9", label: "Linnker" },
  [LeadSource.INSTAGRAM_COMMENT]: { color: "#E1306C", label: "Instagram post" },
  [LeadSource.ERP]: { color: "#0ea5e9", label: "Carteira do ERP" },
  [LeadSource.PLAY]: { color: "#f59e0b", label: "Órbita Play" },
};
