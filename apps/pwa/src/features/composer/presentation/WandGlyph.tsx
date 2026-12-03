const glyph = {
  viewBox: "0 0 24 24",
  width: 20,
  height: 20,
  fill: "none",
  stroke: "currentColor",
  "stroke-width": 1.8,
  "stroke-linecap": "round",
  "stroke-linejoin": "round",
  "aria-hidden": true,
} as const;

/** Zauberstab mit Funken. */
export function WandGlyph() {
  return (
    <svg {...glyph}>
      <path d="M4 20 15 9M14 6l4 4M17.5 3v3M16 4.5h3M20.5 11v2M19.5 12h2M8 4v2M7 5h2" />
    </svg>
  );
}
