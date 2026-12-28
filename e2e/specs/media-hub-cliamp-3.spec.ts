import { test, expect, dockGo } from "../support/fixtures.ts";
import { readCliampState, standIn } from "../support/stand-in.ts";

/**
 * BUG-0437 (Issue #1594): cliamp 3.1.0 spricht Protokoll 3 — die Brücke des Hubs übersetzt
 * (application/dialekt.ts). Dieselbe Attrappe wie in media-hub.spec.ts, nur antwortet sie in 3
 * (AV_CLIAMP_PROTO=3): Zustand in Gruppen, Ergebnis ohne Job-Hülle, `open` spielt selbst.
 * Die Oberfläche ist unverändert — hier steht, dass sie mit 3 dasselbe zeigt.
 */
test.use({ hubOptions: { playerCommand: standIn("cliamp"), playerProtocol: 3 } });

/** Ob ein Ruf auf der Leitung lag. Die Attrappe merkt sich die letzten acht: die Oberfläche ruft alle 2 s queue.list, eine einzige Zelle wäre gleich überschrieben. */
async function rufGesehen(hub: { root: string }, ruf: unknown): Promise<void> {
  await expect.poll(async () => (await readCliampState(hub)).rufe ?? []).toContainEqual(ruf);
}

test.describe("Medien-Hub gegen cliamp im Protokoll 3 (BUG-0437)", () => {
  test("Radio und Titelsuche zeigen Titel und Warteschlange; die Knöpfe sind frei, weil cliamp 3 die Methoden meldet", async ({ app, hub }) => {
    await dockGo(app, "Medien");
    await app.getByRole("button", { name: /Drone Zone/ }).click();
    await expect(app.locator(".media-player strong").first()).toContainText("128-mp3");
    await app.getByRole("searchbox", { name: /YouTube Music/ }).fill("Nova Orbit");
    await app.getByRole("button", { name: "Suchen und abspielen" }).click();
    await expect(app.locator(".media-player strong").first()).toContainText("Nova Orbit");
    await expect(app.locator(".media-queue li")).toHaveCount(2);
    // Ohne Übersetzung meldete die Brücke „running“ ohne Fähigkeiten und ohne Audioausgang (der Live-Befund).
    const transport = app.locator(".media-transport");
    for (const name of ["Vorheriger Titel", "Wiedergabe", "Pause", "Stopp", "Nächster Titel"]) {
      await expect(transport.getByRole("button", { name }), name).toBeEnabled();
    }
    await expect(transport.locator("input[type=range]")).toBeEnabled();
    await expect(app.locator(".media-player-status")).not.toContainText("kein Audioausgang");
    // Was die Knöpfe senden, sind die Methoden von 3 — `open` hat selbst gespielt (queue.add mit play).
    await transport.getByRole("button", { name: "Pause" }).click();
    await rufGesehen(hub, { methode: "player.pause", params: {} });
    // Der Regler rechnet Prozent in den Bereich des Spielers um (BUG-0503) — die Mitte ist −22 dB —, und er zeigt, was der Spieler meldet.
    const regler = transport.locator("input[type=range]");
    await expect(regler).toHaveValue("89"); // die Attrappe meldet 0 dB
    await regler.fill("50");
    await rufGesehen(hub, { methode: "player.volume", params: { db: -22 } });
    await expect(regler).toHaveValue("50"); // der Spieler meldet −22 dB: die Mitte
  });

  test("AC-P104-5 in 3: Paste — `open` spielt selbst, die Warteschlange erscheint live, der Mini-Schalter geht über player.toggle @desktop", async ({ app, hub }, info) => {
    test.skip(info.project.name === "mobile", "am Handy gibt es keinen Mini-Player, und die Reiter liegen unter dem Dock");
    // Per Hash statt Klick: in kleinen Maßen liegt das Dock über den Reitern der Medien-Seite.
    await app.evaluate(() => {
      location.hash = "#/medien/youtube";
    });
    await app.getByLabel("YouTube-URL einfügen").fill("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    const [paste] = await Promise.all([
      app.waitForResponse((res) => res.request().method() === "POST" && res.url().includes("/api/player/paste")),
      app.getByLabel("YouTube-URL einfügen").press("Enter"),
    ]);
    expect(paste.ok(), "Paste vom Hub angenommen").toBe(true);
    await expect(app.getByText("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toBeVisible();
    const mini = app.getByTestId("media-mini");
    // `open` ist in 3 `queue.add` mit play — die Attrappe spielt von selbst, der Schalter zeigt Pause.
    await expect(mini.getByRole("button", { name: "Pause" })).toBeVisible({ timeout: 10_000 });
    await mini.getByRole("button", { name: "Pause" }).click();
    await expect(mini.getByRole("button", { name: "Wiedergabe" })).toBeVisible({ timeout: 10_000 });
    await rufGesehen(hub, { methode: "player.toggle", params: {} });
    await app.getByRole("tab", { name: "Player" }).click();
    await expect(app.getByRole("listitem").filter({ hasText: "E2E Video" })).toBeVisible({ timeout: 10_000 });
  });
});
