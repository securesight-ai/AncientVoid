/** Zwei Blätter versetzt übereinander — die Ablage ist ein Stapel, keine Zeilenliste. */
export function ShelfGlyph() {
  return (
    <svg viewBox="0 0 24 24" width={20} height={20} fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <rect x="8.5" y="4.5" width="11" height="11" rx="2.5" />
      <path d="M15.5 19.5h-9a2.5 2.5 0 0 1-2.5-2.5v-9" />
    </svg>
  );
}
