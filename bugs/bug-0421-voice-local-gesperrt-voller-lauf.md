---
id: BUG-0421
slug: voice-local-gesperrt-voller-lauf
status: done
severity: S3
area: tests
instance: dev
commit: "d2f459fcc"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1445"
epic: "EPIC-P117"
created: 2026-12-18
reporter: "Gate-Lauf im Abschluss EPIC-P117 (Agent)"
---

# BUG-0421 — `voice-local.spec.ts:123` ist im vollen E2E-Lauf rot („Bildschirm gesperrt“ erscheint nicht), isoliert grün

## Gesehen

Im vollen `npm run test:e2e` des Gate-Laufs (zwei Worker, geteilter Arbeitsrechner) blieb bei
`e2e/specs/voice-local.spec.ts:123` die Meldung „Bildschirm gesperrt — Aufnahme läuft weiter“ aus:
10 s lang nicht gefunden, obwohl die Aufnahme lief (Status „⏹ Aufnahme läuft 0:09 — erneut tippen
stoppen“). Derselbe Fall allein, fünfmal hintereinander: grün, 2,2–2,5 s je Lauf.

## Erwartet

Nach dem Sichtbarkeitswechsel während einer laufenden Aufnahme steht die Meldung im Status der
Sprach- Taste — im vollen Lauf so wie isoliert, innerhalb der 10 s des Falls.

## Repro

**Nur im vollen Lauf gesehen (einmal), isoliert nicht reproduziert.** Weg: PWA (Playwright Chromium,
Projekt `mobile`), E2E-Hub der Suite.

1. `npm run gate` in einem frischen Worktree von `main` `d2f459fcc` (frisches `npm ci`), zwei
   Playwright-Worker.
2. Im Protokoll: `[mobile] › e2e/specs/voice-local.spec.ts:123:3 › Lokale Spracherkennung (T10.2) ›
   Gesperrter Bildschirm lässt die Aufnahme weiterlaufen — Mikrofonverlust bricht sichtbar ab
   (BUG-0177)` — ✘ nach 12,3 s.
3. Allein: `npx playwright test e2e/specs/voice-local.spec.ts --project=mobile -g "Gesperrter
   Bildschirm lässt die Aufnahme weiterlaufen" --repeat-each=5`.

**Ergebnis nach Schritt 3:** `5 passed (11.0s)`.

**Häufigkeit:** einmalig / nicht reproduziert — einmal in einem vollen Lauf, isoliert 5 von 5 grün.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (E2E-Hub der Playwright-Suite) |
| Commit | `d2f459fcc` (origin/main, 18.12.2026) |
| Node-Version | 26.13.1 |
| Adapter | opencode (Stand-in) |
| Repro-Weg | PWA — Playwright, Projekt `mobile`; voller Lauf gegen Einzellauf |
| Rechner | 16 Kerne, geteilter Arbeitsrechner (Load um 5 durch andere Prozesse vor dem Lauf, bis etwa 10 während des Laufs) |

## Logs

`npm run test:e2e` im Gate-Lauf, 18.12.2026 15:56:38 UTC (Test Nr. 894), Auszug:

```text
✘  894 [mobile] › e2e/specs/voice-local.spec.ts:123:3 › … Gesperrter Bildschirm lässt die Aufnahme
    weiterlaufen — Mikrofonverlust bricht sichtbar ab (BUG-0177) (12.3s)

Error: expect(locator).toBeVisible() failed
Locator: getByText(/Bildschirm gesperrt — Aufnahme läuft weiter/)
Expected: visible
Timeout: 10000 ms
Error: element(s) not found
  132 |       document.dispatchEvent(new Event("visibilitychange"));
  133 |     });
> 134 |     await expect(app.getByText(/Bildschirm gesperrt — Aufnahme läuft weiter/)).toBeVisible();

Seitenzustand beim Abbruch (Aria-Momentaufnahme, ohne Token):
  - button "Aufnahme stoppen" [pressed]
  - status: ⏹ Aufnahme läuft 0:09 — erneut tippen stoppen Live-Wörter brauchen ein streamendes ASR
            am Hub (stt.streaming) — der Text erscheint hier nach dem Stoppen.

Einzellauf, 18.12.2026 16:10 UTC:
  ✓ 1 … (2.4s)  ✓ 2 … (2.4s)  ✓ 3 … (2.4s)  ✓ 4 … (2.5s)  ✓ 5 … (2.2s)
  5 passed (11.0s)
```

