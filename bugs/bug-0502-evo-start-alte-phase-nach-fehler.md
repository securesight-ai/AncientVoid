---
id: BUG-0502
slug: evo-start-alte-phase-nach-fehler
status: done
severity: S4
area: pwa
instance: dev
commit: ""
forge: "https://github.com/securesight-ai/AncientVoid/issues/1925"
epic: ""
created: 2026-12-28
reporter: "Nutzerrückmeldung vom 28.12.2026 (BUG-0501), Bild des Formulars im E2E-Hub gegen die echte Brücke"
---

# BUG-0502 — Nach einem gescheiterten Evo-Start steht die alte Phase noch unter dem Grund

## Gesehen

Im Formular „Neue Session“ steht unter dem roten Grund eines gescheiterten Evo-Starts,
getrennt durch „Erneut starten“, weiter die Zeile der letzten Phase:

```text
über den Vermittler nicht erreichbar (…)
Erneut starten
Warte auf die Speicherprüfung
```

Der Balken ist weg, die Zeile liest sich aber, als ginge es weiter.

## Erwartet

Nach einem Fehler gibt es keine laufende Phase mehr: nur den Grund und „Erneut starten“.
Nach „Bereit“ bleibt die Phase stehen — der Probelauf ist es, der „Bereit“ bedeutet.

## Repro

1. PWA öffnen, „Neue Session“ wählen, Adapter pi.
2. `av-evo/halogen-qwen3.8-flash-next-uncensored-iq4xs` wählen, während der Evo nicht
   erreichbar ist.

**Ergebnis nach Schritt 2:** Grund, „Erneut starten“, darunter „Warte auf die Speicherprüfung“.

Ohne Ausfall, mit gestelltem Strom: Zeilen `line`, dann `error` — so prüft es
`e2e/specs/modus-modell.spec.ts`.

**Häufigkeit:** immer

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | Tailscale (Handy), Hub auf dem Arbeitsrechner |
| Commit | `a2d1c36ac` |
| Node-Version | 26.13.1 |
| Adapter | pi |
| Repro-Weg | PWA |

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `apps/pwa/test/features/session/use-loaders.test.ts` | rot ohne Fix (`line` bleibt „Warte auf die Speicherprüfung“) |
| E2E | `e2e/specs/modus-modell.spec.ts` („Evo zeigt Phase und Balken …“) | rot ohne Fix (Phase unter dem Grund) |

## Eingrenzung

`apps/pwa/src/features/session/application/use-evo-warm.ts`: Der Fehler setzt `error` und
lässt `line` stehen; `EvoStart.tsx` zeigt `line` ohne Bedingung.

## Behebung

Der Fehler löscht die Phase.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix`
