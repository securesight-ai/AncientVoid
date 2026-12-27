# ADR-0033 — Modus und Modell einer Session wählen und wechseln

**Status:** akzeptiert · **Betrifft:** EPIC-P15, `@ancientvoid/contracts` (Adapter-Contract,
additiv), SessionManager, Hub `/api/sessions/:id/steer`, Claude-Adapter, PWA

## Kontext

Der Hub kennt kein Modus-Konzept. Bei Claude hängt die Freigabe an der
Adapter-Konfiguration (`permissionPrompts: "hub"` schickt jede Tool-Anfrage aufs
Handy); die Claude-CLI selbst kennt `--permission-mode auto | manual | plan |
acceptEdits | dontAsk | bypassPermissions`. Das Modell ist nur beim Start wählbar
(`HarnessFeatures.modelChoice: "start"`). Gewünscht: Auto Mode als Standard,
Modus und Modell pro Session in der Oberfläche setzen und mitten in der Session
wechseln, für jeden Provider, der das kann.

## Entscheidung

1. **Additiv im Contract.** `HarnessFeatures` bekommt `permissionModes:
   readonly string[]` (leer = der Adapter kennt keinen wählbaren Modus) und
   `modelSwitch: boolean` (Modell auch nach dem Start wechselbar).
   `basicFeatures()` setzt `[]`/`false`; kein bestehender Adapter ändert sein
   Verhalten. Die Modus-Namen sind providereigen und werden nicht vereinheitlicht:
   die Oberfläche zeigt, was der Adapter meldet.
2. **Ein neuer Steer.** `SteerInput` bekommt `{ kind: "configure"; model?: string;
   permissionMode?: string }`. Der Hub lehnt ab, was der Adapter nicht deklariert
   (`refuseSteer`, wie bei `park`). Der Adapter wendet es spätestens beim nächsten
   Zug an; Adapter mit Prozess pro Zug (Claude) merken es sich in ihrem Sitzungsstand.
3. **Start.** `SessionSpec.args.permissionMode` wählt den Modus beim Start
   (freier Adapter-Slot, kein Contract-Bruch). `refuseSpec` prüft ihn gegen
   `permissionModes`.
4. **Default.** Die Hub-Konfiguration `defaultPermissionMode` (Voreinstellung
   `"auto"`) gilt für jede neue Session, deren Adapter diesen Modus deklariert und
   bei der der Start keinen anderen nennt. Adapter ohne diesen Modus bleiben
   unberührt.
5. **Zustand und K7.** Die Session speichert `permissionMode` (neue Spalte
   `sessions.permission_mode`, nullable) und `model`. Jeder Wechsel schreibt ein
   Event `session.configured { model, permissionMode, actor }`; der Zustand ist
   damit aus JSONL + Snapshot wiederherstellbar. Ein beendete Session übergibt
   beides beim Fortsetzen (`continueStopped`) an den Adapter.
6. **Fail loud.** Lehnt der Adapter ab (oder gilt der Wunsch erst nach einem
   Neustart des Providers), antwortet der Steer mit `ok: false` und Grund.
   Es gibt kein stilles Ignorieren.

## Folgen

- Claude: `--permission-mode <modus>` bei **jedem** Spawn (auch `--resume`),
  `--model` ebenfalls, sobald ein Wechsel gesetzt ist. Die Hub-Freigabebrücke
  bleibt für alles, was der Modus selbst noch rückfragt.
- Providerabdeckung steht in `docs/harness-matrix.md`; wo ein Provider Modus oder
  Modell nur beim Start kennt (ACP-Adapter mit langlebigem Prozess), meldet er
  `[]`/`false`, und die Oberfläche blendet den Knopf aus.
- **Sicherheit:** Ein Default `auto` verschiebt die Entscheidung vom Handy in den
  Provider. Der Hub-Gatekeeper (T7.9) bleibt für Anfragen zuständig, die den Hub
  erreichen. Der Default ist konfigurierbar (`defaultPermissionMode: "manual"`).
