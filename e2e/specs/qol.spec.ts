import { test, expect } from "../support/fixtures.ts";
import type { Page } from "@playwright/test";
import type { TestHub } from "../support/hub.ts";

/** Pollt, bis die Gelesen-Marke der Session den letzten Event-Stand im Gerätespeicher hat — statt eines festen Schlafs gegen den 1,5-s-Debounce. */
async function seenMarked(app: Page, hub: TestHub, sessionId: string): Promise<void> {
  const lastSeq = (await hub.api<{ lastSeq: number }>(`/api/sessions/${sessionId}`)).body.lastSeq;
  await expect
    .poll(
      () =>
        app.evaluate(
          ([id, seq]) => {
            const map = JSON.parse(localStorage.getItem("ancientvoid.seen") ?? "{}") as Record<string, number>;
            return Object.entries(map).some(([key, value]) => key.endsWith(`:${id}`) && value >= (seq as number));
          },
          [sessionId, lastSeq] as const,
        ),
      { timeout: 15_000 },
    )
    .toBe(true);
}

test.describe("Kleine Hilfen (T8.6)", () => {
  test("neu seit dem letzten Besuch: Marke auf der Karte, Trenner und Sprung in der Session", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "opencode", prompt: "Erster Zug" });
    await hub.until(async () => (await hub.api<{ status: string }>(`/api/sessions/${id}`)).body.status === "idle", "idle");
    await app.goto(`${hub.origin}/#/sessions/${id}`);
    await app.getByRole("button", { name: "Chat" }).click();
    await expect(app.locator(".tail-scroll").getByText(/Antwort auf: Erster Zug/)).toBeVisible();
    await seenMarked(app, hub, id); // read cursor is written 1.5 s after the last event
    await app.getByLabel("Zur Übersicht").click();
    await expect(app.locator(".session-card .new-badge")).toHaveCount(0);

    await hub.api(`/api/sessions/${id}/steer`, { body: { kind: "prompt", text: "Zweiter Zug vom PC" } });
    await expect(app.locator(".session-card .new-badge")).toHaveText("neu", { timeout: 10_000 });
    await app.locator(".session-open").click();
    await expect(app.locator(".new-divider")).toHaveText("Neu seit deinem letzten Besuch");
    await expect(app.getByRole("button", { name: /neu seit deinem letzten Besuch/ })).toBeVisible();
    // The divider sits right before the new turn.
    const after = app.locator(".new-divider + .event");
    await expect(after).toBeVisible();
    await seenMarked(app, hub, id);
    await app.getByLabel("Zur Übersicht").click();
    await expect(app.locator(".session-card .new-badge")).toHaveCount(0);
  });

  test("EPIC-P119 T119.3: der Sprung steht rechts neben der Zusammenfassung der Run-Leiste — eine Zeile weniger", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "opencode", prompt: "Erster Zug" });
    await hub.until(async () => (await hub.api<{ status: string }>(`/api/sessions/${id}`)).body.status === "idle", "idle");
    await app.goto(`${hub.origin}/#/sessions/${id}`);
    await app.getByRole("button", { name: "Chat" }).click();
    await expect(app.locator(".tail-scroll").getByText(/Antwort auf: Erster Zug/)).toBeVisible();
    await seenMarked(app, hub, id);
    await app.getByLabel("Zur Übersicht").click();
    await hub.api(`/api/sessions/${id}/steer`, { body: { kind: "prompt", text: "Zweiter Zug vom PC" } });
    await expect(app.locator(".session-card .new-badge")).toHaveText("neu", { timeout: 10_000 });
    await app.locator(".session-open").click();

    const sprung = app.locator(".new-jump");
    await expect(sprung).toBeVisible({ timeout: 15_000 });
    // Kurzform in der Zeile; der ganze Satz bleibt Name und Tooltip.
    await expect(sprung).toHaveText(/neu$/);
    await expect(sprung).toHaveAccessibleName(/neu seit deinem letzten Besuch/);
    const [s, z, l] = await Promise.all([sprung.boundingBox(), app.locator(".run-summary").boundingBox(), app.locator(".run-strip").boundingBox()]);
    expect(z).not.toBeNull();
    // Dieselbe Zeile: die Flächen von Sprung und Zusammenfassung überlappen sich senkrecht …
    expect(s!.y).toBeLessThan(z!.y + z!.height);
    expect(z!.y).toBeLessThan(s!.y + s!.height);
    // … und der Sprung beginnt erst rechts von der Leiste.
    expect(s!.x).toBeGreaterThanOrEqual(l!.x + l!.width);
  });

  test("eine Antwort, die nicht ankam, geht mit „Erneut versuchen“ genau einmal", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "opencode", prompt: "Start" });
    await hub.until(async () => (await hub.api<{ status: string }>(`/api/sessions/${id}`)).body.status === "idle", "idle");
    await app.goto(`${hub.origin}/#/sessions/${id}`);
    await app.route("**/steer", (route) => route.abort("connectionreset"), { times: 1 });
    await app.getByPlaceholder("Antworten…").fill("Nochmal bitte");
    await app.getByRole("button", { name: "Senden" }).click();
    const retry = app.getByRole("button", { name: "Erneut versuchen" });
    await expect(retry).toBeVisible();
    await retry.click();
    await expect(app.locator(".tail-scroll").getByText(/Antwort auf: Nochmal bitte/)).toBeVisible();
    expect((await hub.events(id)).filter((e) => e.type === "user")).toHaveLength(2);
  });

  test("Eingabe leeren: ein Tipp räumt das Antwortfeld, ohne Text von Hand zu löschen (Nutzerwunsch 28.11.2026)", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "opencode", prompt: "Erster Zug" });
    await hub.until(async () => (await hub.api<{ status: string }>(`/api/sessions/${id}`)).body.status === "idle", "idle");
    await app.goto(`${hub.origin}/#/sessions/${id}`);
    const field = app.getByPlaceholder("Antworten…");
    await field.fill("Langer Entwurf, den niemand abschicken will");
    const clear = app.getByRole("button", { name: "Eingabe leeren" });
    await expect(clear).toBeVisible();
    await clear.click();
    await expect(field).toHaveValue("");
    // Ohne Text gibt es nichts zu leeren — die Taste taucht erst mit Inhalt auf.
    await expect(app.getByRole("button", { name: "Eingabe leeren" })).toHaveCount(0);
  });
});
