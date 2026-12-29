---
id: BUG-0513
slug: pwa-ratchet-waechter-laufen-nicht-im-pr
status: fixed
severity: S3
area: ci
instance: dev
commit: ""
forge: "https://github.com/securesight-ai/AncientVoid/issues/1999"
epic: ""
created: 2026-12-29
reporter: "Merge der offenen PRs am 29.12.2026: BUG-0512 kam durch einen PR, dessen verify grün war"
---

# BUG-0513 — Die zwei Ratchet-Wächter der PWA laufen im PR nicht

## Gesehen

`apps/pwa/test/css-tokens.test.ts` und `apps/pwa/test/ui-primitives.test.ts` laufen im `verify`
eines normalen PRs nach main nicht, auch wenn er `apps/pwa/src/**` ändert. Verstöße gegen beide
Ratchets kommen dadurch bis main.

## Erwartet

Ändert ein PR Quelltext oder Stile der PWA, laufen beide Wächter im PR — der Skill `gates` führt
sie als „PWA-Oberflächenwächter“, die bei UI-PRs regelmäßig zuschlagen.

## Repro

Je PR den Log des `verify`-Jobs lesen: `gh run view --job <Id> --log | grep -c "ui-primitives.test"`

1. #1978 (Lauf 52392320074, ändert `QuotaMeter.tsx`)
2. #1982 (Lauf 52405505767, Chat-Fenster)
3. #1988 (Lauf 52411346359, Status-Karten)

**Ergebnis:** 203, 11 und 630 Testdateien grün — in keinem der drei Läufe kommt einer der beiden
Wächter vor.

**Häufigkeit:** immer, seit dem 21.12.2026.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | GitHub Actions, Job `verify` |
| Commit | `c016fcb2d` |
| Repro-Weg | `gh run view --job … --log` |

## Folge

- BUG-0512 (25. Inline-Style) kam mit #1978 auf main. Aufgefallen ist es erst an den
  Dependabot-PRs #1984 und #1985: Ihre Lockfile-Änderung löst die ganze schnelle Suite aus.
- In #1981 stehen zwei weitere Verstöße (z-index außerhalb der Leiter, TSX-Klasse ohne Regel),
  die sein `verify` nicht sieht.

## Eingrenzung

`.github/workflows/ci.yml:103-110`: Seit dem 21.12.2026 fährt `verify` bei PRs nach main ohne Label
`ci-voll` nur `vitest --changed origin/main`. Die Auswahl folgt dem Import-Graphen. Beide Wächter
lesen Quelltext per Dateisystem (`readFileSync`, `readdirSync`) und importieren nichts aus
`apps/pwa/src` — für keine Änderung sind sie „erreichbar“, außer sie selbst, `package.json`, das
Lockfile oder die Vitest-Konfiguration ändern sich. Der Kommentar in `ci.yml` zählt sie zu den
Guards, die weiter laufen; im Gate-Kranz (`for gate in check:…`) stehen sie nicht.

## Tests (Lücke, kein Patch in dieser Akte)

Vorschlag: beide Dateien immer fahren, wenn `apps/pwa/src/**` oder
`apps/pwa/test/css-ratchet.json` geändert sind — als eigener Schritt im Gate-Kranz von `ci.yml`
(wie `check:media`) oder als `check:*`-Skript. Bis dahin: bei Änderungen an der PWA die beiden
Dateien vor dem PR lokal fahren oder das Label `ci-voll` setzen. `docs/ci-runbook.md` § „Abgespeckte
PR-CI“ nennt die Grenze nicht.

Ohne Korrektur fängt es nur der Nightly (04:37 und 16:37 UTC), mindestens zwölf Stunden später.
`.github/**` braucht die Kreuzfreigabe der anderen Seite; in diesem Lauf nichts geändert.

## Behoben (29.12.2026)

Ohne Änderung an `.github/**`: Beide Wächter rufen am Kopf
`import.meta.glob(["../src/**/*.{css,ts,tsx}", "./css-ratchet.json"], { query: "?raw" })` auf, nicht eager.
Damit hängen alle PWA-Quellen im Abhängigkeitsgraphen der Wächter, und `vitest --changed` wählt sie aus.

Beleg: Gegen einen Commit, der den Glob schon enthält, wählt `vitest list --changed HEAD` nach
einer reinen Änderung an `40-turns.css` genau `css-tokens.test.ts` und `ui-primitives.test.ts` aus. Bei einer
Änderung an `ChatHistoryRail.tsx` sind beide ebenfalls dabei. Vorher, mit CSS- und TSX-Änderungen
gegen `origin/main`, war es keiner von beiden. Beide Tests sind grün (21/21, unter 1 s).