- Offene Punkte: Moduswechsel für ACP/Codex-App-Server (Protokollaufrufe), Queue
  und Pause-Knopf (EPIC-P15 T15.3).

## Messlatten

K7 (Zustand wiederherstellbar: Event + Spalte), K5 (Event-Payload klein).

## Nachtrag 2026-12-27 — Der Modus der Session gehört in den AdapterContext (BUG-0484)

**Gesehen:** Eine Claude-Session stand auf „Auto“. Nach einem Hub-Neustart startete ihr nächster
Prozess ohne `--permission-mode`; Claude fragte für jeden Shell-Aufruf nach, Oberfläche und
Datenbank zeigten weiter „Auto“. Die Zusage oben („bei **jedem** Spawn“) galt nur bis zum
Neustart: Der Adapter baute seinen Sitzungsstand in `recover()` aus `ctx.model`, `ctx.effort` und
der nativen Session-Id, der Modus fehlte, weil `AdapterContext` ihn nicht anbot — dasselbe
Muster wie BUG-0414 beim Modell (ADR-0061).

**Entscheidung:**

1. **Contract, additiv:** `AdapterContext.permissionMode?: string | null` — der Modus der
   Session, wie der Hub ihn zuletzt aufgezeichnet hat (Getter wie `model` und `effort`;
   `null` = kein Modus gewählt). Quelle ist die vorhandene Spalte
   `sessions.permission_mode`; es entsteht keine neue State-Quelle, der Recovery-Pfad
   (K7) ist der vorhandene.
2. **Hub:** `createDefaultAdapterContext` liefert `permissionMode` aus
   `record.permissionMode`.
3. **Claude-Adapter:** `recover()` übernimmt `ctx.permissionMode ?? cfg.permissionMode` —
   dieselbe Priorität wie beim Start (Session vor Registrierung). `--permission-mode <modus>`
   steht damit auf jedem Spawn, auch dem ersten nach einem Hub-Neustart. Ein übernommener
   laufender Prozess behält seinen Modus; der nächste Neustart trägt ihn wieder.

**Abgegrenzt:** Nur der Claude-Adapter meldet wählbare Modi (`permissionModes`); die übrigen
Adapter melden `[]` und sind nicht betroffen. Der Wechsel im laufenden Prozess
(`set_permission_mode`) ist unverändert.

## Nachtrag 2026-12-27 — „Alles erlauben“ im laufenden Prozess (BUG-0488)

**Gesehen:** Der Wechsel auf `bypassPermissions` scheiterte in jedem laufenden Prozess mit
`bypass_not_launched`. Der Hub meldete 422, die Auswahl bot den Modus weiter an.

**Befund (Claude Code 2.1.353, live):** Claude Code nimmt den Wechsel nur in einem Prozess an,
der mit `--allow-dangerously-skip-permissions` startete. Der Schalter setzt keinen Modus (`init`
meldet den gewählten) und nimmt keine Prüfung aus — ein Werkzeug ohne Freigabe wird weiter nicht
ausgeführt.

**Entscheidung:**

1. Der Adapter startet jeden steuerbaren Claude-Prozess mit diesem Schalter. Das CLI wird am Namen
   seines Programms erkannt (`claude`), wie bei `usesDirectControl`: ein anderes CLI bricht bei
   unbekannten Schaltern ab und startet ohne. Der Einmalzug und die isolierte Zweitmeinung haben
   keinen Steuerkanal und starten ohne.
2. Der Schalter in den `extraArgs` eines Betreibers gilt nicht als Umgehung: `toolGate` und die
   Freigabe-Brücke bleiben, wie sie sind.

**Grenze:** Ein Prozess, den ein älterer Hub ohne den Schalter startete, nimmt den Wechsel nicht an,
bis er neu startet. Die CLI meldet den Grund.
