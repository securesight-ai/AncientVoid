---
id: BUG-0323
slug: client-verbindung-bei-langen-artex-missionen
status: done
severity: S3
area: pwa
instance: dev
commit: "c1cc26f4"
forge: "https://github.com/securesight-ai/AncientVoid/issues/617"
epic: EPIC-P93
created: 2026-12-01
reporter: agent
---

# BUG-0323 — lange Missionen: Client-Verbindung stirbt, der Hub bekommt das Ergebnis

## Gesehen

PWA und hubctl starten einen Scan über `POST /api/pentest/scan` und **warten
die Antwort ab**. Bei einer echten ARTEX-Mission (~30 min) stirbt die
Client-Verbindung lange vorher:

- Lauf 1 (2026-12-01, 00:03Z): hubctl nach ~9 min `fetch failed`; der Hub-Job
  lief weiter und wurde beim nächsten Hub-Neustart korrekt als
  „endete nicht (K7-Aufarbeitung)" verbucht.
- Lauf 2 (00:18Z): hubctl wieder `fetch failed`; der Hub-Job endete
  um 00:47Z **erfolgreich** — Ergebnis im Journal, Blob 140 Bytes,
  Output-Zeile mit dem sichtbaren Limit-Hinweis.

Auf dem Handy heißt das: Mission starten → Fehlermeldung, und der Treffer
taucht erst später im Verlauf auf. Der Datenpfad ist in Ordnung (K7), nur die
Antwortseite des Start-Aufrufs hält nicht so lange, wie der Auftrag braucht.

## Erwartet

Ein Start-Aufruf, der einen langen Auftrag auslöst, darf nicht der Ort sein,
an dem das Ergebnis abhängt — die Oberfläche muss den Auftrag nach dem Start
pollen (der Hub-Job-Status ist ja da und wird geführt) und das Ergebnis dort
abholen. Sichtbar sein muss beides: dass der Auftrag läuft, und später sein
Ergebnis.

## Repro

1. `hubctl scan <erlaubtes Ziel> --profile mission --backend artex --goal "<Goal>"`
2. Warten (die Mission läuft ~30 min).

**Ergebnis:** Client `fetch failed` nach ~9–10 min; `GET /api/pentest/jobs`
zeigt den Job anschließend `done` mit Blob ✓. In der PWA dasselbe Muster
(`PentestPage.tsx` wartet `await hubApi.pentestScan(...)`).

**Häufigkeit:** jeder Mission-Lauf über die Oberfläche, der länger als die
Client-Geduld läuft. Kurze Profile sind nicht betroffen.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (Hub 7373, ARTEX 8087, Docker Compose) |
| Commit | `c1cc26f4` (AncientVoid), ARTEX `5bd3dd2` (0.7.1) |
| Node-Version | 22.x |
| Adapter | artex |
| Repro-Weg | hubctl gegen den laufenden Hub (PWA gleicher Pfad) |

## Logs

```text
Job 368dc737: state done, finishedAt 2026-12-01T00:47:09Z,
  output "[ARTEX: Auftrag im Limit beendet (timeout) — Fundliste kann
  unvollständig sein]", blob 140 bytes — hubctl hatte da längst `fetch failed`
Job (Vorlauf, 00:03Z): state failed, "Hub neu gestartet — der Lauf endete
  nicht (K7-Aufarbeitung)" — Verhalten ist korrekt, nur eben nicht das Ergebnis
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `packages/core/test/modules/scan/multi-backend.test.ts` — der Start antwortet vor dem Backend | rot ohne Fix, grün mit Fix |
| Integration | `apps/hub/test/modules/scan/routes.test.ts`, `routes-artex.test.ts` — Start sofort, Ergebnis über die Detail-Route | rot ohne Fix, grün mit Fix |
| Integration | `apps/hubctl/test/scan.integration.test.ts` — hubctl pollt den Job bis zum Ende | rot ohne Fix, grün mit Fix |
| Integration | ebenda — ein Tick ohne Antwort wirft den Lesezyklus nicht raus | rot (neuer Fall), grün mit Fix |
| E2E | `e2e/specs/pentest-zwei-backends.spec.ts` — Lauf über die Oberfläche, Ergebnis im Verlauf | grün (18,3 s: der schnelle Zyklus holt es) |

**Live-Re-Verify (01.12.2026, Code gemergt in `cd5bc653`):** Der Start antwortet
sofort und hubctl lies den Job auf der laufenden Instanz — auch über einen
Hub-Neustart mitten im Lauf hinweg (der Auftrag selbst wurde nach dem Neustart
zu Ende gelesen, K7 hielt). Nachlass nach Nutzerentscheid vom 01.12.2026
umgesetzt: ein Poll-Tick ohne Antwort wird überlesen, der nächste zählt —
Antworten mit Fehlerstatus bleiben fail-loud. IntegrationsTest rot→grün.

Live verifiziert (01.12.2026, nach `5ee68e5d`): Mission über die laufende
Instanz (Job `a5df0a92`), Hub im Poll-Fenster neu gestartet — der Client
übersteht zwei Ticks im Ausfallfenster, liest weiter und gibt das volle
Ergebnis selbst (done, Blob 140 B). Ein Parallel-lauf mit gestorbenem
Altfall-Client wurde auf der Hubseite trotzdem zu Ende gebracht.

## Fix

Auftragsgemäß (Auftrag des Nutzers am 01.12.2026): der Start antwortet sofort mit dem Job,
das Ergebnis kommt nach. Im Dienst heißt das `startScan` (anantworten, Lauf im Hintergrund
weiterlaufen lassen) neben `scanNow` (wartend, für Aufrufer, die das Ergebnis wirklich sofort
brauchen); der Freigabepfad antwortet ebenso. PWA und hubctl lesen das Ergebnis über
`GET /api/pentest/jobs/:id` nach — die Seite in ihrem Zyklus und schneller, solange ein Job
läuft, hubctl bis zum Endzustand. Contract-Seite: ADR-0118, Nachtrag vom 01.12.2026.

## Eingrenzung

Entscheidung nötig, bevor Code fließt: Start-Aufruf antwortet sofort mit dem
Job und die Oberfläche pollt den Job-Status (der Journal-Eintrag existiert
bereits und führt `state`), oder der Start-Kanal bleibt, bekommt aber einen
Umbau. Kein Defekt am ARTEX-Pfad selbst — der liefert seit BUG-0321 zuverlässig
einen Endzustand.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix` — Fix im zugehörigen PR (Test rot ohne Fix, grün mit Fix)
