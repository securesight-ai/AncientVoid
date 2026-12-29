import { createServer, type Server } from "node:http";
import { test, expect, dockGo } from "../support/fixtures.ts";
import type { Page } from "@playwright/test";
import { freePort } from "../support/ports.ts";

/**
 * EPIC-P131 T131.8 (ADR-0184 Regel 3, AC-P131-2/-3/-10/-13/-18): Die Modelle des Evo als eigene Quellen.
 * Eine Attrappe der Brücke am Test-Hub — mit denselben drei Bedingungen wie das Original (Host, Kennung,
 * kein Origin) — liefert Liste und Detail aus einem veränderlichen Stand; eine llama.cpp-Attrappe steht
 * für Halogen. Die Seite liest nur das Feld `pool` und die `features`, nie die Engine-Art.
 */

const brueckePort = await freePort();
const halogenPort = await freePort();
const ISO = "2026-12-29T15:00:00.000Z";
const KENNUNG = "ancientvoid-local";

type Kurz = { id: string; label: string; zustand: "verfügbar" | "lädt" | "aktiv" | "wartet" | "gesperrt"; grund: string | null; seit: string | null; letzt: string | null; giB: { belegt: number | null; plan: number } | null; kontext: number | null; live: Record<string, unknown> | null; laufend: Record<string, unknown> | null };
const verfuegbar = (id: string, label: string, plan: number, kontext: number): Kurz => ({ id, label, zustand: "verfügbar", grund: null, seit: null, letzt: null, giB: { belegt: null, plan }, kontext, live: null, laufend: null });
const stand = {
  modelle: [verfuegbar("gemma-4-12b", "Gemma 4 12B", 24, 160768), verfuegbar("muse-glimmer-1.5-30b-uncensored", "Muse Glimmer 1.5 30B", 24, 65536), verfuegbar("qwen4-35b", "Qwen4 35B A3B", 46, 131072)] as Kurz[],
  details: {} as Record<string, Record<string, unknown>>,
};
let brueckeStatus: 200 | 503 = 200;
const gesehte: { host: string | undefined; kennung: string | undefined; origin: string | undefined }[] = [];

const museAktiv = (tempoTokS: number): void => {
  const kurz: Kurz = { id: "muse-glimmer-1.5-30b-uncensored", label: "Muse Glimmer 1.5 30B", zustand: "aktiv", grund: null, seit: ISO, letzt: ISO, giB: { belegt: 21.8, plan: 24 }, kontext: 65536, live: { aktiv: 1, phase: "execute", alterAktivS: 11.2, wartende: 0, tempoTokS, tempoStueckeS: 51.9 }, laufend: { seitS: 12.5, erstesNachS: 1.02, stuecke: 611 } };
  stand.modelle = [stand.modelle[0]!, kurz, stand.modelle[2]!];
  stand.details[kurz.id] = {
    ...kurz,
    zaehler: { anfragen: 19, abgeschlossen: 18, abgelehnt: 0, fehlgeschlagen: 0, eingabeToken: 122035, ausgabeToken: 6996 },
    histogramm: { erstesS: { anzahl: 18, summeS: 257.2 }, dauerS: { anzahl: 18, summeS: 412.9 } },
    kv: { residentToken: 52608, kapazitaetToken: 65536 },
    sonde: { metrics: { status: 200, form: "prometheus" }, health: { status: 200, form: "json" }, usageStrom: "ja" },
    wortlaut: null,
    antworten: [{ id: "1-0", at: ISO, dauerS: 9.7, erstesNachS: 1.02, stuecke: 611, eingabeToken: 122035, ausgabeToken: 484, finish: "stop" }],
  };
};

