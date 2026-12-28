import { test, expect } from "../support/fixtures.ts";
import type { TestHub } from "../support/hub.ts";
import { manifestProject } from "../support/workspace-project.ts";

// BUG-0499: Ein Neustart oder Absturz des Hubs beendet keine laufende Session. Wie live: tmux-Worker
// und automatische Wiederaufnahme.
test.use({ hubOptions: { runner: "tmux", interruptedDummy: { resume: true, auto: true } } });

type Pending = { id: string; sessionId: string; action: string };
const status = async (hub: TestHub, id: string) => (await hub.api<{ status: string }>(`/api/sessions/${id}`)).body.status;
const pending = async (hub: TestHub, id: string) =>
  (await hub.api<Pending[]>("/api/approvals?status=pending")).body.filter((a) => a.sessionId === id);
const approve = async (hub: TestHub, approvalId: string) =>
  expect((await hub.api(`/api/approvals/${approvalId}/decide`, { body: { decision: "approve" } })).status).toBe(200);
const answered = async (hub: TestHub, id: string, text: string) =>
  (await hub.events(id)).some((e) => e.type === "assistant" && JSON.stringify(e).includes(text));

test("Absturz bei offener Freigabe im Manifest-Projekt: der Agent wartet weiter und arbeitet danach zu Ende @desktop", async ({ hub }) => {
  const project = manifestProject(hub, "ws-recovery", { schemaVersion: 1 });
  const id = await hub.createSession({ adapter: "claude", prompt: "Bitte WERKZEUG", project });
  await hub.until(async () => (await pending(hub, id)).some((a) => a.action === "workspace.setup"), "Workspace-Freigabe");
  await approve(hub, (await pending(hub, id))[0]!.id);
  await hub.until(async () => (await pending(hub, id)).some((a) => a.action !== "workspace.setup"), "Werkzeug-Freigabe");

  const worker = hub.workerPid(id);
  await hub.restart("SIGKILL");
  expect(hub.workerPid(id), "derselbe Agent-Prozess läuft weiter").toBe(worker);
  expect(await status(hub, id)).toBe("waiting_approval");
  await approve(hub, (await pending(hub, id)).find((a) => a.action !== "workspace.setup")!.id);
  await hub.until(async () => (await status(hub, id)) === "idle", "Zug zu Ende");
  expect((await hub.events(id)).some((e) => e.payload.kind === "session.interrupted")).toBe(false);
});

test("Absturz mit externer Hintergrundarbeit: der Agent bleibt am Leben und nimmt den nächsten Auftrag an @desktop", async ({ hub }) => {
  const id = await hub.createSession({ adapter: "claude", prompt: "Hallo" });
  await hub.until(async () => (await status(hub, id)) === "idle", "idle");
  await hub.api(`/api/sessions/${id}/activity`, { body: { id: "job1", kind: "job", state: "running", label: "Langer Test" } });

  const worker = hub.workerPid(id);
  expect(worker).toBeDefined();
  await hub.restart("SIGKILL");
  expect(hub.workerPid(id), "derselbe Agent-Prozess läuft weiter").toBe(worker);
  await hub.api(`/api/sessions/${id}/steer`, { body: { kind: "prompt", text: "nach dem Absturz" } });
  await hub.until(() => answered(hub, id, "nach dem Absturz"), "Antwort nach dem Absturz");
});

test("Rechner-Neustart bei offener Freigabe: die Session wird wiederaufgenommen @desktop", async ({ hub }) => {
  const id = await hub.createSession({ adapter: "claude", prompt: "Bitte WERKZEUG" });
  await hub.until(async () => (await status(hub, id)) === "waiting_approval", "wartet auf Freigabe");

  await hub.reboot();
  await hub.until(async () => (await hub.events(id)).some((e) => e.payload.kind === "session.continued"), "wiederaufgenommen");
  await hub.until(async () => (await status(hub, id)) === "idle", "Zug zu Ende");
  await hub.api(`/api/sessions/${id}/steer`, { body: { kind: "prompt", text: "nach dem Reboot" } });
  await hub.until(() => answered(hub, id, "nach dem Reboot"), "Antwort nach dem Reboot");
});
