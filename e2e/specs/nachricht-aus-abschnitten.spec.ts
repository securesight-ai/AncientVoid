import { test, expect, sessionTab } from "../support/fixtures.ts";
import type { Page } from "@playwright/test";

/**
 * BUG-0471: Eine Antwort kann in Abschnitten im Verlauf stehen: jede ACP-Session vor BUG-0496, und weiter, was
 * ein Agent nach dem Zugende von sich aus meldet (BUG-0293). Im Chat ist sie gleich eine Nachricht — im
 * Überblick, in den Details, als Fundstelle. Der ACP-Stand-in beendet auf „NACHTRAG“ den Zug, schickt zehn
 * Zeichen, schweigt 5 s und schickt den Rest: so werden aus einer Antwort zwei Ereignisse. Regeln: assistant-message.test.ts, chat-level.test.ts.
 */
const LANG = "Der Stand ist geprüft und auf main. ".repeat(12).trim();
const level = (app: Page, name: "overview" | "details" | "all") => app.getByTestId(`chat-level-${name}`).first();
/** Sichtprüfung: CHAT_SHOT=<Ordner> legt Bilder ab; läuft in CI nicht. */
const shot = async (app: Page, name: string) => {
  if (process.env.CHAT_SHOT) await app.screenshot({ path: `${process.env.CHAT_SHOT}/${test.info().project.name}-${name}.png` });
};

