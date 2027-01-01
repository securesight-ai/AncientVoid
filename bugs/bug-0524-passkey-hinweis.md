---
id: BUG-0524
slug: passkey-hinweis
status: done
severity: S3
area: pwa
instance: live
commit: "7cb68eb55"
forge: "https://github.com/securesight-ai/AncientVoid/issues/2127"
epic: ""
created: 2027-01-01
reporter: "Nutzer"
---

# BUG-0524 — Passkey-Registrierung zeigt Browserfehler ohne Adresse

## Gesehen

Nach einem NotAllowedError erscheint die englische Browsermeldung mit W3C-Link.
Der Hub kennt den Registrierungsstand je Geräteprofil und RP-ID (ADR-0150).

## Erwartet

Das Anlegen lässt sich für den angezeigten Host wiederholen. Die Freigabe bleibt offen.
Der Grund auf dem Gerät ist aus dem Fehler allein nicht ableitbar.

## Repro

In der mobilen passkey.spec.ts die erste Registrierung an Karte und Einstellungen
mit NotAllowedError abbrechen, dann mit virtuellem Authentifikator wiederholen.