Gesamt des Gate-Laufs: `1134 passed, 2 failed, 51 skipped (46.1m)`; der zweite Fall ist
`e2e/specs/repo-galaxie.spec.ts:115` (33,2 s, 30-s-Limit; isoliert 5 von 5 grün) — dasselbe Muster,
dort bereits als lastabhängig in [BUG-0415](bug-0415-gate-teardown-enotempty-hubtests.md) vermerkt.

## Tests

| Ring | Befehl / Datei | Stand |
|---|---|---|
| E2E | `npx playwright test e2e/specs/voice-local.spec.ts --project=mobile -g "Gesperrter Bildschirm lässt die Aufnahme weiterlaufen" --repeat-each=5` | grün, 5/5 |
| E2E | `npm run test:e2e` im vollen Lauf (zwei Worker) | rot — 1134 bestanden, 2 failed, 51 skipped; dieser Fall ist einer der zwei |
| Unit | — | keine Datei deckt „Meldung nach Sichtbarkeitswechsel bleibt stehen“ ab |

Welcher Test **müsste** den Fall fangen: die Spec selbst, im vollen Lauf. Ob der Fehler im Test
(Zeitlimit, Reihenfolge gegen die asynchrone Statusabfrage) oder in der Anzeige liegt, ist offen —
Vorschlag für `bugfix`: zuerst den Status der Sprach- Taste im Fehlerfall ausgeben (welcher Text
stand dort, wie lange), dann erst das Zeitlimit oder die Reihenfolge ändern.

## Eingrenzung

`apps/pwa/src/features/stt/presentation/use-push-to-talk.ts`:

- `:132-135` — der Listener auf `visibilitychange` setzt bei `visibilityState === "hidden"` die
  Meldung `stt.locked_reco` als Info, sonst leert er sie. Voraussetzung: `recording` ist wahr, wenn
  der Listener hängt.
- Die Momentaufnahme zeigt im Status den Hinweis zu `stt.streaming` statt der Meldung. Nicht
  untersucht: ob ein späterer asynchroner `setInfo` (Statusabfrage der Engine, `:60`) die Meldung
  überschreibt, oder ob der Listener im Augenblick des Ereignisses noch nicht hing.

Nicht geprüft: Handy (echtes Gerät), Verhalten im vollen Lauf mit einem Worker, Hub-Log zu diesem
Zeitpunkt.

**Schwere S3:** Der Fall macht `npm run gate` auf einem geteilter Rechner rot und blockiert damit
den DoD-Nachweis eines Epics; ein Wiederholen allein ist nach CI-Runbook kein Pass. Die Aufnahme
selbst lief weiter (BUG-0041 greift), ob die Nutzerin die Meldung verpasst, ist ungeklärt.

Fund im Gate-Lauf zum Abschluss von [EPIC-P117](../epics/EPIC-P117-multi-modell-sessions.md) (§7);
kein Code dieses Epics liegt im Pfad der Spracherkennung.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt ([#1445](https://github.com/securesight-ai/AncientVoid/issues/1445), URL in `forge:`)
- [x] behoben (19.12.2026), siehe Abschnitt „Fix“

## Fix

Ursache: Der Listener auf `visibilitychange` hängt in einem Effekt, der nach dem Zeichnen läuft. Sperrt der Bildschirm davor (im vollen Lauf unter Last: das Ereignis vor dem Anhängen) oder schon beim Start, kommt kein weiteres Ereignis, und die Meldung bleibt aus. `use-push-to-talk.ts` prüft den Stand jetzt beim Anhängen mit. Test: `voice-local.spec.ts` „Bei schon verborgenem Dokument…“ erwartet die Meldung — ohne Fix rot, mit Fix 6/6 grün (`--repeat-each=3`, beide Fälle). Die Ursache ist aus dem Code und dem Zeitablauf abgeleitet; der Originalausfall im vollen Lauf wurde nicht erneut erzeugt.
