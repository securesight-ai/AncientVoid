# Stand

## Swarm-Leitstand mit Workflow-Besetzung (29.12.2026, sim/P0052, sim/P0053, ADR-0182)

PR #2007 (Entwurf, Branch `feat/swarm-workflow-besetzung`), nicht live. P103 ist abgeschlossen
(Retro in `epics/done/EPIC-P103-rahmen-a-leitstand.md`, Geräteabnahme T000.55). Swarms laufen ohne
Koordinator aus einem Workflow oder der Learning-Loop. Harness und Modell gelten je Phase, Skill oder
Aufgabe, Vorrang Aufgabe > Skill > Phase > Workflow. Skills setzt nur der Mensch, ein fehlender Skill
stoppt den Worker-Start. Die Sternkarte zeigt Phasen-Bahnen mit Zustandsanimationen.
Belegt: swarm.spec.ts 20/20 (desktop, mobile), 93 Unit-Tests, Prüfskripte grün.

Offen: `funktionsinventar.spec.ts` ist auf main rot (S01, Folge von ADR-0180), Fix in #2008.
P111 bleibt gesperrt: V2-Negativtest, V4-Restore-Test und V7 brauchen Handgriffe am NetBird-Netz,
V10 einen Dienstnutzer. P117 T117.18/.19 warten auf T000.62 (echte Konten und Budget).
BUG-0515: Akten- und ADR-Nummern kollidieren zwischen parallelen Zweigen.

## Netz: Fehler direkt analysieren (29.12.2026, `sim/P0043`)

Alarme, Host-Meldungen und fehlgeschlagene Dienste sind anklickbar und öffnen „Neue Session“ mit vorbereitetem
Analyse-Auftrag (erst lesen, Ursache belegen, ändern erst nach Freigabe). Plattenwerte gerundet, ungemessene Hosts
grau statt grün. Noch nicht live. Als Nächstes: BUG-0487 (Hub hängt beim Start vor `listening`).

## Live-Stand (29.12.2026, 01:01)

Der Live-Hub läuft auf `e998acfbd` (System-Seite, Terminal-Nachladen, Harness-Versionen, EPIC-P95 mit GLM-Kontingent
und DeepSeek-Guthaben). evox2 und silenttz-server laufen auf `61f03c68f`. Rollout:
`kiosk-release.EzpXWt/rollout/2026-12-29-kontingent`. Der erste Start hing wieder vor `listening` (BUG-0487, neu
geöffnet); der Notfallpfad brach die laufenden Züge ab, die Sessions setzten fort. Offen: Sichtprüfung am Gerät,
Netz-Daten der Peers in der Oberfläche.

## Weitere Arbeiten

Evo-Werkzeugnamen sind auf dem Pool korrigiert (P0042, BUG-0511).
Die vorherigen Arbeitsstände bleiben im Git-Verlauf und den Problemakten erhalten.
