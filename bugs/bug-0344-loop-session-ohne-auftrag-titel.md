---
id: BUG-0344
slug: loop-session-ohne-auftrag-titel
status: done
severity: S3
area: pwa
instance: live
commit: ""
forge: "https://github.com/securesight-ai/AncientVoid/issues/665"
epic: EPIC-P88
created: 2026-12-02
reporter: Nutzer

## Nachtrag

Umnummeriert von BUG-0335 auf BUG-0344 (02.12.2026, EPIC-P94 T94.2): Die Nummer war doppelt
vergeben — auf `main` steht diese Akte, das GitHub-Issue #663 (Terminal-Auswahl-Geste)
führt die Nummer noch und bekommt seine Akte unter der nächsten freien Nummer. Das zugehörige
Issue #665 heißt jetzt BUG-0344.
---

# BUG-0335 — Loop-Session ohne Prompt-Text heißt „<Projekt> — ohne Auftrag“ statt nach ihrem Ziel

## Gesehen

Eine Loop-Session (`ralph-hub`, Betriebsart `dark`, Ziel `EPIC-P96` aus der Liste der
Projekt-Dokumente gewählt, kein eigener Auftragstext) steht auf der Karte der Übersicht als
„<Projekt> — ohne Auftrag!“. Der Nutzer: „Das ist falsch, dort muss das ausgewählte Epic etc.
stehen!“

## Erwartet

Die Karte zeigt das gewählte Ziel — den Titel des Dokuments („EPIC-P96 — Dark Fabric: …“), bei
einer Aufgabe deren Zeile aus dem Epic, bei einem getippten Kurznamen „<Kurzname> · <Loop>“.
Mit Auftragstext bleibt die erste Zeile der Name; ein ausdrücklich gesetzter Titel gewinnt.

## Repro

1. „Neue Session“, Loop `ralph-hub`, Betriebsart `dark` (bestätigen), unter dem Zielfeld „Aus den
   Dokumenten des Projekts wählen“ ein Epic antippen, Agent und Modell wählen, Prompt leer lassen.
2. „Starten“, zurück zur Übersicht.

**Ergebnis nach Schritt 2:** Karte „<Projekt> — ohne Auftrag!“.

**Häufigkeit:** immer, wenn eine Loop-Session ohne Prompt-Text startet (auch Automationen mit
Loop-Ziel ohne Auftragstext).

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (`127.0.0.1:7373`), PWA im Browser |
| Commit | `91bf0be1` |
| Node-Version | 26.x |
| Adapter | `loop:ralph-hub` (Betriebsart `dark`) |
| Repro-Weg | PWA (Nutzermeldung 02.12.2026) · Hub-Integrationstest |

## Logs

Kein Fehler im Journal — der Titel ist schlicht `null` (`GET /api/sessions/<id>` → `title: null`),
die Karte fällt auf `common.no_order`.

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Integration | `apps/hub/test/modules/loops/loop-targets.test.ts` „BUG-0335: …“ | neu; rot ohne Fix (`title` null) |
| E2E | `e2e/specs/ralph-hub.spec.ts` „ADR-0142 …“ (Titel nach dem Start) | neu; rot ohne Fix |

## Eingrenzung

`packages/core/src/modules/sessions/session-manager-workspace.ts` (`create`): `title` kommt aus
`prompt` oder `spec.title` — beides fehlt bei einer Loop-Session, deren Ziel aus der Liste kommt.
`apps/pwa/src/features/overview/Dashboard.tsx`: ohne `focus`/`title` zeigt die Karte
`common.no_order`. Seit ADR-0142 ist der Weg über die Liste der Normalfall, seit ADR-0141 startet
der Dark-Lauf ohne Prompt.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix` — PR folgt
