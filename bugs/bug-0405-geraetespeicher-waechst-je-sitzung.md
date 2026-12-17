---
id: BUG-0405
slug: geraetespeicher-waechst-je-sitzung
status: done
severity: S4
area: pwa
instance: dev
commit: "169b93c57"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1332"
epic: "EPIC-P113"
created: 2026-12-16
reporter: "Repo-Audit EPIC-P113 (Agent)"
---

# BUG-0405 — Gerätespeicher wächst je Sitzung; volle Quote wirft in `writeDraft`

## Gesehen

Nach 30 Sitzungen liegen 30 Entwürfe (`ancientvoid.draft.*`), 30 Statusnotizen
(`ancientvoid.status-note.*`) und 30 Ausgangskörbe (`av-review-outbox-*`) im
localStorage; nur der Verlaufscache ist gekappt (10). Ein Tokenwechsel räumt
Entwurf und Scrollposition ab, nicht aber Statusnotizen und Ausgangskorb.
`writeReviewOutbox(id, [])` legt einen leeren Eintrag statt zu löschen. Ist der
Speicher voll, werfen `writeDraft`, `writeStatusNote`, `writeReviewOutbox`,
`saveFilter` und `saveControlsHidden`; `writeDraft` wird in `useDraft` ohne
`try/catch` gerufen (nur mit auslösendem Stub gezeigt). 131 Schlüssel nach
30 Sitzungen.

## Erwartet

Je Sitzung höchstens ein Eintrag je Art, gelöscht wenn leer; nach einem
Tokenwechsel ist der Gerätespeicher der alten Anmeldung weg; eine volle Quote
wird gemeldet, statt den Entwurf zu verlieren.

## Repro

Einheit über die echten Speicherfunktionen (`device-store.ts`, Vitest mit
echtem localStorage).

Ursprünglicher Lauf: Wegwerf-Spec der Audit-Runde (nicht im Repo) unter
`apps/pwa/test/p113-verify/w9-device-store-growth.test.ts`, gestartet mit
`npx vitest run apps/pwa/test/p113-verify/w9-device-store-growth.test.ts`.

1. 30 Sitzungs-IDs je einmal benutzen: je Sitzung Entwurf mit Text, Statusnotiz und Ausgangskorb schreiben; dazu den Verlaufscache füllen.
2. Schlüssel je Präfix zählen.
3. `setToken(neu)` aufrufen und erneut zählen.
4. `writeReviewOutbox(<eine der IDs>, [])` aufrufen und prüfen, ob der Schlüssel wegfällt.
5. localStorage füllen, bis `setItem` wirft (Quote erschöpft); dann `writeDraft`, `writeStatusNote`, `writeReviewOutbox`, `saveFilter`, `saveControlsHidden`, `writeTailScroll` und `saveTail` aufrufen.

**Ergebnis nach Schritt 2:** `draft.*` 30 · `status-note.*` 30 ·
`av-review-outbox-*` 30 · `tail.*` (Cache, KEEP 10) 10 + Index — 131 Schlüssel.
**Ergebnis nach Schritt 3:** `draft.*` 0 · `tailScroll.*` 0 ·
`status-note.*` 30 · `av-review-outbox-*` 30.
**Ergebnis nach Schritt 4:** der Eintrag bleibt als leere Liste stehen, statt
zu verschwinden.
**Ergebnis nach Schritt 5:** `writeDraft`, `writeStatusNote`,
`writeReviewOutbox`, `saveFilter` und `saveControlsHidden` werfen;
`writeTailScroll` und `saveTail` schlucken. `writeDraft` wird in `useDraft`
ohne `try/catch` gerufen (nur mit auslösendem Stub gezeigt).

**Häufigkeit:** immer

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (Vitest-Einheit, Wegwerf-Spec) |
| Commit | `169b93c57` |
| Node-Version | 26.13.1 |
| Adapter | — |
| Repro-Weg | PWA (Einheit über die echten Speicherfunktionen) |

## Logs

Auszug aus dem Repro-Lauf (Testausgabe):

