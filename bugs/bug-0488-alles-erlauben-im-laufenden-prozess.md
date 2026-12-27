---
id: BUG-0488
slug: alles-erlauben-im-laufenden-prozess
status: done
severity: S3
area: adapters
instance: dev
commit: "80fb163f9"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1848"
epic: "EPIC-P15"
created: 2026-12-27
reporter: "Nebenbefund aus #1831 (BUG-0484); Live-Messlauf an Claude Code 2.1.353 am 27.12.2026"
---

# BUG-0488 — „Alles erlauben“ schlägt im laufenden Prozess fehl: der Hub meldet 422, die Auswahl bietet den Modus trotzdem an

## Gesehen

In einer laufenden Claude-Session wird in der Modus-Auswahl „Alles erlauben“ gewählt. Unter der Auswahl
steht der englische Fehlertext der CLI, die Auswahl springt auf den vorigen Modus zurück. Der Modus gilt erst,
wenn der Prozess neu startet — vorher fragt jedes Werkzeug weiter.

## Erwartet

„Alles erlauben“ gilt sofort im laufenden Prozess: Die Auswahl zeigt den Modus, das Ereignisjournal führt ihn,
und das nächste Werkzeug fragt nicht mehr. Die anderen Modi fragen unverändert.

## Repro

Voraussetzung: Hub mit Claude-Adapter, `permissionPrompts: "hub"`, laufende Session, gültiges Geräte-Token.

1. Eine Claude-Session öffnen, die einen Zug beantwortet hat (der Prozess lebt).
2. In der Modus-Auswahl „Alles erlauben“ wählen.
3. Einen Zug senden, der ein Werkzeug aufruft (`WERKZEUG` an der Attrappe).

**Ergebnis nach Schritt 2 vor dem Fix:** `POST /api/sessions/:id/steer` antwortet 422 mit dem Text der CLI
(`Cannot set permission mode to bypassPermissions because the session was not launched with
--dangerously-skip-permissions`), die Auswahl steht weiter auf dem vorigen Modus. Nach Schritt 3 fragt das
Werkzeug weiter.

**Ergebnis nach dem Fix:** Schritt 2 antwortet 200, die Auswahl zeigt „Alles erlauben“, das Journal führt
`session.configured { permissionMode: "bypassPermissions" }`. Schritt 3: das Werkzeug läuft ohne Freigabe im
selben Prozess. Der Weg zurück auf „Auto“ stellt das Nachfragen wieder her.

**Häufigkeit:** immer.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | Tailscale (Bericht), Kratz-Hub am Loopback (Messlauf) |
| Commit | `80fb163f9` (`main`); die Stellen sind seit `c7da8e8af`, dem Stand des laufenden Hubs, unverändert |
| Node-Version | 26.13.1 |
| Adapter | claude (Claude Code 2.1.353) |
| Repro-Weg | PWA, `e2e/specs/modus-modell.spec.ts` |

## Logs

Live-Messlauf an Claude Code 2.1.353, 27.12.2026, 16:38–16:50 UTC, leerer Ordner, `--no-session-persistence`.
Gelesen wurden `init.permissionMode` (nach dem lokalen `/clear`) und die Antwort des Steuerkanals auf
`set_permission_mode`:

```text
Start                                        init.permissionMode   set_permission_mode
—                                            default                —
--permission-mode auto                       auto                   → bypassPermissions: error bypass_not_launched
--permission-mode auto --allow-dangerously…  auto                   → bypassPermissions: success · → auto: success
--permission-mode bypassPermissions          bypassPermissions      → auto: success · → bypassPermissions: success
--allow-dangerously… allein                  default                → bypassPermissions: success
--dangerously-skip-permissions allein        bypassPermissions      —
unbekannter Schalter                         error: unknown option '…' · Exit 1
```

Drei weitere Läufe mit einem echten Modellzug (Bash `touch <Datei>` im Arbeitsordner, Modus `default`,
ohne Freigabe-Werkzeug):

