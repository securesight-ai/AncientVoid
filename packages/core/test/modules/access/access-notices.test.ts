import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { basicFeatures, type Adapter, type AdapterContext, type HubNotification, type NormalizedEvent } from "@ancientvoid/contracts";
import { ProcessRunner } from "@ancientvoid/workers";
import { AccessFile, AccessNotices } from "../../../src/modules/access/index.ts";
import { AdapterRegistry } from "../../../src/modules/harness/registry.ts";
import { SessionManager } from "../../../src/modules/sessions/session-manager.ts";
import { EventStore } from "../../../src/platform/eventstore.ts";
import { HubDatabase } from "../../../src/platform/db.ts";
import { notificationFor } from "../../../src/modules/notifications/index.ts";

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "p97-notice-"));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

it("meldet fehlende Zugänge und neue Werte einmal je Session mit Pfad und Namen (EPIC-P97 AC-P97-2)", async () => {
  const path = join(dir, "secrets.env");
  const file = new AccessFile({ path });
  file.start();
  let context: AdapterContext | undefined;
  const adapter: Adapter = {
    id: "rec",
    version: "0.0.1",
    capabilities: () => ({ reasoning: false, tools: false, cost: false, steer: true, usage: false, nativeDiscovery: "none", nativeResume: "none", features: basicFeatures() }),
    start: async (_spec, ctx) => {
      context = ctx;
      return { sessionId: ctx.sessionId };
    },
    steer: async () => ({ ok: true }),
    status: async () => ({ state: "healthy" }),
    stop: async () => {},
  };
  const registry = new AdapterRegistry();
  registry.register("rec", () => adapter);
  const db = new HubDatabase(join(dir, "hub.db"));
  const manager = () => {
    const created = new SessionManager({
                                         db: db,
                                         events: new EventStore(dir),
                                         adapters: registry,
                                         workers: new ProcessRunner(),
                                       });
    created.enableAccess(file);
    return created;
  };
  const sessions = manager();
  const sent: HubNotification[] = [];
  sessions.onNotification((n) => void sent.push(n));
  const typed = `Vogelbeere-${Date.now()}`;
  const record = await sessions.create({ adapter: "rec", project: dir, workspaceMode: "direct", prompt: `Sudo pw ist ${typed}` }, undefined, { allowSecrets: true });
  const events = async (): Promise<NormalizedEvent[]> => new EventStore(dir).replay(record.id);
  const notices = async () => (await events()).filter((e) => String(e.payload.kind).startsWith("access."));
  const say = (type: "tool_use" | "tool_result", payload: Record<string, unknown>) => context!.emit({ type, summary: type, payload });

  // Dateiinhalt zitiert Fehlermeldungen: kein Hinweis.
  say("tool_use", { id: "r1", name: "Read", input: { file_path: "notes.md" } });
  say("tool_result", { toolUseId: "r1", content: "psql: error: fe_sendauth: no password supplied" });
  for (const id of ["b1", "b2"]) {
    say("tool_use", { id, name: "Bash", input: { command: "sudo -n true" } });
    say("tool_result", { toolUseId: id, content: "sudo: a password is required" });
  }

  await expect.poll(async () => (await notices()).map((e) => [e.payload.kind, e.payload.name])).toEqual([
    ["access.secret_seen", "SUDO_PASSWORD"],
    ["access.needed", "SUDO_PASSWORD"],
  ]);
  expect((await notices())[1]!.payload).toMatchObject({ path, present: false, access: "sudo" });
  await expect.poll(() => sent.filter((n) => n.kind.startsWith("access.")).length).toBe(2);
  expect(sent.find((n) => n.kind === "access.needed")).toMatchObject({ level: "warning", detail: `Trage SUDO_PASSWORD in ${path} ein.`, messageKey: "notification.access_needed" });
  expect(JSON.stringify(sent)).not.toContain(typed);
  expect(await readFile(join(dir, "sessions", record.id, "events.jsonl"), "utf8")).not.toContain(typed);

  // Neustart: dieselbe Session bekommt denselben Hinweis nicht noch einmal.
  await sessions.shutdown();
  const restarted = manager();
  await restarted.recordHubEvents(record.id, [{ type: "tool_result", summary: "x", payload: { content: "sudo: a password is required" } }]);
  expect(await notices()).toHaveLength(2);

  await restarted.shutdown();
  file.stop();
  db.close();
});

it("verlangt mit Vermittler für sudo eine Regel statt eines Passworts (EPIC-P97 T97.10)", () => {
  const broker = { reachable: true, rulesPath: "/etc/vermittler/rules.json", rules: [], problems: [], dockerGroup: false, filePath: "/alt.env", fileNames: [] };
  const notices = new AccessNotices({
    file: { state: () => ({ path: "/etc/vermittler/secrets.env", names: ["SUDO_PASSWORD"], problems: [], readAt: null, agentsCanRead: false, broker }) },
    told: () => false,
  });
  const [notice] = notices.for("s1", [{ type: "error", summary: "x", payload: { content: "sudo: a password is required" } }]);
  expect(notice!.payload).toMatchObject({ kind: "access.needed", path: broker.rulesPath, rule: true, present: false });
  expect(notificationFor({ ...notice!, seq: 1, ts: new Date().toISOString(), sessionId: "s1" } as NormalizedEvent, { project: "/p", adapter: "rec" })!.detail).toBe(
    "Nimm den Befehl als sudo-Regel in /etc/vermittler/rules.json auf.",
  );
});
