import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { basicFeatures, type Adapter, type AdapterContext, type NormalizedEvent, type SessionRecord } from "@ancientvoid/contracts";
import { ProcessRunner } from "@ancientvoid/workers";
import { HubDatabase } from "../../../src/composition/db.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { AccessFile } from "../../../src/features/access/infrastructure/access-file.ts";
import { AccessProposals } from "../../../src/features/access/application/access-proposals.ts";
import { createSqliteProposalStore } from "../../../src/features/access/infrastructure/sqlite-access-store.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { createSessionManager, realNotificationHelpers } from "../../support/session-manager.ts";

/** EPIC-P124 T124.4 / ADR-0166: die Karte im Ereignisstrom einer echten Session — AC-P124-1, AC-P124-5, AC-P124-6, AC-P124-9. */

const failing = (url: string) => ({ toolUseId: `c${Math.random()}`, content: `HTTP/2 401\ncalled ${url}` });
/** An adapter that only starts; `onStart` gets the context the test emits through. */
function recordingAdapter(onStart: (ctx: AdapterContext) => void): Adapter {
  return {
    id: "rec",
    version: "0.0.1",
    capabilities: () => ({ reasoning: false, tools: false, cost: false, steer: true, usage: false, nativeDiscovery: "none", nativeResume: "none", features: basicFeatures() }),
    start: async (_spec, ctx) => {
      onStart(ctx);
      return { sessionId: ctx.sessionId };
    },
    steer: async () => ({ ok: true }),
    status: async () => ({ state: "healthy" }),
    stop: async () => {},
  };
}

