---
id: BUG-0426
slug: link-auf-geloeschte-session-stumm
status: done
severity: S3
area: pwa
instance: dev
commit: "df3995f0b"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1477"
epic: "EPIC-P117"
created: 2026-12-19
reporter: "Nutzerfund 19.12.2026 im Auftrag zur Session-Oberfläche; Repro Agent"
---

# BUG-0426 — Ein Link auf eine gelöschte Session endet stumm auf der Übersicht

## Gesehen

„Quell-Session öffnen“ im Banner „Führung: führt.“ einer per Übergabe entstandenen Session
wird getippt. Die Adresse springt auf `#/sessions/<Quelle>`, zu sehen ist aber die Übersicht —
keine Session, kein Hinweis, keine Fehlermeldung. Der Nutzer meldet: „bei Klick passiert bei mir
nichts“.

## Erwartet

Die Oberfläche sagt, dass die Session nicht (mehr) existiert, und bietet den Weg zurück zur
Übersicht. Ist der Hub nicht erreichbar, sagt sie das ebenfalls, statt eine gelöschte Session
vorzutäuschen. Ein Fehlschlagen des Ladens darf nie stumm in der Übersicht enden (Fail loud).

## Repro

Voraussetzung: Hub lokal, Handy-Breite (390 × 844), eine ruhige Session. Weg: PWA im Browser
(Playwright, Projekt `mobile`), Löschung der Quelle über `DELETE /api/sessions/<Quelle>`.

1. Karte der Quelle → Menü „⋯“ → „Übergeben…“ → Ziel-Provider `opencode` → „Übergeben“.
2. `DELETE /api/sessions/<Quelle>` → 204.
3. PWA neu laden. Das Ziel ist offen und zeigt „Führung: führt. Quell-Session öffnen“ —
   der Link trägt `href="#/sessions/<Quelle>"`.
4. „Quell-Session öffnen“ antippen.

**Ergebnis nach Schritt 4:** Adresse `#/sessions/<gelöschte Quelle>`. Sichtbar ist die
Übersicht (Abschnitt „Arbeitet 1“ mit der Karte des Ziels), sonst nichts — kein `.session-topbar`,
kein Banner, keine Meldung. Am PC (1440 × 900) derselbe Fall ohne Löschung öffnet die Quelle
korrekt: Adresse und Kachel-Titel wechseln.

**Häufigkeit:** immer (zwei Läufe, Handy). In der Produktinstanz des Nutzers zeigt bei zwei
von vier Sessions mit `handoverFrom` die Quelle auf eine Session ohne Journal und Snapshot
(`67e059a5…` → `807b3a93…`, `71c1954d…` → `96bcbe47…`).

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (E2E-Hub der Playwright-Suite, Projekt `alpha`) |
| Commit | `df3995f0b` (origin/main, 19.12.2026) |
| Node-Version | 26.13.1 |
| Adapter | dummy (Quelle) → opencode (Ziel, Stand-in `e2e/support/bin/opencode`) |
| Repro-Weg | PWA — Playwright Chromium, Projekt `mobile` (390 × 844) |

## Logs

Wegwerf-Spec (nicht committet), Lauf vom 19.12.2026 22:50 UTC, aufgezeichnete Werte (Herkunft
gekürzt):

```text
vor  Klick:  url  …/#/sessions/875db3f7-…   (Ziel)   href  #/sessions/4d557967-…
nach Klick:  url  …/#/sessions/4d557967-…   (gelöschte Quelle)
              .session-top-title: []   .lead-banner: []   .session-card .session-title: ["Wanderstab gelöscht"]
```

Die Netzwerkantwort der Route ist `GET /api/sessions/4d557967-…` → 404; die Oberfläche wechselt
ohne Ausgabe in die Übersicht.

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `apps/pwa/test/app/route.test.ts` (`parseAppHash`) | grün — kennt das Scheitern des Ladens nicht |
| E2E | `e2e/specs/uebergabe-modal.spec.ts` | grün — prüft nur das Öffnen des Ziels, nicht den Rückverweis |

Rot ohne Fix müsste ein E2E-Fall in `e2e/specs/uebergabe-modal.spec.ts` sein: Quelle löschen,
„Quell-Session öffnen“ antippen, eine Meldung mit `role="status"` erwarten (vorher: kein
Element). Die Unterscheidung 404 gegen „nicht erreichbar“ gehört als reine Funktion nach
`apps/pwa/src/app/route.ts` mit Test in `apps/pwa/test/app/route.test.ts`.

## Eingrenzung

`apps/pwa/src/app/use-hash-route.ts:93-98` — `hostApi(…).session(…)` endet für jede abgewiesene
Adresse in `.catch(() => setRoute({ view: "list", page: "dashboard" }))`: die Route fällt ohne
Meldung auf die Übersicht, die Adresse bleibt auf der toten Session. Der Fehler (404 oder Netz)
wird verworfen. Die Links, die dorthin führen, sind `LeadBanner.tsx:45-49` („Quell-Session
öffnen“) und `SessionTopbar.tsx:56-64` (↪ „Übergabe“); beide zeigen `record.handoverFrom`
ungeprüft.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix`: `use-hash-route.ts` meldet den Fehlschlag (`missing` an der Route), die Übersicht zeigt ihn als Leiste (`MissingSessionNote.tsx`); Unit-Test `route.test.ts`, E2E `uebergabe-modal.spec.ts` — ohne Fix rot, mit Fix grün
