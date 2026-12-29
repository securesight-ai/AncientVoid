# Stand

## Swarm-Leitstand (29.12.2026, sim/P0043)

Arbeitsbranch, kein Rollout. P103 T103.10–15 umgesetzt. Der Leitstand zeigt Plan,
Aufgaben, Zustände, Abhängigkeiten und Lieferungen. Die Partnerkarte unter Einstellungen
zeigt P83-Kopplungen. P117 T117.22 in zwölf Browserfällen belegt.

Offen bleiben P103 T103.16, die Infrastrukturbelege V2/V4/V7/V10 für P111 und
der Vergleich T000.62 vor T117.18/.19. Kein automatischer Anbieterwechsel.
Belege und Versuche stehen in sim/P0043 und den drei Epics.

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
