/** EPIC-P102 T102.4: Routing-Journal verdrahten; die Verbraucher folgen mit T102.6 und T102.8. */
import { createRoutingFeature, defaultRoutingJournalIo, type RoutingJournal } from "../features/routing/index.ts";

export function wireRouting(dataDir: string): RoutingJournal {
  return createRoutingFeature({ dataDir, io: defaultRoutingJournalIo() });
}
