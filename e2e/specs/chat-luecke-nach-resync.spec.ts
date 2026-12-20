import { test, expect, sessionTab } from "../support/fixtures.ts";

/** BUG-0404: Fehlt im Journal dauerhaft ein Ereignis, nimmt die Verbindung die Antwort
 *  nach fünf Resyncs an — die Lücke muss dann im Chat stehen statt nur in der seq-Zählung. */
test("eine Lücke, die kein Resync schließt, steht als Systemzeile im Chat", async ({ app, hub }) => {
  test.setTimeout(40_000);
  const id = await hub.createSession({ adapter: "opencode", prompt: "Lücke nach Resync" });
  const event = (seq: number) => ({ seq, ts: new Date().toISOString(), sessionId: id, type: "assistant", summary: `Block ${seq}`, payload: { text: `Block ${seq}` }, blobRef: null });
  let resyncs = 0;
  await app.routeWebSocket((url) => url.pathname === `/api/events/${id}/tail`, (route) => {
    route.onMessage((raw) => {
      const msg = JSON.parse(String(raw)) as { type: string };
      const gap = JSON.stringify({ type: "events", events: [5, 6].map(event), highWater: 6, dropped: false });
      if (msg.type === "hello") route.send(JSON.stringify({ type: "events", events: [1, 2, 3].map(event), highWater: 3, dropped: false, baseline: true }));
      if (msg.type === "hello" || msg.type === "resync") {
        if (msg.type === "resync") resyncs++;
        // seq 4 fehlt dauerhaft — die erste Lieferung und jede Resync-Antwort haben dieselbe Lücke.
        route.send(gap);
      }
    });
  });

  await app.goto(`${hub.origin}/#/sessions/${id}`);
  await sessionTab(app, "Chat");
  await expect(app.locator(".tail-scroll").getByText("Block 3")).toBeVisible();
  await expect(app.locator(".tail-scroll").getByText("Verlauf unvollständig: 1 Ereignis fehlt (#4)")).toHaveCount(0);
  // 0 + 250 + 750 + 2000 + 5000 ms Backoff, dann die sechste Antwort.
  await expect.poll(() => resyncs, { timeout: 30_000 }).toBe(5);
  await expect(app.locator(".tail-scroll").getByText("Block 6")).toBeVisible({ timeout: 30_000 });
  await expect(app.locator(".tail-scroll").getByText("Verlauf unvollständig: 1 Ereignis fehlt (#4)")).toHaveCount(1);
  // Die Verbindung steht am Kopf (der Punkt erscheint nur noch als Warnung, wenn sie nicht live ist).
  await expect(app.locator(".session-topbar")).toHaveAttribute("data-connection", "live");
  expect(resyncs).toBe(5);
});
