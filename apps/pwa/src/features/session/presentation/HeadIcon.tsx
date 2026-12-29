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
} as const;

export type HeadIconName = keyof typeof PATHS;

export function HeadIcon({ name, class: cls }: { name: HeadIconName; class?: string }) {
  return (
    <svg class={`head-icon${name === "mehr" ? " is-dots" : ""}${cls ? ` ${cls}` : ""}`} viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
