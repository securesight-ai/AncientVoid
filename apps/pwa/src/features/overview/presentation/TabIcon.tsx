/** Schmale Kopie aus shared/TabIcon.tsx — nur Icons der Übersichtskarte (T112.66). */
const PATHS = {
  graph: "M5 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM12 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM19 17a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM6.5 15.5L10.5 10M14 8.5l3.5 5M7 19h10",
  mehr: "M5 12h.01M12 12h.01M19 12h.01",
} as const;

export type OverviewTabIconName = keyof typeof PATHS;

export function TabIcon({ name }: { name: OverviewTabIconName }) {
  return (
    <svg class="tab-icon" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
