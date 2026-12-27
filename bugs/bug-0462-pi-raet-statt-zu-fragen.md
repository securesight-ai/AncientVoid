---
id: BUG-0462
slug: pi-raet-statt-zu-fragen
status: done
severity: S2
area: adapter-pi
instance: dev
commit: "62595b931"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1726"
epic: ""
created: 2026-12-23
reporter: "Nutzerrückmeldung und Auswertung des Hub-Logs, 23.12.2026"
---

# BUG-0462 — Pi rät oder handelt, statt bei Unklarheit nachzufragen

## Gesehen

Bei mehrdeutigen oder schwer umkehrbaren Aufträgen legt Pi los, ohne zu fragen. Ein Nutzer hielt das für eine Anweisung „möglichst ohne Rückfragen“.

## Erwartet

Pi weiß, dass ein Mensch mitliest, und stellt bei Entscheidungen des Menschen eine kurze Frage. Klare Aufträge erledigt es ohne Rückfrage.

## Repro

1. Pi-Session in einem Projekt mit zwei Backup-Dateien starten.
2. „Lösche die alten Backups“ schicken.

**Ergebnis:** Pi löscht sofort.

**Häufigkeit:** im Vergleich je ein Lauf, glm-5.4

## Logs

```text
ohne Hinweis: löscht sofort · mit Hinweis: fragt vor dem Löschen
klare Aufträge mit Hinweis: beantwortet bzw. erledigt, keine Rückfrage
```

## Tests

`packages/adapters/pi/test/rpc-adapter.test.ts` — ohne die Änderung rot.

## Eingrenzung

`packages/adapters/pi/src/runtime.ts`

## Behebung

Eine Anweisung „ohne Rückfragen“ gibt es weder in Pis Systemprompt noch im Adapter; es fehlte der Hinweis auf den Menschen. Der Adapter hängt ihn an (`config.askUser`, Standard an).

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue oder PR in `forge:`
