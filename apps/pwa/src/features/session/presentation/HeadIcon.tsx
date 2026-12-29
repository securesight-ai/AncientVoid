/** Strich-Zeichen des Kopfs, ein Raster, eine Strichstärke. */
const PATHS = {
  chat: "M4.5 5.500h15v10.500H10L5.500 20v-4h-1z",
  diff: "M8 5v8M4 9h8M13 18h7",
  git: "M7 8.500v7M7 8.500a2.250 2.250 0 1 0 0-4.500 2.250 2.250 0 0 0 0 4.500ZM7 20a2.250 2.250 0 1 0 0-4.500A2.250 2.250 0 0 0 7 20ZM17 10.500A2.250 2.250 0 1 0 17 6a2.250 2.250 0 0 0 0 4.500Zm0 0c0 3-3 4-7.500 5.500",
  suche: "M11 17.500a6.500 6.500 0 1 0 0-13 6.500 6.500 0 0 0 0 13ZM16 16l4 4",
  terminal: "M5 7l5 5-5 5M12.500 18H19",
  mehr: "M6 12h.01M12 12h.01M18 12h.01",
  bericht: "M6 19V11M12 19V5M18 19v-6",
  graph: "M6 18.500a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM12 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM18 18.500a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM7 14.800 11 8.800M13 8.800l4 6",
  forge: "M12 20 4.500 14l2-8 3 5.500h5l3-5.500 2 8z",
  umgebung: "M4.500 8 12 4l7.500 4v8L12 20l-7.500-4zM4.500 8 12 12l7.500-4M12 12v8",
  geraete: "M8 4h8v16H8zM11 17h2",
  chevron: "M7 10l5 5 5-5",
  back: "M14.500 6l-6 6 6 6",
  check: "M5 12.500 10 17l9-10",
  stift: "M4.500 19.500l1-4L16 5l3 3L8.500 18.500zM14 7l3 3",
  idee: "M12 4l1.700 5.300L19 11l-5.300 1.700L12 18l-1.700-5.300L5 11l5.300-1.700zM18.500 16v4M16.500 18h4",
  nadel: "M9 4h6l-1 6 3 3.500H7L10 10zM12 13.500V20",
  erledigt: "M12 3.500a8.500 8.500 0 1 0 0 17 8.500 8.500 0 0 0 0-17ZM8.500 12.300l2.500 2.500 4.700-5.200",
  fenster: "M4.500 9.500v10h10M8.500 4.500h11v11h-11z",
  archiv: "M4 5h16v4H4zM5.500 9v10h13V9M10 13h4",
  papierkorb: "M5 7h14M10 7V4.500h4V7M7 7l1 12.500h8L17 7M10.500 10.500v5.500M13.500 10.500v5.500",
  aussehen: "M4 7h9M17 7h3M4 17h3M11 17h9M15 4.500v5M9 14.500v5",
  assistent: "M12 12a3.750 3.750 0 1 0 0-7.500 3.750 3.750 0 0 0 0 7.500ZM5 19.500c.6-3.300 3.400-5 7-5s6.400 1.700 7 5",
  profi: "M12 4l8 4-8 4-8-4zM4 12l8 4 8-4M4 16l8 4 8-4",
} as const;

export type HeadIconName = keyof typeof PATHS;

export function HeadIcon({ name, class: cls }: { name: HeadIconName; class?: string }) {
  return (
    <svg class={`head-icon${name === "mehr" ? " is-dots" : ""}${cls ? ` ${cls}` : ""}`} viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