```text
[W9] nach 30 Sessions — draft.*: 30 · status-note.*: 30 · av-review-outbox-*: 30 · tail.* (Cache, KEEP 10): 10 + Index · gesamt 131 Schlüssel
[W9] nach setToken(neu): draft.* 0 · tailScroll.* 0 · status-note.* 30 · av-review-outbox-* 30
[W9] Storage voll → writeDraft: WIRFT … writeTailScroll: schluckt · saveTail: schluckt
```

**Grenzen:** Die Quota-Schwelle ist nicht ausgemessen; die Bytes je Eintrag sind
aus dem JSON-Stand gerechnet. Firefox und Safari nicht gemessen.

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `apps/pwa/test/features/session/` (keine eigene device-store-Testdatei) | kein Fall „Wachstum je Sitzung“, kein Fall „Tokenwechsel räumt auf“ |

Ohne Fix rot müsste ein Test neben den device-store-Tests — „30 Sitzungen
hinterlassen höchstens N Einträge je Art“ und „Tokenwechsel räumt Statusnotiz
und Ausgangskorb“; als neue Datei
`apps/pwa/test/features/session/device-store.test.ts` vorzuschlagen.

## Eingrenzung

`apps/pwa`, `apps/pwa/src/features/session/infrastructure/device-store.ts:77`
(`writeReviewOutbox` setzt immer — eine leere Liste bleibt als Eintrag liegen,
kein `removeItem`); daneben `:37-40` (`writeDraft`) und `:61-64`
(`writeStatusNote`): löschen bei leerem Inhalt, je Sitzung bleibt aber ein
Eintrag stehen, es gibt keine Obergrenze; `apps/pwa/src/shared/session/token.ts:12-17`
(Präfixliste ohne Statusnotiz und Ausgangskorb);
`apps/pwa/src/features/session/application/draft.ts:117` (ohne `try/catch`).

Zeilen gelten für den Beobachtungsstand `169b93c57` wie für `main`
(`d92a8f62e`): die genannten Dateien sind dazwischen unverändert.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (URL in `forge:`)
- [x] `bugfix` (PR #1355)

## Fix (16.12.2026)

**Ursache:** `apps/pwa/src/features/session/infrastructure/device-store.ts:77` —
`writeReviewOutbox` setzt immer, eine leere Liste bleibt als Eintrag stehen;
`apps/pwa/src/shared/session/token.ts:12-17` — die Präfixliste beim Tokenwechsel
nennt Statusnotiz (`ancientvoid.status-note.*`) und Ausgangskorb
(`av-review-outbox-*`) nicht.

**Änderung:** `writeReviewOutbox(id, [])` löscht den Schlüssel; `setToken` räumt
beim Wechsel zusätzlich Statusnotizen und Ausgangskörbe ab. Entwurf
(`device-store.ts:37-40`) und Statusnotiz (`:61-64`) löschen bei leerem Inhalt
bereits. Nicht geändert: je Sitzung mit Inhalt bleibt je ein Eintrag stehen
(das ist der gewollte Zustand); die werfenden Schreiber bei voller Quota
(`writeDraft` ohne `try/catch` in `draft.ts:117`) sind ein eigener Defekt.

**Test:** neu `apps/pwa/test/features/session/device-store.test.ts` (rot ohne Fix:
`expected [ 'av-review-outbox-s1' ] to deeply equal []`,
`expected [ 'ancientvoid.status-note.s1' ] to deeply equal []`): reines Lesen legt
keinen Schlüssel an, leerer Ausgangskorb löscht, 30 geleerte Sitzungen hinterlassen
nichts, Tokenwechsel räumt Entwurf/Statusnotiz/Ausgangskorb und lässt Geräte-
Einstellungen (`filter`, `controlsHidden`) stehen, dasselbe Token räumt nichts.

**Gates:** `npx vitest run` device-store, session-token, seen, event-filter,
hand-over (5 Dateien, 30 Tests grün); `npm -w @ancientvoid/pwa run build`;
`npm run lint`; `npm run typecheck`; `npm run check:max-lines`; `npm run check:ids`.

**PR:** https://github.com/securesight-ai/AncientVoid/pull/1355
