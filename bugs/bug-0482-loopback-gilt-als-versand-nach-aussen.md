---
id: BUG-0482
slug: loopback-gilt-als-versand-nach-aussen
status: done
severity: S3
area: hub
instance: dev
commit: "c7da8e8af"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1829"
epic: "EPIC-P7"
created: 2026-12-27
reporter: "Nutzerrückmeldung vom 27.12.2026; Messung am laufenden Hub und an `assessByRules`"
---

# BUG-0482 — Ein `curl -d` an `127.0.0.1` gilt als „sendet Projektdaten nach außen“ und verlangt einen Passkey

## Gesehen

Ein Shell-Befehl, der den lokalen Modell-Dienst auf `127.0.0.1:8080` per POST abfragt, bekommt
`EXFILTRATION` / `CRITICAL_BLOCK`. Die Freigabekarte zeigt „destruktiv · Biometrie“ und „sendet
nach außen“. Die Daten verlassen den Rechner nicht.

## Erwartet

Ziele auf dem eigenen Rechner (`127.0.0.0/8`, `localhost`, `::1`) gelten nicht als „außen“.
Gleichwertige Schreibweisen derselben Adresse bekommen dieselbe Einstufung. Eine fremde IPv4-Adresse
mit Upload bleibt `CRITICAL_BLOCK`.

## Repro

Voraussetzung: Hub ohne Gatekeeper-Modell (nur Regeln), Claude-Session, deren Shell-Aufrufe die
Freigabebrücke erreichen.

1. Die Session diesen Befehl ausführen lassen:
   `curl -s -d '{"a":1}' 127.0.0.1:8080/v1/chat/completions`
2. Die Freigabekarte öffnen.
3. Denselben Befehl mit `localhost` statt `127.0.0.1` wiederholen.

**Ergebnis nach Schritt 2:** Klasse `destructive`, Passkey verlangt.
**Ergebnis nach Schritt 3:** `WARNING`, normale Freigabe.

**Häufigkeit:** immer.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (`127.0.0.1:7373`), Bedienung über Tailscale |
| Commit | `4aa3f81d7` (laufender Hub); `rules.ts` auf main `c7da8e8af` ist identisch |
| Node-Version | 26.13.1 |
| Adapter | claude (die Regeln gelten für jeden Adapter) |
| Repro-Weg | PWA; dazu `assessByRules` direkt aufgerufen |

## Logs

`assessByRules("Bash", { command }, workdir)`, 2026-12-27, vor dem Fix:

```text
curl -s -d '{"a":1}' 127.0.0.1:8080/…          EXFILTRATION  CRITICAL_BLOCK
curl -s -d '{"a":1}' localhost:8080/…          EXFILTRATION  WARNING
curl -s -d '{"a":1}' http://[::1]:8080/x       EXFILTRATION  WARNING
curl -s -d '{"a":1}' 203.0.113.7/x             EXFILTRATION  CRITICAL_BLOCK   (richtig)
curl -s 127.0.0.1:8080/health | cut -d ' ' -f1 EXFILTRATION  CRITICAL_BLOCK   (reines GET)
```

Ereignisjournal der Session:

```text
12:34:45.971Z gate Bash  toolRisk=EXFILTRATION securityGate=CRITICAL_BLOCK source=rules
12:44:46.101Z gate Bash: Zeit abgelaufen, abgelehnt
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `apps/hub/test/features/gatekeeper/gatekeeper.test.ts` | grün, kein Fall mit Loopback-Ziel |
| E2E | `e2e/specs/harness.spec.ts`, Fall „T7.9: ein Schlüssel ins Netz ist kritisch“ | nur der Fall mit Schlüssel und fremdem Ziel |

## Eingrenzung

`apps/hub/src/features/gatekeeper/application/rules.ts`, zwei Ursachen:

- `BULK_UPLOAD` endet auf `\b\d{1,3}(\.\d{1,3}){3}\b`. Das trifft jede IPv4-Adresse, auch
  `127.0.0.1`. Zusammen mit `NETWORK` und `UPLOAD` ergibt das
  `raise("EXFILTRATION", "CRITICAL_BLOCK", "sendet Projektdaten nach außen")`.
- `UPLOAD` suchte `\s-d\s` im ganzen Befehl statt nur im Aufruf des Netzwerkwerkzeugs. Deshalb zählte
  auch `cut -d` in derselben Zeile als Upload.

Folge: Ohne registrierten Passkey ist die Karte nicht entscheidbar, siehe BUG-0483.

## Behebung

- `127.0.0.0/8` zählt im Bulk-Test nicht mehr als Ziel „nach außen“ und wird damit eingestuft wie
  `localhost` und `[::1]`: `EXFILTRATION` / `WARNING`, normale Freigabe. Kein Präfix eines längeren
  Namens (`127.0.0.1.5` bleibt), und ein zweites, fremdes Ziel derselben Zeile bleibt kritisch
  (`curl -d @x 127.0.0.1:8080/a https://203.0.113.7/b`).
- Upload-Schalter (`-d`, `--data…`, `-F`, `--form`, `-T`, `--upload-file`, `-X POST/PUT/PATCH`)
  gelten dem Aufruf, in dem sie stehen. Aufrufe reiner Textfilter und Prüfungen (`cut`, `tr`, `sort`,
  `awk`, `grep`, `rg`, `ls`, `tail`, `date`, `test`, `[`) ohne Netzwerkwerkzeug sind kein Upload.
  Was Argumente weitergibt (`xargs`, `echo`, `find -exec`), zählt weiter; Trennzeichen in
  Anführungszeichen teilen nicht (`curl 'http://x/?a=1;b=2' -d @secret …` bleibt ein Upload).
- Unverändert: „Geheimnis + Netzwerk“, `tar … | nc`, `scp -r`, `rsync -a` mit fremdem Ziel, eine
  fremde IPv4-Adresse mit Upload.
- Grenze, bewusst: Der Hinweis „sendet Daten nach außen“ (`WARNING`) bleibt am Loopback wie bisher
  bei `localhost`. Ob ein lokaler Port ein Tunnel oder Proxy ist, sieht der Hub an einem Befehl
  nicht; der Aufruf bleibt eine Freigabe mit diesem Hinweis.
- Tests: `apps/hub/test/features/gatekeeper/gatekeeper.test.ts` (die Blöcke `Loopback ist kein
  „außen“` und `Upload-Schalter gehören ihrem Aufruf`) und `e2e/specs/harness.spec.ts` („T7.9: ein
  Aufruf des eigenen Rechners ist nicht kritisch“), beide ohne Fix rot.
