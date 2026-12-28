---
id: BUG-0508
slug: automation-nicht-loeschbar
status: done
severity: S3
area: server
instance: dev
commit: ""
forge: ""
epic: "EPIC-P41"
created: 2026-12-28
reporter: "Nutzerrückmeldung vom 28.12.2026"
---

# BUG-0508 — Eine Automation lässt sich nicht löschen

## Gesehen

Unter „Automationen“ gibt es „Jetzt“, „Aktivieren“ und „Bearbeiten“, aber kein Löschen. Der Hub hat keine
`DELETE`-Route und der Speicher keine Methode zum Entfernen.

## Erwartet

Die Automation samt Verlauf ist nach einer Rückfrage weg und bleibt nach einem Neustart weg.

## Repro

1. Automation anlegen (`#/automationen`).
2. Sie wieder entfernen wollen.

**Ergebnis nach Schritt 2:** kein Weg dahin. **Häufigkeit:** immer.

## Behebung

`DELETE /api/automations/:id` (`automations.manage`), Journal-Ereignis `delete`, ungenutzte Auftragstexte werden
entfernt; Knopf „Löschen …“ mit Rückfrage im Detail. Laufende Sessions bleiben wie beim Deaktivieren bestehen.

## Tests

`apps/hub/test/features/automations/service.test.ts` („automation löschen“),
`apps/hub/test/composition/policy-automations.test.ts`, E2E `automations.spec.ts` („Automationen löschen“).
