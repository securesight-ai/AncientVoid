---
name: bug-report
description: >-
  Legt einen beobachteten Defekt als bugs/bug-NNNN-slug.md an — mit Repro
  (PWA oder hubctl), Logs und Testluecke. Aktiv bei „Bug anlegen", „Fehler
  dokumentieren", „Issue erstellen", Dev-Funden ohne Fix, oder wenn bugfix
  keine Datei in bugs/ vorfindet. Nicht zum Patchen (das ist bugfix).
---

# Skill: bug-report

Querschnitts-Regeln: [`AGENTS.md`](../../../AGENTS.md). Beheben:
[`bugfix`](../bugfix/SKILL.md). Gates: [`gates`](../gates/SKILL.md).

## Zweck

Ein Symptom wird **gesehen**, eingegrenzt und als Datei unter `bugs/`
festgehalten. Das GitHub-Issue ist der Tracker, die Markdown-Datei die SSOT.
Ohne Repro keine Datei — dann die versuchten Schritte dokumentieren und
`status: open` mit Häufigkeit „einmalig / nicht reproduziert".

## Wann benutzen (Trigger)

- „Bug anlegen", „Fehler dokumentieren", „Issue erstellen", Dev-/Test-Fund.
- `bugfix` ohne bestehende `bugs/bug-NNNN-*.md`.

**Nicht benutzen, wenn:** der Patch schon klar ist und eine Datei existiert
(`bugfix`); neues Feature (`epic-creation` / `concept-phase`); reines Review
(`pr-review`).

## Hard Rules

- ✅ Reproduce **vor** dem Schreiben von „gesehen". Über PWA (Browser) oder
  `hubctl` (CLI) — nicht aus dem Code erraten.
- ✅ Ein Bug = ein Verhalten. Zwei Symptome → zwei Dateien.
- ✅ Logs mit Zeitstempel zur Aktion; keine Secrets, keine Tokens.
- ✅ Nächste Nummer aus den Dateien, nicht raten.
- ❌ Kein Fix in diesem Skill. Kein Symptom-Patch. Keine Screenshots committen.
- ❌ Kein Self-Merge, kein Force-Push, kein `--no-verify`.

## Phasen

### 1. Nummer und Titel

```bash
ls bugs/bug-*.md
```

Nächste ID = max(`NNNN`) + 1, sonst `0001`. Slug ASCII-kebab, ≤ 40 Zeichen.
Datei: `bugs/bug-NNNN-slug.md` aus [`bugs/template.md`](../../../bugs/template.md).

### 2. Repro

Zwei mögliche Wege, je nachdem wo das Symptom sitzt:

- **PWA (Browser):** Hub lokal starten (`node apps/hub/src/main.ts`),
  PWA bauen/öffnen, den Weg klicken. Nach dem Fehlverhalten: Konsole,
  Netzwerk-Tab, Screenshot nur bei Layout-Bugs (nicht committen).
- **`hubctl` (CLI):** `ANCIENTVOID_TOKEN=<token> node apps/hubctl/src/cli.ts
  sessions` / `tail <sessionId> -f` — Repro über Kommandozeile, Output
  zitieren.

Geht keiner der beiden Wege: das **sagen**, Logs trotzdem lesen, `repro` als
„nicht bestätigt" markieren.

### 3. Logs

`data/` ist gitignored — Auszug aus Hub-Log bzw. `journalctl`/Terminal-Output
in die Datei, Zeitstempel zur Aktion zuordnen. Ausnahme-Stack auf `file:line`
einkürzen.

### 4. Tests (Lücke, kein Patch)

Welcher bestehende Test in `packages/*/test/*.test.ts` hätte das fangen
müssen? Wenn keiner: Datei vorschlagen. Den roten Test schreibt `bugfix`.

### 5. Datei und Index

Frontmatter vollständig — die **elf** Felder aus
[`bugs/template.md`](../../../bugs/template.md): `id`, `slug`, `status`, `severity`,
`area`, `instance`, `commit`, `forge`, `epic`, `created`, `reporter`. `slug` ist der
Dateiname ohne `bug-NNNN-`. Schwere wie das Produkt: `S1` Ausfall · `S2` Kernfunktion ·
`S3` Workaround · `S4` kosmetisch.

Die **Indexzeile** in [`bugs/README.md`](../../../bugs/README.md) ist Teil der Akte, nicht
Deko: ein Tabellenrow, erste Spalte Link `BUG-NNNN` auf die Akte, zweite Spalte ein
Satz. Gleichzeitig den Satz „Die nächste freie Nummer ist **NNNN+1**" weiterschreiben. Beides zusammen prüft
`npm run check:ids`; ohne Indexzeile ist die Akte unvollständig (so passiert bei
BUG-0370, bemerkt erst in einer späteren Runde).

Nachweis in diesem Lauf:

```bash
npm run check:ids     # keine doppelten oder verwaisten IDs
grep -n "BUG-NNNN" bugs/README.md
```

**Sync-Marker (EPIC-P73):** Stammt der Defekt aus einer Issue-Session (Bridge,
ADR-0094), trägt das Frontmatter zusätzlich `labels:` mit dem Trigger-Label
(Standard `session`) neben `forge:` — dieselbe Zeile führt die Indexzeile. So
hält der SSOT fest, welcher Tag die Session ausgelöst hat (`docs/issues.md` §
Issue-Session-Bridge).

### 6. GitHub Issues (Tracker, nicht SSOT)

```bash
gh issue create --title "BUG-NNNN: <Kurztitel>" --body-file bugs/bug-NNNN-slug.md --label bug
```

Die Issue-URL (`https://github.com/securesight-ai/AncientVoid/issues/<nr>`) nach
`forge:` ins Frontmatter und in die Indexzeile. Öffentliches Repo: vor dem
Anlegen prüfen, dass der Body keine Secrets, Hostnamen oder Home-Pfade enthält. Schlägt das fehl: Datei bleibt gültig.

### 7. Handoff

Fix jetzt gewünscht → Skill [`bugfix`](../bugfix/SKILL.md) mit der Datei.
Sonst Output unten, Branch unverändert.

## Output-Format

```text
Bug: BUG-NNNN — <titel>
Datei: bugs/bug-NNNN-slug.md
Repro: gesehen (PWA|hubctl) | nicht bestätigt
Issue: <url oder „keine">
Handoff: bugfix | offen
```

## Determinismus-Checkliste

- [ ] Repro über PWA oder `hubctl`, oder ausdrücklich „nicht bestätigt".
- [ ] Log-Auszug ohne Secrets.
- [ ] Indexzeile und nächste Nummer stimmen — `npm run check:ids` grün.
- [ ] Kein Produktionspatch in diesem Lauf.
