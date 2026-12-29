# Stand

## Swarm-Leitstand mit Workflow-Besetzung (29.12.2026, sim/P0050, sim/P0051, ADR-0181)

Arbeitsbranch, kein Rollout, nicht hochgeladen. Weiter von Codex übernommen (Arbeitsbaum 7fc24115).
P103 T103.10–15 umgesetzt. Neu: Swarms ohne Koordinator mit Workflow oder Learning-Loop. Harness und
Modell lassen sich je Phase, Skill oder Aufgabe festlegen, Vorrang Aufgabe > Skill > Phase > Workflow.
Skills setzt nur der Mensch. Der Worker bekommt die echte Skill-Kette, ein fehlender Skill stoppt den
Start. Die Sternkarte zeigt Phasen-Bahnen und animiert Zustände (Radar, Lichtlauf, Atmen, Aufleuchten,
Zucken), bei reduzierter Bewegung ruhig. Belegt: swarm.spec.ts 20/20 (desktop, mobile), 93 Unit-Tests,
alle Prüfskripte grün.

Offen: P103 T103.16 (Guide und Skill `architecture-best-practices`, Retro), P111-Infrastrukturbelege
V2/V4/V7/V10, Vergleich T000.62 vor T117.18/.19, Sichtprüfung am Gerät. Danach PR anlegen.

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
