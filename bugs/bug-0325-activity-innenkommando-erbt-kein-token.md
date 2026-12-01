---
id: BUG-0325
slug: activity-innenkommando-erbt-kein-token
status: in-progress
severity: S3
area: hubctl
instance: dev
commit: "00000000"
forge: "https://github.com/securesight-ai/AncientVoid/issues/637"
epic: EPIC-P93
created: 2026-12-01
reporter: agent
---

# BUG-0325 — das Innenkommando des Activity-Wrappers sieht das Zugang-Token nie

## Gesehen

`hubctl activity <session> <id> run -- <kommando>` entnimmt dem Kind
bewusst `ANCIENTVOID_TOKEN` (`apps/hubctl/src/activity.ts`, durch einen Test
gedeckt). Ein Innenkommando, das selbst Hub-Zugang braucht, kann deshalb nie
antworten:

```text
hubctl activity 2cbf2b1a-… live-test run -- hubctl scan scanme.nmap.org --profile mission
→ 401 (das innenliegende hubctl hat kein Token mehr)
```

Ein `echo` als Innenkommando funktioniert — der Guard selbst ist also gewollt
und geprüft; nur das Rezept aus AGENTS.md („ausgelagerte Jobs über
`hubctl activity … run`") läuft ins Leere, sobald das Kommando den Hub braucht.

## Erwartet

Der Guard bleibt der Default — aber wer seinen Innenkommandos den Zugang
ausdrücklich geben will, tut es mit einem Wort. Still darf das Token nicht
durchgereicht werden, und ohne Ausweg ist das Rezept halbvoll.

## Repro

1. `hubctl activity <session> <id> run -- hubctl <kommando mit hub-zugang>` → 401.
2. Dasselbe mit `run --keep-token -- …` → das Kommando antwortet.

**Häufigkeit:** immer, wenn das Innenkommando Hub-Zugang braucht.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (Hub 7373) |
| Commit | `ec004c9b` (AncientVoid) |
| Node-Version | 22.x |
| Repro-Weg | hubctl gegen den laufenden Hub |

## Logs

```text
2026-12-01 11:33Z hubctl activity … run -- hubctl scan … → 401
2026-12-01 11:34Z hubctl activity … run -- echo halli → halli (Wrapper-Mechanik ok)
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Integration | `apps/hubctl/test/activity.integration.test.ts` (`--keep-token`) | rot (neuer Fall) |
| Integration | ebenda (Default: Kind sieht das Token nicht) | grün, unverändert |

**Live-Re-Verify (ausstehend, nach Deploy):** `hubctl activity … run
--keep-token -- hubctl status` gegen den laufenden Hub.

## Eingrenzung

`apps/hubctl/src/activity.ts`: `--keep-token` vor dem `--` lässt dem Kind das
Token; ohne das Wort bleibt alles beim alten Guard. AGENTS.md (Datadir &
Sicherheit) und `docs/referenz-hubctl.md` nennen das Wort.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [ ] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix` — Fix im zugehörigen PR (Test rot ohne Fix, grün mit Fix)
