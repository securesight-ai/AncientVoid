---
id: BUG-0490
slug: entwurfslink
status: done
severity: S3
area: pwa
instance: dev
commit: "a67165d09"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1864"
epic: P99
created: 2026-12-27
reporter: Codex
---

# BUG-0490 — Entwurfslink öffnet die Übersicht

## Gesehen und erwartet

Die PWA öffnet bei einem Entwurfslink mit Parametern die Übersicht. Erwartet ist die Werkstatt mit gewählter Quelle.

## Repro

1. Im lokalen Testhub als gekoppeltes Gerät die PWA öffnen.
2. Zu `#/entwuerfe?project=alpha&set=demo` wechseln.
3. Das Element `mockups-page` fehlt. Auch der dokumentierte Sessionlink fällt im Router durch.

## Umgebung und Logs

27.12.2026 23:03 CET, Chromium Desktop, Dummy-Hub und Node 26.13.1 auf a67165d09.
Playwright meldet `getByTestId('mockups-page'): element(s) not found`. Im Routentest ergibt
`#/entwuerfe?session=s1&set=demo` den Wert dashboard. Die Slug-Regel in
`apps/pwa/src/app/route.ts` verlangt das Ende des Hashs direkt nach dem Seitennamen.

## Testlücke

Der bisherige E2E-Fall wählte Projekt und Karte von Hand. Neue Fälle in
`route.test.ts` und `mockups-seite.spec.ts` prüfen den Direktaufruf.
