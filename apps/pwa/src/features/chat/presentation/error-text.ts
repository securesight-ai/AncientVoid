import { tChat } from "../i18n.ts";

/** Der Satz zur Fehlermeldung. Lehnt der Hub eine Einstellung ab, gehört sein Grund dazu (sim/P0081); sonst bliebe er technisch. */
export function errorText({ key, detail }: { key: string; detail?: string }): string {
  const text = tChat(key as "chat.off");
  return key === "chat.settings_failed" && detail ? `${text} ${detail}` : text;
}
