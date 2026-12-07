---
id: BUG-0362
slug: bare-checkout-gilt-als-kein-git
status: done
severity: S2
area: server
instance: dev
commit: ""
forge: "https://github.com/securesight-ai/AncientVoid/issues/858"
epic: EPIC-P38
created: 2026-12-07
reporter: "Nutzer (Handy), Fix durch Agent"
---

# BUG-0362 — Ein als „bare“ markierter Checkout gilt im Hub als „kein Git“: „Eigener Worktree“ ist nicht mehr wählbar

## Gesehen

In „Neue Session“ ist für das eigene Projekt die Karte „Eigener Worktree“
ausgegraut („nicht möglich — kein Git“), und der Arbeitsort springt von selbst auf
„Projekt direkt“. Sessions starten darauf direkt im Haupt-Checkout.

## Erwartet

„Eigener Worktree“ bleibt der Standard für ein Git-Projekt. Ist der Checkout nicht
benutzbar, sagt die Karte die Ursache — sie erklärt ihn nicht still zum
Nicht-Git-Ordner.

## Repro

Voraussetzung: Hub läuft; das Projekt ist ein Git-Checkout, dessen `.git/config`
`core.bare = true` trägt, obwohl er ein Arbeitsbaum ist.

1. `git -C <projekt> rev-parse --show-toplevel` → `fatal: this operation must be run in a work tree`.
2. `GET /api/workspace/preview?project=<projekt>` (Device-Token).
3. PWA „Neue Session“, Adapter „dummy“.

**Ergebnis nach Schritt 2** (07.12.2026, live gesehen):
`{"isGit":false,"worktreePossible":false,"branch":"main","head":"56ead6e2…","dirty":[]}` —
Branch und Kopf werden geliefert, trotzdem heißt es „kein Git“; `dirty` meldet sauber,
obwohl `git status` nicht läuft. Ein verknüpfter Worktree desselben Repos antwortet
`isGit:true, worktreePossible:true`.

**Nach Schritt 3:** Karte „Eigener Worktree“ deaktiviert, „Projekt direkt“ vorbelegt.

**Häufigkeit:** immer, solange das Flag steht.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (`127.0.0.1:7373`) |
| Commit | Hub-Laufzeit `d87cd576`, Checkout `56ead6e2` |
| Node-Version | 22 |
| Adapter | egal (Defekt vor dem Adapter) |
| Repro-Weg | API und PWA |

## Logs

```text
$ git -C <projekt> rev-parse --show-toplevel
fatal: this operation must be run in a work tree

GET /api/workspace/preview?project=<projekt>   → 200
{"isGit":false,"worktreePossible":false,"branch":"main","head":"56ead6e2…","dirty":[]}
```

## Ursache und Fix

**Zustand:** Der Haupt-Checkout des Hubs trug `core.bare = true`, obwohl er ein
Arbeitsbaum ist. Eingrenzbar auf den 04.12. (19:22, letzter Fast-Forward im Checkout)
bis 06.12. (12:22, erster Sichtbefund). Wer oder was das Flag gesetzt hat, ist aus den
vorhandenen Protokollen nicht belegbar. `git init` mit gesetztem `GIT_DIR` — die Ursache
von BUG-0360 — dreht das Flag in git 2.56 nicht (nachgestellt).

**Folge im Code:** `canonicalCheckout()` (`packages/core/src/modules/workspace/checkout.ts`)
schluckt jeden Fehler von `rev-parse --show-toplevel` und antwortet `isGit: false`.
Darüber sagt `workplacePreview()` „kein Git“, die PWA sperrt die Karte, und
`resolveWorkplace()` lässt „Projekt direkt“ und — ohne gewählten Arbeitsort — auch den
Standard still im Haupt-Checkout laufen. `checkoutState()` meldete dazu „sauber“, weil
`git status` fehlschlägt.

**Fix:**

- Am Rechner: `git config core.bare false` im Haupt-Checkout. Danach:
  `worktreePossible: true`, und `dirty` zeigt die tatsächlichen Einträge.
- Im Code: `canonicalCheckout()` erkennt `core.bare=true` außerhalb eines echten
  Bare-Repos und wirft `CheckoutUnusableError` mit dem Hinweis. Vorschau (422), Start in
  beiden Arbeitsorten und der Standard geben den Text weiter; die Automations-Auswertung
  zählt ihn zu den gewissen Startverweigerungen (sonst „unknown“). Ein echtes Bare-Repo
  bleibt Nicht-Git-Ordner wie bisher.

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `packages/core/test/modules/workspace/workplace-mode.test.ts` | neu, rot |
| Route | `apps/hub/test/modules/sessions/workplace.routes.test.ts` | neu, rot (200 statt 422) |
| Route | `apps/hub/test/modules/automations/automations.test.ts` | neu, rot („unknown“) |
| E2E | `e2e/specs/session-workspace-mode.spec.ts` | neu |

## Verifikation

- Unit: `canonicalCheckout` löste vor dem Fix `{isGit:false}` auf. Danach werfen Vorschau
  und Start (worktree, direct, Standard) den Hinweis, kein Adapter wird gestartet, nach
  `core.bare false` meldet die Vorschau `worktreePossible:true`; ein echtes Bare-Repo
  bleibt Nicht-Git-Ordner.
- Route: Vorschau und Start 422 mit Hinweis.
- Automations: die Startverweigerung wird `skipped`, nicht `unknown`.
- E2E (mobile): `data-preview="failed"`, der Hinweis steht in der Karte, „Worktree“ bleibt
  wählbar — 6/6 grün.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt
- [x] `bugfix`