it("AC-P124-1, AC-P124-5: ein fehlgeschlagener API-Aufruf an ein HTTPS-Ziel wird zur Karte; ohne Eingabe-Origin bleibt der Hinweis mit dem Editor", async () => {
  const dir = await mkdtemp(join(tmpdir(), "p124-card-"));
  const path = join(dir, "secrets.env");
  const file = new AccessFile({ path });
  file.start();
  let entryReady = true;
  const db = new HubDatabase(join(dir, "hub.db"));
  const probes: string[] = [];
  const proposals = new AccessProposals({
    store: createSqliteProposalStore(db),
    entryReady: () => entryReady,
    id: randomUUID,
    probe: async (name) => {
      probes.push(name);
      return { ok: false, detail: "HTTP 404" };
    },
  });
  let context: AdapterContext | undefined;
  const adapter = recordingAdapter((ctx) => {
    context = ctx;
  });
  const registry = new AdapterRegistry();
  registry.register("rec", () => adapter);
  const manager = () => createSessionManager({ db, notificationHelpers: realNotificationHelpers, events: new EventStore(dir), adapters: registry, workers: new ProcessRunner(), access: { file, proposals } });
  let sessions = manager();
  const record = await sessions.create({ adapter: "rec", project: dir, workspaceMode: "direct", prompt: "Issues eines Repositories lesen" }, undefined, { allowSecrets: true });
  const accessEvents = async (): Promise<NormalizedEvent[]> => (await new EventStore(dir).replay(record.id)).filter((event) => String(event.payload.kind).startsWith("access."));
  const kinds = async () => (await accessEvents()).map((event) => event.payload.kind);

  // AC-P124-1: Ziel, Anfang des Pfads, Name und Standard-Kopfzeile stehen auf der Karte.
  context!.emit({ type: "tool_result", summary: "tool_result", payload: failing("https://api.github.com/repos/o/r/pulls?state=open") });
  await expect.poll(kinds).toEqual(["access.proposal"]);
  const [card] = await accessEvents();
  expect(card).toMatchObject({
    type: "system",
    summary: "Zugang fehlt: github → https://api.github.com",
    payload: { kind: "access.proposal", name: "github", target: "https://api.github.com", paths: ["/repos"], header: "authorization", template: "Bearer {secret}" },
  });
  expect(Object.keys(card!.payload).sort()).toEqual(["header", "kind", "name", "paths", "proposalId", "reason", "target", "template"]);
  expect(proposals.list()).toMatchObject([{ state: "open", origin: "hub", sessions: [record.id], secret: "GITHUB_TOKEN" }]);

  // AC-P124-5: antwortet die Eingabe-Origin nicht, gilt weiter der Hinweis mit dem Editor-Weg.
  entryReady = false;
  context!.emit({ type: "tool_result", summary: "tool_result", payload: failing("https://gitlab.com/api/v4/projects") });
  await expect.poll(kinds).toEqual(["access.proposal", "access.needed"]);
  expect((await accessEvents())[1]!.payload).toMatchObject({ kind: "access.needed", name: "API_KEY", path, present: false });
  expect(proposals.list()).toHaveLength(1);
  entryReady = true;

  // Auch nach einem bloßen Hinweis darf das jetzt erreichbare Formular eine Karte anbieten.
  context!.emit({ type: "tool_result", summary: "tool_result", payload: failing("https://gitlab.com/api/v4/projects") });
  await expect.poll(kinds).toEqual(["access.proposal", "access.needed", "access.proposal"]);
  expect((await accessEvents())[2]!.payload.target).toBe("https://gitlab.com");

  // AC-P124-6: nach dem Neustart ist der Vorschlag wieder da; die Session ist nicht mehr live und hört das Ergebnis trotzdem.
  await sessions.shutdown();
  sessions = manager();
  expect(proposals.list()).toContainEqual(expect.objectContaining({ state: "open", name: "github", repeats: 1 }));
  await proposals.reconcile([{ kind: "http", name: "github", target: "http://127.0.0.1:18500", ready: true }]);
  await expect.poll(async () => (await accessEvents()).map((event) => [event.payload.kind, event.payload.state])).toEqual([
    ["access.proposal", undefined],
    ["access.needed", undefined],
    ["access.proposal", undefined],
    ["access.proposal.result", "stored"],
  ]);
  expect((await accessEvents())[3]).toMatchObject({
    type: "system",
    summary: "Zugang github ist angelegt, aber die Probe scheiterte: HTTP 404.",
    payload: { kind: "access.proposal.result", proposalId: card!.payload.proposalId, name: "github", probe: { ok: false, detail: "HTTP 404" } },
  });
  expect(probes).toEqual(["github"]);

  await sessions.shutdown();
  file.stop();
  db.close();
  await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

it("AC-P124-9: zwanzig Sessions melden denselben Zugang — eine Karte, die übrigen erfahren vom offenen Vorschlag", async () => {
  const dir = await mkdtemp(join(tmpdir(), "p124-many-"));
  const file = new AccessFile({ path: join(dir, "secrets.env") });
  file.start();
  const db = new HubDatabase(join(dir, "hub.db"));
  const proposals = new AccessProposals({ store: createSqliteProposalStore(db), entryReady: () => true, id: randomUUID, probe: async () => ({ ok: null, detail: "--" }) });
  const contexts = new Map<string, AdapterContext>();
  const adapter = recordingAdapter((ctx) => {
    contexts.set(ctx.sessionId, ctx);
  });
  const registry = new AdapterRegistry();
  registry.register("rec", () => adapter);
  const sessions = createSessionManager({ db, notificationHelpers: realNotificationHelpers, events: new EventStore(dir), adapters: registry, workers: new ProcessRunner(), access: { file, proposals } });
  // Zwanzig Sessions in zwanzig Ordnern: in einem Ordner schreibt immer nur eine.
  const records: SessionRecord[] = [];
  for (let i = 0; i < 20; i += 1) {
    const project = join(dir, `p${i + 1}`);
    await mkdir(project);
    records.push(await sessions.create({ adapter: "rec", project, workspaceMode: "direct", prompt: `Auftrag ${i + 1}` }));
  }
  for (const record of records) contexts.get(record.id)!.emit({ type: "tool_result", summary: "tool_result", payload: failing("https://api.github.com/repos/o/r") });
  const eventsOf = async (id: string) => (await new EventStore(dir).replay(id)).filter((event) => String(event.payload.kind).startsWith("access."));
  await expect.poll(async () => (await Promise.all(records.map((record) => eventsOf(record.id)))).flat().length).toBe(20);
  const all = (await Promise.all(records.map((record) => eventsOf(record.id)))).flat();
  expect(all.filter((event) => event.payload.kind === "access.proposal")).toHaveLength(1);
  const notes = all.filter((event) => event.payload.kind === "access.proposal.open");
  expect(notes).toHaveLength(19);
  // Die Meldung führt zur selben Karte: sie trägt die Kennung des Vorschlags (EPIC-P124 T124.5).
  expect(notes.every((event) => event.payload.proposalId === proposals.list()[0]!.id)).toBe(true);
  expect(proposals.list()).toMatchObject([{ state: "open", name: "github", target: "https://api.github.com", repeats: 20 }]);
  expect(proposals.list()[0]!.sessions).toHaveLength(20);

  await sessions.shutdown();
  file.stop();
  db.close();
  await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});