let bruecke: Server;
let halogen: Server;
test.beforeAll(async () => {
  bruecke = createServer((req, res) => {
    gesehte.push({ host: req.headers.host, kennung: req.headers.authorization, origin: req.headers.origin });
    if (brueckeStatus !== 200) {
      res.writeHead(brueckeStatus);
      return res.end();
    }
    // Die drei Bedingungen der echten Brücke: Loopback-Host, Kennung, kein Origin.
    if (req.headers.origin || req.headers.host !== `127.0.0.1:${brueckePort}` || req.headers.authorization !== `Bearer ${KENNUNG}`) {
      res.writeHead(403);
      return res.end();
    }
    res.writeHead(200, { "content-type": "application/json" });
    if (req.url === "/v1/status") return res.end(JSON.stringify({ erzeugt: ISO, alterS: 0, modelle: stand.modelle }));
    const id = decodeURIComponent((req.url ?? "").replace("/v1/status/", ""));
    const modell = stand.details[id];
    return res.end(JSON.stringify(modell ? { erzeugt: ISO, alterS: 0, modell } : { error: { message: "unbekannt" } }));
  });
  halogen = createServer((_req, res) => {
    res.writeHead(200, { "content-type": "text/plain" });
    res.end("# TYPE llamacpp:tokens_predicted_total counter\nllamacpp:tokens_predicted_total 500\n# TYPE llamacpp:predicted_tokens_seconds gauge\nllamacpp:predicted_tokens_seconds 50.4\n");
  });
  await new Promise<void>((r) => bruecke.listen(brueckePort, "127.0.0.1", r));
  await new Promise<void>((r) => halogen.listen(halogenPort, "127.0.0.1", r));
});
test.afterAll(async () => {
  bruecke?.close();
  halogen?.close();
});

test.use({
  hubOptions: {
    inference: {
      intervalSec: 1,
      windowHours: 24,
      engines: [
        { id: "evo", kind: "pool", url: `http://127.0.0.1:${brueckePort}`, label: "Evo" },
        { id: "halo", kind: "llamacpp", url: `http://127.0.0.1:${halogenPort}/metrics`, label: "Halogen Stub" },
      ],
    },
  },
});

async function openInferenz(page: Page): Promise<void> {
  await page.setViewportSize({ width: 412, height: 850 });
  await page.reload();
  await dockGo(page, "Statistik");
  await page.getByRole("tab", { name: "Inferenz" }).click();
  await expect(page.locator(".inference-quellen .ui-chip").first()).toBeVisible();
}
const chip = (page: Page, name: string) => page.locator(".inference-quellen .ui-chip", { hasText: name });

test("Chips je Modell; nicht geladen zeigt „verfügbar, nicht geladen“ mit Planwert statt Helden voller Striche (AC-P131-2)", async ({ app }) => {
  await openInferenz(app);
  await expect(chip(app, "Gemma 4 12B")).toBeVisible();
  await expect(chip(app, "Muse Glimmer 1.5 30B")).toBeVisible();
  await expect(chip(app, "Qwen4 35B A3B")).toBeVisible();
  await expect(chip(app, "Halogen Stub")).toBeVisible();
  await chip(app, "Gemma 4 12B").click();
  await expect(app.locator('[data-pool-zustand="verfügbar"]').first()).toContainText("verfügbar, nicht geladen");
  await expect(app.locator('.inference-kacheln [data-pool-zustand="verfügbar"]')).toContainText(/Planwert 24 GiB/);
  await expect(app.getByText("Decode jetzt")).toHaveCount(0);
  await expect(app.getByText(/nicht geladen — im Katalog, kein Prozess/)).toBeVisible();
  // Die Seite hat nach dem Feld `pool` gerendert, nicht nach der Art: kein Text „pool“ taucht als Rohwert auf.
  await expect(app.getByText(/^\s*pool\s*$/)).toHaveCount(0);
});

test("Antwort läuft: tok/s aus der Tafel, Phase und laufende Antwort — der Wert wechselt zwischen zwei Abrufen (AC-P131-3, AC-P131-21)", async ({ app }) => {
  museAktiv(52.3);
  await openInferenz(app);
  await chip(app, "Muse Glimmer 1.5 30B").click();
  await expect(app.locator(".inference-hero").getByText("52,3")).toBeVisible({ timeout: 8_000 });
  await expect(app.locator('[data-pool-zustand="aktiv"]').first()).toContainText("aktiv");
  await expect(app.locator('[data-pool-zustand="aktiv"]').first()).toContainText(/belegt 21,8 GiB von 24 GiB Plan/);
  await expect(app.getByText(/Antwort läuft seit 12,5 s/)).toBeVisible();
  // Der zweite Abruf bringt eine andere Rate der Engine — die Seite folgt (kein stehender Wert).
  museAktiv(30.1);
  await expect(app.locator(".inference-hero").getByText("30,1")).toBeVisible({ timeout: 8_000 });
  await expect(app.locator(".inference-hero").getByText("52,3")).toHaveCount(0);
  // Stufe 2 daneben: die Zeile je Antwort aus dem Stromweg.
  await expect(app.getByText(/usage_strom: ja/)).toBeVisible();
});