```text
Start                                 Werkzeug
—                                     permission_denied „needs approval“ · Datei nicht angelegt
--allow-dangerously-skip-permissions  permission_denied „needs approval“ · Datei nicht angelegt
--permission-mode bypassPermissions   ausgeführt · Datei angelegt
```

Die offizielle Doku des CLI nennt dasselbe: „You can't enter `bypassPermissions` from a session you started
without it enabled.“ Für Runs ohne Terminal (`-p`, Agent SDK): „There, `--allow-dangerously-skip-permissions`
makes `bypassPermissions` selectable later.“

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `packages/adapters/claude/test/adapter-bypass.test.ts` | nicht vorhanden |
| Integration | `apps/hub/test/features/sessions/session-configure.test.ts` | grün; nimmt die Bestätigung des Adapters an |
| E2E | `e2e/specs/modus-modell.spec.ts` („… BUG-0488“) | nicht vorhanden; die Attrappe nahm jeden Wechsel an |

## Eingrenzung

- `packages/adapters/claude/src/runtime.ts` (`buildArgs`): Jeder steuerbare Prozess startete nur mit
  `--permission-mode <modus>`. Claude Code nimmt `bypassPermissions` im laufenden Prozess nur an, wenn der
  Prozess mit `--allow-dangerously-skip-permissions` startete.
- `packages/adapters/claude/src/config.ts` (`bypassesPermissions`): Der Schalter galt als Umgebung — falsch,
  wie der Messlauf zeigt. Stand er in den `extraArgs` eines Betreibers, verlor die Session ihre
  Freigabe-Brücke und meldete `toolGate: "bypass"`.

## Behebung

- Steuerbare Prozesse (mit Steuerkanal) starten mit `--allow-dangerously-skip-permissions`, wenn das CLI
  Claude Code ist — erkannt am Namen des Programms wie bei `usesDirectControl`. Ein anderes CLI (maki 0.6.5
  kennt den Schalter nicht) bricht bei unbekannten Schaltern ab und startet ohne. Der Einmalzug und die
  isolierte Zweitmeinung haben keinen Steuerkanal und brauchen ihn nicht.
- Der Schalter setzt keinen Modus und umgeht keine Prüfung (siehe Messlauf): `bypassesPermissions` zählt nur
  noch `--dangerously-skip-permissions` und `--permission-mode bypassPermissions`.
- Die Attrappe `e2e/support/bin/claude` antwortet wie die echte CLI: ohne die Einwilligung beim Start lehnt
  sie den Wechsel ab, im Modus fragt kein Werkzeug mehr.
- Greift nicht für Prozesse, die ein älterer Hub vor dem Rollout startete: Sie nehmen den Wechsel nicht an,
  bis der Prozess neu startet. Die CLI meldet den Grund.
- Tests: `adapter-bypass.test.ts` (fünf Fälle, drei davon ohne Fix rot),
  `adapter.test.ts` (`toolGate` und die Brücke, beide ohne Fix rot),
  `e2e/specs/modus-modell.spec.ts` (ohne Fix rot: Auswahl bleibt auf „Auto“).

## Live-Beleg nach dem Fix

Kratz-Hub aus dem Fix-Stand (Loopback, eigene Daten, echter Claude-Adapter mit Freigabe-Brücke), 27.12.2026,
Claude Code 2.1.353, zwei echte Modellzüge:

```text
17:01:47Z  Session im Modus „Nachfragen“ gestartet. Prozess:
           claude -p --input-format stream-json … --permission-prompt-tool mcp__ancientvoid__permission
           --include-partial-messages --permission-mode manual --allow-dangerously-skip-permissions
17:01:50Z  Freigabe (write, „Bash: touch …/ANERKANNT-1“) wartet am Hub — die Brücke wurde gefragt
17:01:50Z  ablehnen → 200; ANERKANNT-1 nicht angelegt
17:01:52Z  configure bypassPermissions → 200 {"ok":true}, 30 ms (Steuerkanal desselben Prozesses)
17:01:52Z  zweiter Prompt → 200, 13 ms; keine zweite Anfrage an der Brücke
17:01:57Z  ANERKANNT-2 angelegt — das Werkzeug lief ohne Freigabe, im selben Prozess
```
