/**
 * BUG-0431: der Sessions-Kern für Mess- und Demo-Skripte, die keinen ganzen Hub starten.
 * Die Bindung steht hier einmal und typgeprüft. Verlangt der Kern einen Hafen mehr, meldet es der
 * Compiler an dieser Stelle, statt dass die Skripte beim nächsten Start stehen bleiben.
 * Wer den ausgelieferten Hub misst (K2, K7, K8), nimmt `messlauf-hub.mjs` mit `wireHub()`.
 */
import type { HubDatabase } from "../apps/hub/src/composition/db.ts";
import { createSessionCollaborators } from "../apps/hub/src/composition/session-collaborators.ts";
import { sessionIoPorts } from "../apps/hub/src/composition/session-io-ports.ts";
import { createSessionsService } from "../apps/hub/src/composition/sessions-service.ts";
import type { AdapterPort, EventLog, OperationsJournal, WorkerPort } from "../apps/hub/src/features/sessions/application/ports.ts";
import type { SessionsService } from "../apps/hub/src/features/sessions/application/sessions-service.ts";
import { redactEvent } from "../apps/hub/src/features/sessions/infrastructure/eventstore.ts";
import { createSqliteNotifications } from "../apps/hub/src/features/sessions/infrastructure/sqlite-notification-repository.ts";
import { createSessionQueue } from "../apps/hub/src/features/sessions/infrastructure/sqlite-session-queue.ts";
import { SqliteSessionRepository } from "../apps/hub/src/features/sessions/infrastructure/sqlite-session-repository.ts";

export interface BareSessionsInput {
  db: HubDatabase;
  events: EventLog;
  adapters: AdapterPort;
  workers: WorkerPort;
  /** Genau ein Operations-Protokoll je Lauf (BUG-0361), das Skript teilt es mit den Freigaben. */
  operations: OperationsJournal;
}

export function createBareSessions({ db, events, adapters, workers, operations }: BareSessionsInput): SessionsService {
  return createSessionsService({
    db,
    events,
    adapters,
    workers,
    repo: new SqliteSessionRepository(db),
    notifications: createSqliteNotifications(db),
    queue: createSessionQueue(db),
    redactEvent,
    collaborators: createSessionCollaborators({ db, events, operations }),
    ...sessionIoPorts(events.directory()),
  });
}
