/** Zeichen der Eingabe: ein Raster, eine Strichstärke, dieselbe Handschrift wie im Kopf (`HeadIcon`). */
const PATHS = {
  gross: "M14.500 4.500h5v5M19.500 4.500l-6 6M9.500 19.500h-5v-5M4.500 19.500l6-6",
  klein: "M19.500 9.500h-5v-5M14.500 9.500l5-5M4.500 14.500h5v5M9.500 14.500l-5 5",
  leeren: "M7 7l10 10M17 7 7 17",
} as const;

export function ComposerGlyph({ name }: { name: keyof typeof PATHS }) {
  return (
    <svg class="composer-glyph" viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
