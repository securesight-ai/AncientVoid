---
id: BUG-0472
slug: faltknopf-klebt-am-zugknopf
status: done
severity: S4
area: pwa
instance: dev
commit: "9c815751b"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1764"
epic: ""
created: 2026-12-25
reporter: "Sichtprüfung zu BUG-0471 am Test-Hub, 25.12.2026"
---

# BUG-0472 — In den Details kleben „Nachricht einklappen“ und „Letzten Zug aufklappen“ zusammen

## Gesehen

Im Chat in den Details steht unter der jüngsten langen Nachricht, aufgeklappt,
„Nachricht einklappenLetzten Zug aufklappen“ — zwei Knöpfe ohne Luft, gelesen
als ein Wortlaut.

## Erwartet

Zwei Knöpfe, getrennt lesbar: „Nachricht einklappen“ und „Letzten Zug aufklappen“.

## Repro

Test-Hub, ACP-Stand-in, Handy (Pixel 7). Dasselbe Bild am PC.

1. Session mit dem ACP-Adapter anlegen, Prompt „Bitte STREAM …“ mit einer
   langen Zeile (die Antwort ist lang genug zum Falten), den Zug beenden lassen.
2. Die Session öffnen, Reiter „Chat“, Stufe „Details“.
3. Die jüngste Nachricht ist offen; darunter die beiden Knöpfe ansehen.

**Ergebnis nach Schritt 3:** der rechte Rand des Falt-Knopfs und der linke
Rand des Zug-Knopfs sind dieselbe Stelle — 0 px Abstand.

**Häufigkeit:** immer, wenn die jüngste Nachricht faltbar ist (Details).

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (Test-Hub der E2E) |
| Commit | `9c815751b` (Stand vor der Korrektur) |
| Node-Version | 26.13.1 |
| Adapter | ACP-Stand-in |
| Repro-Weg | PWA (Playwright, Handy und PC) |

## Logs

```text
e2e/specs/nachricht-aus-abschnitten.spec.ts, Details-Schritt, ohne die Korrektur:
  expect(zug.x - (falten.x + falten.width)).toBeGreaterThanOrEqual(8)
  Expected: >= 8   Received: 0
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| E2E | `e2e/specs/nachricht-aus-abschnitten.spec.ts`, Schritt „Details“ | rot: Abstand 0 px |

## Eingrenzung

`apps/pwa/src/features/session/presentation/EventRow.tsx:260–264`: Der
Falt-Knopf (`.message-fold`, seit „drei Chat-Stufen“) und der Zug-Knopf
stehen als zwei Inline-Knöpfe nebeneinander; `.message-fold` hatte keinen
Außenabstand (`10-voice-and-dock.css:411`).

## Behebung

`apps/pwa/src/app/styles/10-voice-and-dock.css`: `.event .message-fold` bekommt
`margin-right: var(--space-3)`. Mit der Zeile besteht die Spec am Handy
(2 bestanden).

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix`
