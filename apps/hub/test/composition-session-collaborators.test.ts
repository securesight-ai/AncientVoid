/**
 * EPIC-P106 T106.4 (Weg B1) + BUG-0361: die Bindung kommt von außen, und sie ist laut.
 *
 * `createSessionCollaborators` ist der Composition Root für sessions. Messskripte (.mjs)
 * umgehen den Typecheck — ohne Bindung darf nicht erst tief im Workspace-Code ein
 * `Cannot read properties of undefined` erscheinen, sondern ein klar benannter Fehler.
 */
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { HubDatabase } from "../src/composition/db.ts";
import { EventStore } from "../src/features/sessions/infrastructure/eventstore.ts";
import { createOperationStore } from "../src/features/approvals/index.ts";
import { createSessionCollaborators } from "../src/composition/session-collaborators.ts";

describe("Composition-Bindung für sessions (T106.4 B1)", () => {
  const dirs: string[] = [];

  afterEach(async () => {
    for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  it("benennt deutlich, dass die Bindung fehlt (Messskripte umgehen den Typecheck)", () => {
    expect(() => createSessionCollaborators(undefined as never)).toThrow(/operations/);
    const db = new HubDatabase(":memory:");
    const half = { db, events: {} } as never;
    expect(() => createSessionCollaborators(half)).toThrow(/operations/);
  });

  it("reicht dieselbe OperationStore-Instanz durch — geteilte Identität ist Semantik", async () => {
    const dir = await mkdtemp(join(tmpdir(), "av-bind-"));
    dirs.push(dir);
    const db = new HubDatabase(":memory:");
    const events = new EventStore(dir);
    const operations = createOperationStore(db);

    const collaborators = createSessionCollaborators({ db, events, operations });

    expect(collaborators.approvals.operations).toBe(operations);
  });
});
