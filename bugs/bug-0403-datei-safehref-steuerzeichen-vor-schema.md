---
id: BUG-0403
slug: datei-safehref-steuerzeichen-vor-schema
status: open
severity: S3
area: pwa
instance: dev
commit: "169b93c57"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1330"
epic: "EPIC-P113"
created: 2026-12-16
reporter: "Repo-Audit EPIC-P113 (Agent)"
---

# BUG-0403 — Datei-Markdown: Steuerzeichen vor `javascript:` umgeht `safeHref`

## Gesehen

In der Dateiansicht wird `[x](\u0001javascript:…)` (ein Steuerzeichen C0 vor dem
Schema, ebenso NUL) zum echten Anker; `a.href` löst der Browser zu
`javascript:…` auf. Der Klick öffnet heute nur deshalb kein Skript, weil der
Link `target="_blank"` mit `noopener` trägt: Es entsteht ein leeres Fenster mit
dem Ursprung des Hubs (localStorage lesbar), das Skript läuft nicht. Ohne
`target` läuft dasselbe Skript in der App-Seite (`window.__xss = 1`,
`localStorage.xss = 1`). Andere Engines als Chromium sind nicht geprüft. Der
Chat ist nicht betroffen: `[x](javascript:…)`, rohes HTML, Autolinks und
Kodierungen wie `&colon;` oder `%3A` werden dort zu Text.

## Erwartet

Ein Link mit Steuerzeichen vor einem Schema ist niemals ein klickbarer Anker
(dieselbe Haltung wie im Chat: Schema → Text).

## Repro

Komponententest der Datei-Markdown-Ausgabe (Vitest, drei Fälle) und Browser
(Playwright gegen einen Wegwerf-Hub). Skript-Rumpf in allen Fällen:
`window.__xss=1`.

Ursprünglicher Lauf: Wegwerf-Spec der Audit-Runde (nicht im Repo) unter
`apps/pwa/test/p113/w1-links.test.tsx`, gestartet mit
`npx vitest run apps/pwa/test/p113/w1-links.test.tsx`.

1. Wegwerf-Komponententest aufsetzen, der die gerenderten Anker einsammelt (`href`-Attribut und über `a.href` aufgelöste Adresse).
2. `[x](\u0001javascript:window.__xss=1)` rendern (C0-Präfix, ohne Schrägstrich).
3. Dasselbe mit Schrägstrich nach dem Schema (C0-Präfix, mit `/`).
4. Dasselbe mit NUL statt C0 vor dem Schema.
5. Browser: Datei-Tab mit einer Markdown-Datei öffnen, die den Link enthält; `a[href]` auslesen und die Mitte des Ankers anklicken.
6. Kontrolle: denselben Anker ohne `target` anklicken.

**Ergebnis nach Schritt 2 bis 4:** je ein echter Anker mit `href`
`javascript:…` — erwartet `[]` (kein Anker).
**Ergebnis nach Schritt 5:** `attr` `\u0001javascript:…`, aufgelöst
`javascript:…`, `rel="noopener noreferrer nofollow"`, `target="_blank"`; es
öffnet sich ein leeres Fenster mit dem Ursprung des Hubs, das Skript läuft nicht.
**Ergebnis nach Schritt 6:** das Dokument der App-Seite wird ersetzt, das Skript
läuft (`window.__xss = 1`, `localStorage.xss = 1`).

**Häufigkeit:** immer (Chromium)

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (Vitest-Komponententest; Playwright gegen Wegwerf-Hub, Wegwerf-Spec) |
| Commit | `169b93c57` |
| Node-Version | 26.13.1 |
| Adapter | — |
| Browser | Chromium 159.0.8154.6 |
| Repro-Weg | PWA (Komponententest und Browser) |

## Logs

Auszug aus dem Repro-Lauf (Testausgabe):

```text
× W1b > C0 control prefix, no slash   ["\u0001javascript:window.__xss=1"]: expected to deeply equal []
W1-DATEI hrefs [{"attr":"\u0001javascript:window.__xss=1;…","resolved":"javascript:window.__xss=1;…","rel":"noopener noreferrer nofollow","target":"_blank"}]
K3 (ohne target): Dokument der App ersetzt → Skript gelaufen
```

**Grenzen:** WebKit (iOS) und Firefox nicht geprüft; ob das Skript dort trotz
`_blank` und `noopener` liefe, ist offen.

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `apps/pwa/test/features/files/render-model.test.ts` | grün; kein Fall „Steuerzeichen vor einem Schema“ |

Ohne Fix rot müsste ein Komponententest neben den Render-Model-Tests
(`apps/pwa/test/features/files/…`) — „C0-Steuerzeichen vor einem Schema ergibt
keinen Anker“; E2E-Ergänzung in `e2e/specs/file-viewers.spec.ts:73` (der
heutige Selektor `a[href^='javascript']` in Zeile 79 trifft den Präfix nicht).

## Eingrenzung

`apps/pwa`, `apps/pwa/src/features/files/domain/render-model.ts:103-106` —
`safeHref` trimmt nur Whitespace, der Schema-Test ist am Stringanfang
verankert; ein führendes C0-Zeichen gilt als „relativer Pfad“. Der Link-Regex
(`:111`, `[^)\s]+`) lässt es zu. Rückfallnetz
`apps/pwa/src/app/link-policy.ts:35` stuft fremde Schemata nur als `neutral`
ein.

Zeilen gelten für den Beobachtungsstand `169b93c57` wie für `main`
(`d92a8f62e`): die genannten Dateien sind dazwischen unverändert.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (URL in `forge:`)
- [ ] `bugfix` oder offen lassen