test.describe("Eine Antwort aus Abschnitten ist eine Nachricht (BUG-0471)", () => {
  test("Überblick und Details zeigen eine Zeile mit ganzem Text; „Alles“ zeigt beide Ereignisse", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "acp", prompt: `Bitte NACHTRAG ${LANG}` });
    await app.goto(`${hub.origin}/#/sessions/${id}`);
    await sessionTab(app, "Chat");
    const tail = app.locator(".tail-scroll").first();
    const rows = tail.locator(".event.assistant");
    const answer = rows.first();

    // 1. Der erste Abschnitt ist da: eine Zeile beginnt zu wachsen — keine zweite kommt dazu.
    await hub.until(async () => (await hub.events(id)).filter((e) => e.type === "assistant").length === 1, "erster Abschnitt");
    await expect(rows).toHaveCount(1);
    await expect(answer).toContainText("Antwort au");
    await shot(app, "1-erster-abschnitt");

    // 2. Der Rest kommt: dieselbe Zeile trägt jetzt die ganze Antwort — als Vorschau, aufklappbar.
    await hub.until(async () => (await hub.events(id)).filter((e) => e.type === "assistant").length === 2, "zweiter Abschnitt");
    const teile = (await hub.events(id)).filter((e) => e.type === "assistant");
    expect(teile).toHaveLength(2);
    const ganze = teile.map((e) => String(e.payload.text)).join("");
    expect(ganze).toMatch(/^Antwort auf: Bitte NACHTRAG/);
    await expect(level(app, "overview")).toHaveAttribute("aria-checked", "true");
    await expect(rows).toHaveCount(1);
    await expect(answer).toHaveAttribute("data-seq", String(teile[0]!.seq));
    await expect(answer).toHaveAttribute("data-folded", "true");
    await expect(answer).not.toContainText("· ACP");
    await shot(app, "2-ueberblick-vorschau");
    await answer.locator(".summary").click();
    await expect(answer).toContainText(ganze);
    await expect(rows).toHaveCount(1);
    await shot(app, "3-ueberblick-offen");

    // 3. Details: dieselbe Nachricht, eine Zeile.
    await level(app, "details").click();
    await expect(level(app, "details")).toHaveAttribute("aria-checked", "true");
    await expect(rows).toHaveCount(1);
    await expect(answer).toContainText(ganze);
    // BUG-0472: darunter stehen der Falt-Knopf und „Letzten Zug aufklappen“ in einer Zeile — mit Luft dazwischen,
    // nicht als „Nachricht einklappenLetzten Zug aufklappen“.
    const falten = await answer.getByRole("button", { name: "Nachricht einklappen" }).boundingBox();
    const zug = await answer.getByRole("button", { name: "Letzten Zug aufklappen" }).boundingBox();
    expect(zug!.x - (falten!.x + falten!.width)).toBeGreaterThanOrEqual(8);
    await shot(app, "4-details");

    // 4. Alles: der Verlauf zeigt jedes Ereignis — beide Abschnitte, wie der Adapter sie meldete.
    await level(app, "all").click();
    await expect(tail.locator(`.event.assistant[data-seq="${teile[0]!.seq}"]`)).toContainText("Antwort au");
    await expect(tail.locator(`.event.assistant[data-seq="${teile[1]!.seq}"]`)).toBeVisible();
    await shot(app, "5-alles");
  });

  // BUG-0474: Auf eine Nachricht an den Menschen folgen noch Schritte — die Erinnerung eines Harness, eine
  // Rückfrage, ein Plan. Bis dahin faltete der Chat sie als „Zwischentext“ in die Arbeit und sie war weg.
  test("BUG-0474: eine Nachricht, der noch ein Schritt folgt, bleibt stehen — die Arbeit ist eine Zeile davor", async ({ app, hub }) => {
    // Erst ein Schritt, dann die Meldung, dann noch einer — die Form eines Zugs, in dem die Erinnerung des Harness folgt.
    const id = await hub.createSession({ adapter: "acp", prompt: "Bitte PLAN MELDUNG" });
    await hub.until(async () => (await hub.api<{ status: string }>(`/api/sessions/${id}`)).body.status === "idle", "Zug fertig");
    const texte = (await hub.events(id)).filter((e) => e.type === "assistant");
    expect(texte).toHaveLength(2);
    await app.goto(`${hub.origin}/#/sessions/${id}`);
    await sessionTab(app, "Chat");
    const tail = app.locator(".tail-scroll").first();
    const rows = tail.locator(".event.assistant");
    const work = tail.locator(".turn-work");
    await expect(level(app, "overview")).toHaveAttribute("aria-checked", "true");
    await expect(work).toHaveCount(1);
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0)).toHaveAttribute("data-seq", String(texte[0]!.seq));
    await expect(rows.nth(0)).toContainText("Alles, was ohne dich erledigt werden kann");
    await expect(rows.nth(1)).toHaveAttribute("data-seq", String(texte[1]!.seq));
    const [arbeit, meldung] = await Promise.all([work.boundingBox(), rows.nth(0).boundingBox()]);
    expect(arbeit!.y).toBeLessThan(meldung!.y);
    await shot(app, "6-nachricht-vor-weiterem-schritt");
    await level(app, "details").click();
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0)).toContainText("Alles, was ohne dich erledigt werden kann");
  });

  // BUG-0492: Der Stand-in denkt auf „DENKPAUSE“ einen Satz in drei Teilen mit je 2 s Stille dazwischen.
  test("BUG-0492: ein Gedanke läuft live mit und ist im „Verlauf“ ein Eintrag", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "acp", prompt: "Bitte DENKPAUSE" });
    await app.goto(`${hub.origin}/#/sessions/${id}`);
    await sessionTab(app, "Chat");
    const tail = app.locator(".tail-scroll").first();
    await level(app, "all").click();
    await expect(tail.getByText("Erst die Regeln,").first()).toBeVisible();
    expect((await hub.events(id)).filter((e) => e.type === "thinking")).toHaveLength(0);
    await shot(app, "7-gedanke-live");
    await hub.until(async () => (await hub.api<{ status: string }>(`/api/sessions/${id}`)).body.status === "idle", "Zug fertig");
    const gedanken = (await hub.events(id)).filter((e) => e.type === "thinking");
    expect(gedanken.map((e) => e.payload.text)).toEqual(["Ich überlege kurz. Erst die Regeln, dann der Code."]);
    await expect(tail.locator(".event.thinking")).toHaveCount(1);
    await expect(tail.locator(".event.thinking")).toContainText("Erst die Regeln, dann der Code.");
    await shot(app, "8-gedanke-fertig");
  });

  // BUG-0496: Auf „STREAM“ schweigt der Stand-in mitten in der Antwort 5 s.
  test("BUG-0496: eine Antwort läuft live mit und ist im „Verlauf“ ein Eintrag", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "acp", prompt: "Start" });
    await app.goto(`${hub.origin}/#/sessions/${id}`);
    await sessionTab(app, "Chat");
    const tail = app.locator(".tail-scroll").first();
    await level(app, "all").click();
    await expect(app.locator(".head")).toHaveAttribute("data-status", "idle");
    await expect(tail.locator(".event.assistant")).toHaveCount(1);
    await app.locator(".composer-input").first().fill("Bitte STREAM");
    await app.getByRole("button", { name: "Senden", exact: true }).click();
    await expect(app.getByTestId("chat-live-assistant")).toContainText("Antwort au");
    expect((await hub.events(id)).filter((e) => e.type === "assistant")).toHaveLength(1);
    await shot(app, "9-antwort-live");
    await hub.until(async () => (await hub.api<{ status: string }>(`/api/sessions/${id}`)).body.status === "idle", "Zug fertig");
    expect((await hub.events(id)).filter((e) => e.type === "assistant")).toHaveLength(2);
    await expect(app.getByTestId("chat-live-assistant")).toBeHidden();
    await expect(tail.locator(".event.assistant")).toHaveCount(2);
    await expect(tail.locator(".event.assistant").last()).toContainText("Antwort auf: Bitte STREAM · ACP");
    await shot(app, "10-antwort-fertig");
  });

  test("ein Link auf den letzten Abschnitt öffnet die ganze Nachricht und hält sie offen", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "acp", prompt: `Bitte NACHTRAG ${LANG}` });
    await hub.until(async () => (await hub.events(id)).filter((e) => e.type === "assistant").length === 2, "zweiter Abschnitt");
    const teile = (await hub.events(id)).filter((e) => e.type === "assistant");
    expect(teile).toHaveLength(2);
    const ganze = teile.map((e) => String(e.payload.text)).join("");

    await app.goto(`${hub.origin}/#/sessions/${id}/seq/${teile[1]!.seq}`);
    const answer = app.locator(".tail-scroll .event.assistant").first();
    await expect(level(app, "overview")).toHaveAttribute("aria-checked", "true");
    await expect(answer).toHaveAttribute("data-seq", String(teile[0]!.seq));
    // Im Überblick ist eine lange Nachricht zu — eine Fundstelle hält sie offen, bis der Leser sie zuklappt.
    await expect(answer).not.toHaveAttribute("data-folded", "true");
    await expect(answer).toContainText(ganze);
  });
});
