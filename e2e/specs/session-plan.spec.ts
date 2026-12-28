import { test, expect } from "../support/fixtures.ts";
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
  const plan = app.getByTestId("session-plan");
  await expect(plan).toContainText("0/3 Aufgaben · 0 %");
  await expect(plan).toContainText("▶ Quellen lesen");
  await idle(hub, id);
  await expect(plan).toContainText("0/3 Aufgaben · 0 %");

  // Am Handy trägt die Zusammenfassung den Schalter, am PC die Planzeile selbst.
  await app.locator(".run-summary:visible, .plan-head:visible").first().click();
  const current = plan.locator("li[aria-current=step]");
  await expect(current).toHaveCount(1);
  await expect(current).toContainText("Quellen lesen");
  await expect(plan).toContainText("3 Aufgaben · 0 erledigt · 1 in Arbeit · 2 offen");
  await current.locator("summary").click();
  await expect(current).toContainText("Quellen lesen: was dabei zu tun ist");

  // Ohne Neuladen: der nächste Schritt wandert, der erledigte ist abgehakt.
  await next(hub, id);
  await expect(current).toContainText("Umbau schreiben");
  await expect(plan.locator("li.todo-completed")).toHaveText(/^✔Quellen lesen/);
  await idle(hub, id);

  await next(hub, id, "VERDICHTEN");
  await hub.until(async () => (await hub.events(id)).some((e) => e.payload.kind === "claude.compaction_end"), "verdichtet");
  await idle(hub, id);
  await app.reload();
  await expect(plan).toContainText("1/3 Aufgaben · 33 %");
  await expect(plan).toContainText("▶ Umbau schreiben");

  await next(hub, id);
  await idle(hub, id);
  await next(hub, id);
  await expect(plan).toContainText("3/3 Aufgaben · 100 %");
  expect((await hub.events(id)).filter((e) => e.payload.kind === "session.checkpoint").map((e) => e.payload.reason)).toEqual(["plan_completed"]);
});

test("nach einem Absturz des Hubs steht derselbe Plan da und läuft weiter @desktop", async ({ app, hub }) => {
  const id = await hub.createSession({ adapter: "claude", prompt: "AUFGABEN anlegen" });
  await idle(hub, id);
  await app.goto(`${hub.origin}/#/sessions/${id}`);
  const plan = app.getByTestId("session-plan");
  await expect(plan).toContainText("0/3 Aufgaben");
  await hub.restart("SIGKILL");
  // Dieselbe offene Seite verbindet sich neu; der Stand kommt aus dem Journal.
  await hub.api(`/api/sessions/${id}/plan`, { body: { tasks: [{ title: "Quellen lesen", status: "completed" }, { title: "Umbau schreiben", status: "in_progress" }] } });
  await expect(plan).toContainText("1/2 Aufgaben · 50 %", { timeout: 20_000 });
  await app.reload();
  await expect(plan).toContainText("1/2 Aufgaben · 50 %");
});

test("zwei Sessions zeigen je ihren eigenen Plan, eine ohne Plan zeigt keinen @desktop", async ({ app, hub }) => {
  const claude = await hub.createSession({ adapter: "claude", prompt: "AUFGABEN anlegen" });
  const opencode = await hub.createSession({ adapter: "opencode", prompt: "PLAN" });
  const without = await hub.createSession({ adapter: "claude", prompt: "Hallo" });
  for (const id of [claude, opencode, without]) await idle(hub, id);
  const plan = app.getByTestId("session-plan");
  await app.goto(`${hub.origin}/#/sessions/${claude}`);
  await expect(plan).toContainText("0/3 Aufgaben");
  await app.goto(`${hub.origin}/#/sessions/${opencode}`);
  await expect(plan).toContainText("2/4 Aufgaben · 50 %");
  await expect(plan).not.toContainText("Quellen lesen");
  await app.goto(`${hub.origin}/#/sessions/${without}`);
  await expect(app.locator(".topbar .status")).toHaveAttribute("data-status", "idle");
  await expect(app.locator(".run-strip")).toBeVisible();
  await expect(plan).toHaveCount(0);
  await expect(app.locator(".run-bar")).toHaveCount(0);
});

test("Handy: die Zeile nennt Zähler und laufenden Schritt, auch wenn der Zug vorbei ist; nichts läuft über den Rand", async ({ app, hub }) => {
  const id = await hub.createSession({ adapter: "claude", prompt: "AUFGABEN anlegen" });
  await idle(hub, id);
  await app.goto(`${hub.origin}/#/sessions/${id}`);
  const summary = app.locator(".run-summary");
  await expect(summary).toContainText("0/3");
  await expect(summary).toContainText("▶ Quellen lesen");
  await summary.click();
  await expect(app.locator(".run-todo-list li")).toHaveCount(3);
  await expect(app.locator(".run-todo-list li[aria-current=step]")).toBeVisible();
  expect(await app.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});
