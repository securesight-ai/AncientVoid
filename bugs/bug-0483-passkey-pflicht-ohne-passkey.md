---
id: BUG-0483
slug: passkey-pflicht-ohne-passkey
status: done
severity: S2
area: pwa
instance: dev
commit: "c7da8e8af"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1830"
epic: "EPIC-P2"
created: 2026-12-27
reporter: "Nutzerrückmeldung vom 27.12.2026 („Session abgeschmiert“); Request-Log und Ereignisjournal des laufenden Hubs"
---

# BUG-0483 — Freigabe mit Passkey-Pflicht ist ohne registrierten Passkey eine Sackgasse: weder freigeben noch ablehnen, die Session steht 10 Minuten

## Gesehen

Eine Freigabe der Klasse `destructive` erscheint auf einem Gerät ohne Passkey. „Mit Passkey
freigeben“ und „Ablehnen“ enden beide mit `no passkey registered for this device`. Die Karte sagt
nicht, wo man einen Passkey registriert. Die Session wartet, bis die Frist von 10 Minuten abläuft.
Braucht der nächste Aufruf wieder einen Passkey, folgen die nächsten 10 Minuten. Für den Nutzer sieht
das aus wie eine abgestürzte Session.

## Erwartet

- Die Karte erkennt vor dem Klick, dass für dieses Gerät und diese Adresse kein Passkey vorliegt, und
  bietet die Registrierung direkt an.
- Die Meldung ist übersetzt und nennt den nächsten Schritt.
- Die Session hängt nie: Ablehnen geht ohne Passkey. Es führt nichts aus und ist dasselbe Ergebnis
  wie der Fristablauf.
- Freigeben ohne Passkey: Nutzerentscheid vom 27.12.2026 — nur ausdrücklich (Nachfrage mit
  Bestätigung) und nur, solange für dieses Gerät und diese Adresse kein Passkey registriert ist.

## Repro

Voraussetzung: Hub läuft, das Gerät hat ein gültiges Token, aber keinen Passkey
(`webauthn_credentials` ist leer).

1. Einen Aufruf auslösen, den die Regeln als `CRITICAL_BLOCK` einstufen (zum Beispiel BUG-0482).
2. Auf der Karte eine Begründung eintragen und „Mit Passkey freigeben“ antippen.
3. „Ablehnen“ antippen.

**Ergebnis nach Schritt 2 und 3 vor dem Fix:** `no passkey registered for this device`; die Freigabe
bleibt `pending`, bis sie nach 10 Minuten auf `timed_out` geht.

**Ergebnis nach dem Fix:** Die Karte sagt vor dem Klick, dass kein Passkey da ist, und bietet
„Passkey registrieren“ an. „Ablehnen“ beendet das Warten sofort. „Freigeben“ fragt ausdrücklich nach
und gibt erst nach der Bestätigung frei.

**Häufigkeit:** immer, auf jedem Gerät ohne Passkey.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | Tailscale (HTTPS), Browser unter Windows |
| Commit | `4aa3f81d7` (laufender Hub); die beteiligten Dateien sind auf main `c7da8e8af` identisch |
| Node-Version | 26.13.1 |
| Adapter | claude |
| Repro-Weg | PWA |

## Logs

Request-Log und Ereignisjournal, 2026-12-27, Ortszeit (UTC+1):

```text
13:34:45  Freigabe A angelegt (destructive, CRITICAL_BLOCK), Frist 13:44:45
13:36:37–13:40:27  28-mal POST …/approvals/A/webauthn/assert-options  → 422
13:37:54, 13:39:41, 13:40:29  drei Chat-Nachrichten angenommen (200), ohne Antwort
13:44:46  A: Zeit abgelaufen, abgelehnt
13:44:46  Freigabe B angelegt (destructive, CRITICAL_BLOCK), Frist 13:54:46
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Integration | `apps/hub/test/features/identity/webauthn-routes.integration.test.ts` | grün; schreibt die Meldung fest, prüft keinen Ausweg |
| E2E | `e2e/specs/harness.spec.ts`, Fall „T7.9: ein Schlüssel ins Netz ist kritisch“ | vorhanden; prüft, dass die Karte den Passkey verlangt, nicht den Ausweg ohne Passkey |

## Eingrenzung

- `apps/pwa/src/features/approvals/application/use-approval-decision.ts`: `decideBiometric` holte
  für `approve` und `reject` zuerst `assert-options` und zeigte den Fehlertext des Hubs unverändert.
- `apps/hub/src/features/identity/presentation/webauthn.ts`: `assertOptions` antwortete ohne Eintrag
  mit dem festen englischen Text, ohne maschinenlesbaren Grund.
- `apps/hub/src/features/approvals/application/approval-service.ts`: `decide()` lehnte `destructive`
  auch für `reject` ab. Der Text „not yet wired“ war veraltet.
- Der Status war schon abfragbar: Die Einstellungen („Sicherheit & Verbindung“) nutzen
  `webauthnStatus()`. Die Freigabekarte fragte ihn nicht ab.

## Behebung

- Vertrag (ADR-0007 Nachtrag): Ablehnen einer destruktiven Freigabe geht immer mit dem Geräte-Token.
  Freigeben ohne Passkey trägt die Markierung `withoutPasskey: true`; der Hub nimmt sie nur an, wenn
  für Gerät und Adresse kein Passkey registriert ist — sonst `422` mit `code: "passkey_registered"`.
  Das Ereignisjournal vermerkt `withoutPasskey: true`. Displays entscheiden destruktive Freigaben
  weiterhin gar nicht.
- Hub: `assert-options` nennt den Grund maschinenlesbar (`code: "passkey_missing"`); der veraltete
  Text „not yet wired“ ist weg.
- PWA: Die Karte fragt den Passkey-Stand ab, sagt es vor dem Klick und bietet „Passkey registrieren“
  direkt an. „Ablehnen“ geht über den Geräte-Token. „Freigeben“ ohne Passkey öffnet die ausdrückliche
  Nachfrage „Ohne Passkey freigeben?“ mit dem Befehl; erst „Trotzdem freigeben“ gibt frei. Die Texte
  sind übersetzt (`error.passkey_missing`, `error.passkey_registered`).
- Befund am Rande, nicht geändert: Die Passkey-Registrierung verlangt nur das Geräte-Token, ein
  anderes Authentifikator ersetzt den vorhandenen Nachweis. Der Passkey ist damit keine Grenze gegen
  den Inhaber des Geräte-Tokens.
- Tests: `apps/hub/test/features/approvals/approvals-ohne-passkey.integration.test.ts` (6 Fälle über
  HTTP: Status und Grund, Ablehnen, ausdrückliches Freigeben, Passkey vorhanden, Display, Hub ohne
  WebAuthn), `approvals.test.ts`, `apps/pwa/test/features/approvals/ohne-passkey.test.ts` und
  `e2e/specs/harness.spec.ts` („Freigabe ohne Passkey“) — vor dem Fix rot.
