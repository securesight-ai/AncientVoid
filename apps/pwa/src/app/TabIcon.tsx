/** Schlichte Strich-Icons (24er Raster) für die Icon-Leiste; die Beschriftung bleibt im DOM (sr-only), damit Rollen-Namen stabil sind. */
const PATHS = {
  chat: "M4 5h16v10H9l-5 4z",
  verlauf: "M4 6h16M4 12h16M4 18h10",
  bericht: "M5 20V10M12 20V4M19 20v-7",
  diff: "M4 8h8M8 4v8M14 18h8",
  suche: "M10.5 17a6.5 6.5 0 1 1 0-13 6.5 6.5 0 0 1 0 13zM15.5 15.5 20 20",
  scan: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 8.5v7M8.5 12h7",
  code: "M9 7l-5 5 5 5M15 7l5 5-5 5",
  umgebung: "M4 7l8-4 8 4v10l-8 4-8-4zM4 7l8 4 8-4M12 11v10",
  uebersicht: "M4 5h7v7H4zM13 5h7v4h-7zM13 11h7v8h-7zM4 14h7v5H4z",
  neu: "M12 5v14M5 12h14",
  entdeckt: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM15.5 8.5l-2 5-5 2 2-5z",
  medien: "M4 6h16v12H4zM10 9.5v5l4.5-2.5z",
  einstellungen: "M10 2h4l.5 2.5 2 .8 2.1-1.4 2.8 2.8L20 9l.7 1.5L23 11v3l-2.5.5-.8 2 1.4 2.1-2.8 2.8-2.1-1.4-1.7.6L14 23h-4l-.5-2.5-2-.8-2.1 1.4-2.8-2.8L4 16.2l-.7-1.7L1 14v-3l2.5-.5.8-2L3 6.4l2.8-2.8L8 5l1.5-.5Z M15.5 12.5a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0",
  regler: "M4 7h10M18 7h2M4 17h2M10 17h10M16 4v6M8 14v6",
  forge: "M7 4v10M7 14a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM17 10a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zm0 0v1c0 3-2 4-5 4H9",
  graph: "M5 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM12 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM19 17a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM6.5 15.5L10.5 10M14 8.5l3.5 5M7 19h10",
  git: "M6 4v16M6 8h6l4 4v8M10 12h4",
  datei: "M6 3h8l4 4v14H6zM14 3v4h4",
  swarms: "M12 4.7l3.64 2.1v4.2L12 13.1l-3.64-2.1V6.8zM8.36 11l3.64 2.1v4.2l-3.64 2.1-3.64-2.1v-4.2zM15.64 11l3.64 2.1v4.2l-3.64 2.1-3.64-2.1v-4.2zM12 8.9h.01",
  fabric: "M12 3.5L21 20H3zM8.2 12.5h7.6M6 16.5h12",
  automationen: "M12 3v5M12 21a9 9 0 1 1 0-18 9 9 0 0 1 0 18zM12 12l3.5-2M7 12h1M16 12h1M12 16h.01",
  notizen: "M7 3h10v14l-3.5 4L10 17H7zM10 8h5M10 12h5",
  mehr: "M5 12h.01M12 12h.01M19 12h.01",
  baum: "M4 4h6v4H4zM14 10h6v4h-6zM14 17h6v4h-6zM7 8v11h7M7 12h7",
  browser: "M3 5h18v14H3zM3 9h18M6 7h.01M9 7h.01",
  geraete: "M8 3h8v18H8zM11 18h2",
  terminal: "M4 5h16v14H4zM7 9l3 3-3 3M12 15h5",
  raster: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z",
  schirm: "M4 5h11v9H4zM8 18h3M9.5 14v4M18 8h2v9h-8",
  entwuerfe: "M4 4h16v16H4zM4 9h16M9 9v11",
  system: "M4 4h16v6H4zM4 14h16v6H4zM7.5 7h.01M7.5 17h.01M11 7h6M11 17h6",
  puls: "M3 12h4l2.5-6 4 12 2.5-6H21",
  netz: "M10 3h4v4h-4zM3 17h4v4H3zM17 17h4v4h-4zM12 7v5M5 17v-5h14v5",
} as const;

export type TabIconName = keyof typeof PATHS;

export function isTabIconName(value: string): value is TabIconName {
  return Object.hasOwn(PATHS, value);
}

export function TabIcon({ name }: { name: TabIconName }) {
  return (
    <svg class="tab-icon" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
