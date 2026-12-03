# Repo-Audit 2026-12-06 — Toter Code, Dateiaufräumen, Status-Pflege

**Art:** erklaerung

Punktstand des Repo-Aufräum-Audits (Auftrag: toter Code/tote Dateien, veraltete
Markdown, Status-Pflege `epics/`/`bugs/`/`PROGRESS.md`, echte Defekte). Stand:
main `98d307e4`. Die repo-eigenen Gates liefern das Inventar; dieser Bericht hält
fest, was sie grün melden, was sie **nicht** sehen, und was der Auditlauf geändert hat.

## 1. Grün berichtet (Messlatten, die funktionieren)

Alle zwölf `check:*` aus dem Gate waren vor den Änderungen grün: `knip` (nur ein
Konfig-Hint, siehe F1), `arch` (0 Verletzungen, 1329 Module), `names`, `context`,
`ids` (345 Bugs, 104 Epics, keine Doppel-/Verwaist-IDs), `skills` (21, Ratchet ≤ 5044),
`i18n`, `media`, `commits`, `workspace-links`, `adapter-matrix` (13 README-Einträge =
21 Adapter-Konfigurationen). `issue-audit.mjs --dry-run`: **0 Funde** über alle Klassen
a–g bei 7 dokumentierten Ausnahmen. Bug-Statusverteilung: 347 Dateien = 345 Akten
(337 `done`, 6 `open`, 2 `in-progress`, 1 `wont-fix`) + README + Vorlage; die sieben
offenen/laufenden Akten haben jeweils ein offenes GitHub-Issue, beide Richtungen
konsistent. `done`-Akten ab dem Stichtag 16.11.2026 haben alle Commit- oder
Issue-Beleg. Die Audit-Skript-Selbsttests (issue-audit, epic-status, check-ids,
check-context) laufen gezielt: 101/101 grün.

## 2. Funde (im Auditlauf behoben)

- **F1 — toter Konfig-Ballast:** `knip.json` → `ignoreBinaries` enthielt `mkfifo`,
  obwohl knip den `spawn("mkfifo", …)`-Aufruf in `packages/workers/src/tmux.ts` nie
  als Binär-Abhängigkeit erkennt; der Eintrag war wirkungslos und erzeugte bei jedem
  `check:knip`-Lauf einen Konfig-Hint. Test ohne Eintrag: knip bleibt komplett still.
  Entfernt (Commit `72a5bc70`). Der eigentliche `mkfifo`-Aufruf ist unverändert in Betrieb.
- **F2 — Doku hinter dem Code:** `docs/issues.md` (Tracker-Audit) beschrieb Klasse a
  noch als „meldet nur … bis zum Umschalten", obwohl `SCHATTENBETRIEB` am 02.12.2026
  auf `false` geschaltet wurde (EPIC-P94 T94.5, `172725bf`). Auf Ist-Zustand gezogen
  (Commit `8068eee1`).
- **F3 — README-Schaufenster:** Der README-Kopf behauptete „The UI is German today; an
  English UI is in progress". EPIC-P61 ist abgeschlossen, `de`/`en` sind `complete`,
  der Sprachumschalter (Gerät-Einstellung, Systemfollow) existiert in den Settings.
  Zeile auf den Ist-Zustand gezogen (Commit `8068eee1`).
- **F4 — Doku-Zahl:** `docs/check-context.md` sagte „aktuell 13 lebende Dokumente",
  die Frischhalte-Map hat 14 Einträge. Auf 14 gezogen (Commit `8068eee1`).

Nach den Änderungen: `check:knip` ohne Hint grün, `check:context` grün,
`check-context.test.mjs` 13/13, `eslint` grün, `typecheck` grün.

## 3. Beobachtet, nicht geändert

- **CLAUDE.md** enthält nur den Entire-Verweisblock, nicht den AGENTS.md-Inhalt.
  Für Claude Code (liest AGENTS.md nativ) ist das harmlos; ein Werkzeug, das nur
  CLAUDE.md liest, sähe die Repo-Regeln nicht. Bei nächster Gelegenheit bewusst
  entscheiden (Zeiger `@AGENTS.md` ergänzen oder lassen).
- **issue-audit Dry-run-Meldung** druckt „Schattenbetrieb (Klasse a wird nur
  gemeldet)", obwohl scharf geschaltet ist — der Dry-run erzwingt `autoClose=false`
  und die Meldung zieht nach. Verhalten korrekt, Text irreführend; F2-Doku jetzt
  eindeutig, Code kann beim nächsten Zugriff mitpassieren.
- **Umgebung, kein Befund:** Im Session-Worktree zeigten `check:workspace-links` und
  Vitest auf fremde Checkouts — dokumentiertes Verhalten (BUG-0069/BUG-0125), mit
  `node scripts/check-workspace-links.mjs --fix` behoben.
- **pwa-dev** im Skills-README ist ein Agent unter `.claude/agents/` — kein toter
  Skill-Link. Alle package.json-Skripte ohne `npm run`-Referenz sind legitim
  (pretest-Hook, DX-Komfort, in Doku/AGENTS referenziert). Keine TODO/FIXME-Schulden
  in `apps/`/`packages/`-Quellcode, keine leeren Dateien, keine toplevel
  `*-STATUS.md`/`*-SUMMARY.md`.

## 4. Verbesserungsvorschläge

1. **README in die Frischhalte-Map** (z. B. Bereich `apps/pwa/src/shared/i18n/`,
   maxDrift wie `docs/configuration.md`): F3 war genau die Klasse „Schaufenster-
   aussage altert ungesehen" — das einzige Schaufenster des Repos liegt außerhalb
   der Map.
2. **Zahlen in Doku generieren statt zählen lassen** (F4-Klasse): Die „13/14"-Zahl
   konnte stilldriften, weil `check:context` seine eigene Mapzahl nicht gegenliest.
   Der `gen-reference`-Mechanismus (Referenz-Dokus gegen generierten Stand) wäre das
   Vorbild; sonst die Zahl aus dem Text streichen.
3. **issue-audit-Meldungsgestalt** (F3 zu §3): im Dry-run bei `SCHATTENBETRIEB=false`
   „Auto-Close würde laufen (dry-run)" melden statt „Schattenbetrieb" — die Klasse-g-
   und Ausnahmeauswertung ist sonst korrekt, nur die Kopfzeile erzählt eine frühere Zeit.
4. **Nichts zu löschen gefunden:** Bei totem Code melden die Gates (knip/dep-cruise)
   bereits vollständig; die `examples/`-, `fixtures/`- und `public/`-Ordner sind
   bewusst knip-ignoriert und alle nachweislich referenziert oder Werkzeugmaterial.
   Bestand ist sauber — größerer Löschbedarf besteht nicht.
5. **README-Medien demnächst erneuern** (Nutzerauftrag 03.12.2026, bewusst noch
   nicht getan): Demo- und Architektur-WebP (`apps/site/assets/demo-*`,
   `architecture-*`, erzeugbar via `scripts/readme-demo.mjs`) zeigen ältere
   Oberfläche und sollten nach der nächsten UI-Stabilisierung neu aufgenommen
   werden; die `docs/videos/`-Skripte analog.
6. **`good first issue` ist leer:** Das Label existiert auf GitHub, hat aber null
   offene Issues — der Contributing-Link läuft ins Leere. Beim nächsten Triage-Durch-
   lauf ein paar gute Einstiege ( gern Adapter- oder Doku-Themen) labeln.
