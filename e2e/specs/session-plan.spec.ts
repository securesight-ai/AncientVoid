import { test, expect, openHead, closeHead } from "../support/fixtures.ts";
import type { TestHub } from "../support/hub.ts";

/** ADR-0174: der Arbeitsplan der Session — live, nach Neuladen, Verdichtung, Neustart und getrennt je Session. */
const idle = (hub: TestHub, id: string) =>
  hub.until(async () => (await hub.api<{ status: string }>(`/api/sessions/${id}`)).body.status === "idle", "Zug zu Ende");
const next = async (hub: TestHub, id: string, text = "AUFGABEN weiter") => {
  await hub.api(`/api/sessions/${id}/steer`, { body: { kind: "prompt", text } });
};

test("Claude-Aufgaben erscheinen live; der Plan bleibt nach Zugende, Neuladen und Verdichtung stehen @desktop", async ({ app, hub }) => {
  const id = await hub.createSession({ adapter: "claude", prompt: "AUFGABEN anlegen" });
  await app.goto(`${hub.origin}/#/sessions/${id}`);
  const head = app.locator(".head");
  await expect(head).toHaveAttribute("style", /--p: 0/);
  await expect(app.locator(".head-live-text")).toHaveText("Quellen lesen");
  await idle(hub, id);

  const plan = (await openHead(app)).getByTestId("session-plan");
  const current = plan.locator("li.is-now");
  await expect(current).toHaveCount(1);
  await expect(current).toContainText("Quellen lesen");
  await expect(plan.locator("li.is-next")).toHaveCount(2);
  await current.locator("summary").click();
  await expect(current).toContainText("Quellen lesen: was dabei zu tun ist");

  // Ohne Neuladen: der nächste Schritt wandert, der erledigte ist abgehakt.
  await next(hub, id);
  await expect(current).toContainText("Umbau schreiben");
  await expect(plan.locator(".head-done summary").first()).toHaveText("1 erledigt");
  await idle(hub, id);

  await next(hub, id, "VERDICHTEN");
  await hub.until(async () => (await hub.events(id)).some((e) => e.payload.kind === "claude.compaction_end"), "verdichtet");
  await idle(hub, id);
  await app.reload();
  await expect(head).toHaveAttribute("style", /--p: 33/);
  await openHead(app);
  await expect(current).toContainText("Umbau schreiben");

  await next(hub, id);
  await idle(hub, id);
  await next(hub, id);
  await expect(head).toHaveAttribute("style", /--p: 100/);
  expect((await hub.events(id)).filter((e) => e.payload.kind === "session.checkpoint").map((e) => e.payload.reason)).toEqual(["plan_completed"]);
});

test("nach einem Absturz des Hubs steht derselbe Plan da und läuft weiter @desktop", async ({ app, hub }) => {
  const id = await hub.createSession({ adapter: "claude", prompt: "AUFGABEN anlegen" });
  await idle(hub, id);
  await app.goto(`${hub.origin}/#/sessions/${id}`);
  const live = app.locator(".head-live-text");
  await expect(live).toHaveText("Bereit, noch 3 offen");
  await hub.restart("SIGKILL");
  // Dieselbe offene Seite verbindet sich neu; der Stand kommt aus dem Journal.
  await hub.api(`/api/sessions/${id}/plan`, { body: { tasks: [{ title: "Quellen lesen", status: "completed" }, { title: "Umbau schreiben", status: "in_progress" }] } });
  // Der dritte Punkt fehlt in der neuen Meldung und bleibt offen stehen (ADR-0181): einer von dreien ist fertig.
  await expect(app.locator(".head")).toHaveAttribute("style", /--p: 33/, { timeout: 20_000 });
  await app.reload();
  await expect(app.locator(".head")).toHaveAttribute("style", /--p: 33/);
});

test("zwei Sessions zeigen je ihren eigenen Plan, eine ohne Plan zeigt keinen @desktop", async ({ app, hub }) => {
  const claude = await hub.createSession({ adapter: "claude", prompt: "AUFGABEN anlegen" });
  const opencode = await hub.createSession({ adapter: "opencode", prompt: "PLAN" });
  const without = await hub.createSession({ adapter: "claude", prompt: "Hallo" });
  for (const id of [claude, opencode, without]) await idle(hub, id);
  const head = app.locator(".head");
  const plan = app.getByTestId("session-plan");
  await app.goto(`${hub.origin}/#/sessions/${claude}`);
  await openHead(app);
  await expect(plan).toContainText("Quellen lesen");
  await closeHead(app);
  await app.goto(`${hub.origin}/#/sessions/${opencode}`);
  await expect(head).toHaveAttribute("style", /--p: 50/);
  await openHead(app);
  await expect(plan).not.toContainText("Quellen lesen");
  await closeHead(app);
  await app.goto(`${hub.origin}/#/sessions/${without}`);
  await expect(head).toHaveAttribute("data-plan", "none");
  await expect(head).toHaveAttribute("data-status", "idle");
  await expect(await openHead(app)).toContainText("Für diesen Auftrag gibt es keine Aufgabenliste.");
  await expect(plan).toHaveCount(0);
});

test("Handy: der Kopf nennt, was offen ist, auch wenn der Zug vorbei ist; aufgeklappt läuft nichts über den Rand", async ({ app, hub }) => {
  const id = await hub.createSession({ adapter: "claude", prompt: "AUFGABEN anlegen" });
  await idle(hub, id);
  await app.goto(`${hub.origin}/#/sessions/${id}`);
  await expect(app.locator(".head-live-text")).toHaveText("Bereit, noch 3 offen");
  const plan = (await openHead(app)).getByTestId("session-plan");
  await expect(plan.locator("li")).toHaveCount(3);
  await expect(plan.locator("li.is-now")).toBeVisible();
  expect(await app.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});
