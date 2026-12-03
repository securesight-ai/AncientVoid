/** Session-Reiter — lokal im Feature (P101 T101.11; zuvor workspace/content). */
export const SESSION_TABS = [
  "chat",
  "verlauf",
  "bericht",
  "diff",
  "graph",
  "git",
  "datei",
  "forge",
  "suche",
  "code",
  "umgebung",
] as const;
export type SessionTab = (typeof SESSION_TABS)[number];