test("lädt steht am Chip — innerhalb der schnelleren Liste (P118: Kaltstart 5–8 s)", async ({ app }) => {
  await openInferenz(app);
  const laedt: Kurz = { ...stand.modelle[0]!, zustand: "lädt", seit: ISO, giB: { belegt: null, plan: 24 } };
  stand.modelle = [laedt, stand.modelle[1]!, stand.modelle[2]!];
  stand.details[laedt.id] = { ...laedt, zaehler: null, histogramm: null, kv: null, sonde: { metrics: null, health: null, usageStrom: "nicht_gefragt" }, wortlaut: null, antworten: [] };
  await expect(chip(app, "Gemma 4 12B")).toContainText("⟳", { timeout: 8_000 });
  await expect(chip(app, "Gemma 4 12B")).toHaveAttribute("data-tip", "lädt");
  await chip(app, "Gemma 4 12B").click();
  await expect(app.locator('[data-pool-zustand="lädt"]').first()).toContainText("Zustand des Modells: lädt");
  await expect(app.locator('[data-pool-zustand="lädt"]').first()).toContainText(/seit 15:00:00 UTC/);
  await expect(app.getByText(/lädt seit/)).toBeVisible();
});

test("Brücke weg: die Evo-Chips zeigen ✕ und den Satz mit Host, Halogen bleibt grün; ohne Netz bleibt der letzte Stand (AC-P131-11, AC-P131-13)", async ({ app }) => {
  // Die Fristen hier sind großzügig (Hub-Takt 1 s × Listen-Takt 4 s unter der Last zweier Test-Hubs);
  // die AC nennt keine Zahl, K9 sagt: sichtbar in unter 60 s.
  museAktiv(52.3);
  await openInferenz(app);
  await expect(chip(app, "Halogen Stub")).not.toContainText("✕");
  brueckeStatus = 503;
  try {
    await expect(chip(app, "Muse Glimmer 1.5 30B")).toContainText("✕", { timeout: 15_000 });
    await expect(chip(app, "Qwen4 35B A3B")).toContainText("✕");
    await expect(chip(app, "Halogen Stub")).not.toContainText("✕");
    await chip(app, "Muse Glimmer 1.5 30B").click();
    await expect(app.locator(".inference-fehler").first()).toContainText(/Modell-Dienst „Evo“ auf 127\.0\.0\.1:\d+ meldet HTTP 503/);
    // K10: der letzte bekannte Stand bleibt mit seiner Zeit stehen, statt zu verschwinden.
    await expect(app.locator("[data-pool-zustand]").first()).toBeVisible();
    await expect(app.locator("[data-pool-zustand]").first()).toContainText(/seit 15:00:00 UTC/);
  } finally {
    brueckeStatus = 200;
  }
  await expect(chip(app, "Muse Glimmer 1.5 30B")).not.toContainText("✕", { timeout: 15_000 });
  // Nach der Erholung trägt der Stand wieder sein Alter neben dem Fenster.
  await expect(app.locator(".inference-hinweis", { hasText: /gerade gemessen|Daten \d+ s alt/ }).first()).toBeVisible({ timeout: 15_000 });
});

test("Snapshot mit unbekannter Art rendert aus features — kein Absturz, Karten aus null bleiben Striche (AC-P131-18)", async ({ app }) => {
  await app.route("**/api/inference/snapshot*", async (route) => {
    const antwort = await route.fetch();
    const koerper = await antwort.json();
    koerper.kind = "xyz";
    await route.fulfill({ response: antwort, json: koerper });
  });
  await openInferenz(app);
  await chip(app, "Halogen Stub").click();
  await expect(app.locator(".inference-hero").getByText("50,4")).toBeVisible({ timeout: 8_000 });
  await expect(app.getByText(/Verteilungen brauchen Einzel-Requests/)).toBeVisible();
  await expect(app.locator(".inference-fehler")).toHaveCount(0);
});

test("390×844: sechs Chips und der Zustand halten in der Breite", async ({ app }) => {
  stand.modelle = [
    ...stand.modelle.slice(0, 3),
    verfuegbar("inkling-2-mini", "Inkling 2 Mini", 50, 262144),
    verfuegbar("nemochonk-nano-95b-a7b", "NemoChonk Nano 95B", 54, 131072),
  ];
  await app.setViewportSize({ width: 390, height: 844 });
  await app.reload();
  await dockGo(app, "Statistik");
  await app.getByRole("tab", { name: "Inferenz" }).click();
  await expect(app.locator(".inference-quellen .ui-chip")).toHaveCount(6, { timeout: 8_000 });
  const breite = await app.locator(".inference-quellen").evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth }));
  expect(breite.scroll).toBeLessThanOrEqual(breite.client + 1);
});
