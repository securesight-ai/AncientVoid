---
id: BUG-0323
slug: client-verbindung-bei-langen-artex-missionen
status: open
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
| E2E | `e2e/specs/pentest-zwei-backends.spec.ts` | grün (Mock antwortet schnell — der lange Fall fehlt) |

## Eingrenzung

Entscheidung nötig, bevor Code fließt: Start-Aufruf antwortet sofort mit dem
Job und die Oberfläche pollt den Job-Status (der Journal-Eintrag existiert
bereits und führt `state`), oder der Start-Kanal bleibt, bekommt aber einen
Umbau. Kein Defekt am ARTEX-Pfad selbst — der liefert seit BUG-0321 zuverlässig
einen Endzustand.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [ ] `bugfix` — noch kein Fix (Entscheidung offen)
