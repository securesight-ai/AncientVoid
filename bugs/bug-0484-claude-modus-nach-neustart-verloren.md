---
id: BUG-0484
slug: claude-modus-nach-neustart-verloren
status: done
severity: S2
area: adapters
instance: dev
commit: "c7da8e8af"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1831"
epic: "EPIC-P7"
created: 2026-12-27
reporter: "Nutzerrückmeldung vom 27.12.2026; Startskripte der Worker und Messung am Claude-Adapter"
---

# BUG-0484 — Claude-Session verliert nach Hub-Neustart ihren Modus; die Oberfläche zeigt weiter „Auto“

## Gesehen

Eine Claude-Session steht auf „Auto“. Nach einem Neustart des Hubs startet ihr nächster Prozess ohne
`--permission-mode`. Claude fragt danach im Standardmodus für jeden Shell-Aufruf nach, während
Oberfläche und Datenbank weiter „Auto“ zeigen.

## Erwartet

Der gespeicherte Modus gilt bei jedem Start, auch nach einem Hub-Neustart (ADR-0033:
„`--permission-mode <modus>` bei **jedem** Spawn (auch `--resume`)“). Anzeige und Prozess stimmen
überein.

## Repro

Voraussetzung: Hub läuft, Claude-Session im Modus „Auto“, kein laufender Claude-Prozess, den der neue
Hub übernehmen konnte.

1. Den Hub neu starten (`systemctl --user restart …`).
2. Der Session eine Nachricht schicken, die einen Shell-Aufruf auslöst.
3. Das neueste Startskript der Session unter `data/workers/*.log.sh` ansehen.

**Ergebnis nach Schritt 2:** Freigabekarte für jeden Shell-Aufruf, Modus-Auswahl zeigt „Auto“.
**Ergebnis nach Schritt 3:** `--model` und `--effort` sind da, `--permission-mode` fehlt.

**Häufigkeit:** immer.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (`127.0.0.1:7373`), Bedienung über Tailscale |
| Commit | `4aa3f81d7` (laufender Hub); `packages/adapters/claude/src/index.ts` auf main `c7da8e8af` ist identisch |
| Node-Version | 26.13.1 |
| Adapter | claude (Claude Code 2.1.330) |
| Repro-Weg | PWA; dazu der Adapter direkt aufgerufen |

## Logs

Startskripte derselben Session, in der Datenbank durchgehend `permission_mode = auto`:

```text
12-23 17:11  --resume … --model opus --permission-mode auto
12-23 17:39  --resume … --model opus --permission-mode auto
12-27 10:01  --effort xhigh --resume … --model claude-opus-5-6        ← Modus fehlt
12-27 13:19  --effort xhigh --resume … --model claude-opus-5-6        ← Modus fehlt
```

Adapter mit Attrappen-Kontext (`permissionMode: "auto"`, `model: "m1"`, `effort: "high"`), jeweils
`recover()` und danach ein Prompt, vor dem Fix:

```text
recover                    --permission-mode: FEHLT | --model: m1 | --effort: high
recover + configure auto   --permission-mode: auto  | --model: m1 | --effort: high
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `packages/adapters/claude/test/adapter-lifecycle.test.ts`, Block „BUG-0414: recover() und das Modell der Session“ | grün, prüft nur das Modell |
| E2E | `e2e/specs/modus-modell.spec.ts` | Modus und Modell beim Wechsel; kein Fall mit Hub-Neustart |

## Eingrenzung

- `packages/adapters/claude/src/index.ts`, `recover()`: baut `SessionMeta` aus `ctx.model`,
  `ctx.effort` und `nativeSessionId`. `permissionMode` fehlt — dasselbe Muster wie BUG-0414 (Modell).
- `AdapterContext` (`packages/contracts/src/harness/adapter.ts`) bietet `model` und `effort` an, aber
  keinen Modus.
- Betroffen ist jeder Modus. Auch „Plan“ geht verloren, die Session ist dann nicht mehr auf Planen
  beschränkt.

## Behebung

- Contract, additiv (ADR-0033 Nachtrag): `AdapterContext.permissionMode?: string | null` — der Modus
  der Session, wie der Hub ihn zuletzt aufgezeichnet hat; Quelle ist die vorhandene Spalte
  `sessions.permission_mode`.
- Hub: `createDefaultAdapterContext` liefert `permissionMode` aus `record.permissionMode`.
- Claude-Adapter: `recover()` übernimmt `ctx.permissionMode ?? cfg.permissionMode`, dieselbe
  Priorität wie beim Start (Session vor Registrierung). Auch ein übernommener Prozess, der später
  endet, startet mit dem Modus neu.
- Geprüft und nicht betroffen: Nur der Claude-Adapter meldet wählbare Modi (`permissionModes`); die
  übrigen Adapter melden `[]`.
- Tests: `packages/adapters/claude/test/adapter-recover.test.ts`,
  `apps/hub/test/features/sessions/adapter-context-modus.test.ts` und
  `e2e/specs/modus-modell.spec.ts` („der Modus der Session gilt auch für den ersten Zug nach einem
  Hub-Neustart“) — alle drei ohne Fix rot.

## Nebenbefund (nicht Teil der Behebung)

„Alles erlauben“ (`bypassPermissions`) lehnt Claude im laufenden Prozess immer ab
(`bypass_not_launched`), solange er nicht mit `--allow-dangerously-skip-permissions` gestartet wurde.
Der Hub meldet das als 422, die Auswahl bietet den Modus trotzdem an.
