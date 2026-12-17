---
id: BUG-0410
slug: zoom-spec-zaehlt-vor-dem-shell
status: done
severity: S3
area: tests
instance: ci
commit: "ef28a42ec"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1368"
epic: ""
created: 2026-12-17
reporter: "PR-Pflege #1351 (Agent)"
---

# BUG-0410 — Zoom-Spec entscheidet „Schublade zu“, bevor der Shell steht

## Gesehen

Die E2E-Spec „BUG-0113: Dateien-Schublade und ihr Kopf bleiben im Fenster“
(`e2e/specs/zoom-flaechen.spec.ts`) entscheidet nach jedem Reload sofort über
`locator(".files-sidebar.drawer").count()`, ob sie die Schublade neu öffnen muss. Antwortet der Hub
auf das Start-Gate (`GET /api/adapters`) langsamer als der Zähl-Aufruf dauert, steht der Shell noch
nicht — die Zahl ist 0, die Spec will neu öffnen und klickt den Reiter „Befehle“. Der Klick landet in
der Schublade, die inzwischen mit dem Shell offen ist und die Reiterleiste überdeckt: er wartet bis
zum Test-Timeout (120 s). Der Wiederholungsversuch verliert dasselbe Rennen erneut.

## Erwartet

Die Spec zählt erst, wenn die Session-Ansicht steht. Eine über den Reload gemerkte offene Schublade
wird nie „neu geöffnet“.

## Repro

Test-Hub, `npx playwright test`; das Start-Gate wird künstlich verzögert.

1. Wegwerf-Kopie der Spec anlegen und im Test „BUG-0113: Dateien-Schublade …“ als erste Zeile einfügen:
   `await app.route("**/api/adapters", async (route) => { await new Promise((done) => setTimeout(done, 1500)); await route.continue(); });`
2. `npx playwright test <kopie>.spec.ts --project=mobile -g "BUG-0113: Dateien-Schublade"`

**Ergebnis nach Schritt 2:** `Error: locator.click: Test timeout of 120000ms exceeded.` —
`… from <aside aria-label="Dateibaum" … class="files-sidebar drawer"> subtree intercepts pointer events`.

**Häufigkeit:** auf dem Hosted-Runner manchmal — gesehen am 16.12.2026 auf PR #1351, `e2e-pr-shards (3)`,
Original und Retry; ohne Verzögerung lokal nicht.

Beleg aus der Trace des CI-Laufs (Artefakt `e2e-pr-report-shard-3`, Run 49897953991): Stufen 2–14
der Zoommatrix zählen 60–110 ms nach Reload-Start mindestens eine Schublade; Stufe 15 (Zoom 200 %,
Schrift 130 %) zählt nach 106 ms `0`, 280 ms später steht die Reiterleiste — mit der offenen Schublade.
Im Seitenabzug des Fehlversuchs steht „Letzter Auftrag: dummy user #400“ — die Dummy-Session hatte
bis dahin 400 Züge geliefert. Dass der Hub dadurch auf das Start-Gate langsamer antwortete, ist
naheliegend, aber nicht gemessen.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | GitHub-gehosteter Runner (`e2e-pr`, PR #1351) / lokal reproduziert mit verzögertem Start-Gate |
| Commit | `ef28a42ec` (Merge-Ref des PR; die Spec ist seitdem unverändert) |
| Node-Version | 24 (CI) / 26 (lokal) |
| Adapter | dummy |
| Repro-Weg | Test |

## Logs

```text
Error: locator.click: Test timeout of 120000ms exceeded.
  - waiting for locator('.subtabs-wrap').first().getByRole('button', { name: /^Befehle/ })
  - <div role="group" aria-label="Quellenart" class="files-source-kinds">…</div> from
    <aside aria-label="Dateibaum" data-testid="files-sidebar" class="files-sidebar drawer">…</aside>
    subtree intercepts pointer events      (231 × hintereinander; im Retry 229 ×, dort `files-head`)
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| E2E | `e2e/specs/zoom-flaechen.spec.ts` — „BUG-0113: Dateien-Schublade …“ mit verzögertem Start-Gate (Repro oben) | rot (Timeout nach 2,0 min) |

Der Defekt sitzt in der Spec selbst; kein Unit-Test und kein Produktcode betroffen.

## Eingrenzung

`e2e/specs/zoom-flaechen.spec.ts:273` — `count()` unmittelbar nach `page.reload()`. Gegenstelle:
`apps/pwa/src/app/main.tsx:118` rendert bis `ready` nur den `TokenGate`, und `ready` setzt
`apps/pwa/src/app/use-app-boot.ts:41–44` erst nach `hubApi.adapters()`. Mit dem Shell erscheint die
Schublade — `FilesLayer` liest „offen“ synchron aus `localStorage` (`state-store.ts`, Schlüssel
`ancientvoid.files.v1`).

Nicht betroffen: die Nachbar-Spec „Browser-Panel“ im selben Sweep — ihr Panel startet jede Ladung
geschlossen (`BrowserLayer.tsx:12`), dort ist `0` immer die richtige Antwort.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (URL in `forge:`)
- [x] `bugfix`

## Fix (17.12.2026)

Ursache: `e2e/specs/zoom-flaechen.spec.ts:273` — die Spec leitet „Schublade ist zu“ aus einer DOM-Abfrage
ab, die vor dem App-Shell nichts über die Schublade sagt.

Änderung: Das `reopen` des Tests wartet zuerst, bis die Reiterleiste der Session-Ansicht sichtbar ist
(`expect(…".subtabs-wrap").toBeVisible()`), und zählt erst dann. Die Leiste erscheint mit dem Shell,
die Schublade im selben Render — ab da ist die Zählung entscheidend. Kein Produktcode geändert.

Test: Repro oben — ohne Fix rot (2,0 min Timeout, Schublade fängt den Klick ab), mit Fix grün (34 s,
15 Stufen je 1,5 s verzögertes Gate). Danach `npx playwright test e2e/specs/zoom-flaechen.spec.ts`
über alle Projekte: 16 grün.

Gates: `npm run lint`, `npm run typecheck` grün; pre-push (Lint, Typecheck, check:arch, check:di) grün.

PR: [#1369](https://github.com/securesight-ai/AncientVoid/pull/1369)
