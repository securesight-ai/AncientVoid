# P129 – Schritte auf dem Hub-Rechner und am Handy

Stand 28.12.2026. Die Tests liefen im Arbeitsbaum von P129. Die neuen Schutzmechanismen
werden erst mit der aktualisierten App, der Brücke und dem Pool wirksam.

## 1. Bereits jetzt mit den lokalen Modellen arbeiten

Auf dem Hub-Rechner als normaler Benutzer ausführen. Für Pi und OpenCode ist keine
weitere Installation nötig. Die folgenden Abfragen ändern keine Modelle.

```bash
av-zugang check evo
av-zugang check evo-securesight
systemctl --user is-active ancientvoid-evo
av-zugang ssh evo 'systemctl --user show ancientvoid-models -p ActiveState -p NRestarts'
pi --list-models | grep av-evo
opencode models | grep av-evo
```

Beide SSH-Prüfungen sollen OK melden, beide Dienste aktiv sein. Die Kataloge enthalten
Gemma, Muse, Qwen4, Inkling, NemoChonk und Halogen. Die Liste zeigt keine Speicherbelegung.
Bei einem Vermittlerfehler hier aufhören. Der frühere NetBird-Neustart ist aktuell unnötig.

## 2. Benchmarkdaten freigeben

Ein Weg genügt. Am einfachsten im [Ergebnisordner](https://huggingface.co/buckets/harness-hub/harness-leaderboard/tree/results)
die Datei `trials.csv.gz` herunterladen und hier anhängen. Nach Auslieferung von P129
kannst du sie unter **Statistik → Evaluation → Harnesses** importieren.
Alternativ den Zugang für die Prüfung durch den Agenten freigeben.

```bash
sudo av-zugang-edit
```

Als HTTP-Zugang den Namen `harness-results`, das Ziel `https://huggingface.co` und den
Pfadpräfix `/buckets/harness-hub/harness-leaderboard/resolve/results/` verwenden.
Nur Lesezugriff vorsehen. Keine Schlüssel in den Chat kopieren.
Die Freigabe allein aktiviert keinen automatischen Import in der PWA.

## 3. Wartungsfenster für den EVO nach Freigabe des Codes

Der Installer startet beide Dienste neu. Vorher mit allen Nutzern vereinbaren, dass
keine neuen Aufträge starten. Laufende Antworten, Automationen und Messläufe abschließen.
Auch andere Clients auf dem EVO berücksichtigen. Keine Prozesse von Hand beenden.
Auf dem Hub-Rechner im ausgecheckten, freigegebenen AncientVoid-Stand prüfen.

```bash
git rev-parse --short HEAD
av-zugang ssh evo 'ps -C loom-serve -o pid,etime,pcpu,comm; systemctl --user is-active ancientvoid-models'
av-zugang ssh evo-securesight 'systemctl --user is-active halogen-uncensored-server halogen-server'
```

Sobald bei Loom nur noch die Kopfzeile steht und beide Halogen-Dienste
`inactive` melden, im vereinbarten Wartungsfenster fortfahren. Ohne neue Anfragen
entlädt der Pool unbenutzte Modelle normalerweise nach rund 15 Minuten.
Bei laufenden Diensten, unklarer Nutzung oder SSH-Fehler abbrechen.
Der folgende Befehl aktualisiert EVO-Pool und Brücke. Die PWA und der Hub
benötigen zusätzlich den regulären Release mit P129.

```bash
bash scripts/evo/install.sh
```

Danach Schritt 1 wiederholen. Keine parallelen Neustarts von NetBird oder vom Hub.

## 4. Modellwechsel am Gerät prüfen

1. AncientVoid direkt auf dem Hub mit EVO-Brücke öffnen. Neue Session mit Pi und
   `av-evo/gemma-4-12b` wählen. Auf „Bereit“ warten und den folgenden Text absenden.

   ```text
   Antworte ohne Werkzeuge nur mit ETEST42.
   ```

2. Nach der Antwort auf `av-evo/muse-glimmer-1.5-30b-uncensored` wechseln.
   Die Anzeige muss den neuen Modellnamen tragen. Wiederholen und zurück zu Gemma wechseln.
3. Denselben Test in einer zweiten Session mit OpenCode durchführen. Bei einer
   längeren Antwort in der ersten Session darf die zweite Auswahl diese nicht abbrechen.
   Wenn beide Modelle passen, dürfen beide laufen. Bei gemeldeter Belegung wartet die
   neue Oberfläche fünf Sekunden und prüft bis zu zwölfmal nach. Bei einem anderen
   Fehler den angezeigten Grund festhalten. Kein absichtlicher GPU-Reset.
4. Zum Vergleich dieselbe Aufgabe mit gleichem Repo-Stand, Modell und Effort verwenden.
   Erfolg, Zeit, Kosten, Werkzeugfehler und nötige Eingriffe festhalten.
   Ein kurzer Antworttest misst keine Coding-Qualität.

## 5. Persönliche Einstellungen und Oberfläche nach dem Release

- **Companions** nach der [Anleitung](companions.md) importieren, alle sieben Zustände
  ansehen, aktivieren, neu laden und zurück zu Nyx wechseln. Vor dem Löschen von
  Browserdaten die ZIP sichern.
- **ARTEX oder Strix** nur bei Bedarf. Der Betreiber trägt pro Gerät die passenden
  Status- und Berichtsadressen gemäß [Konfigurationsbeispiel](adapters.md#persönliche-berichtsseiten)
  ein. Dann unter Einstellungen → Verbindungen Dienst auswählen, prüfen und Berichte öffnen.
  Mit einem zweiten Gerätelabel Trennung und Widerruf kontrollieren. Die Anmeldung erfolgt beim Dienst.
- **Neue Session** einen langen Entwurf auf dem Handy einfügen, weitertippen, schließen,
  erneut öffnen. Start muss bei sichtbarer Tastatur erreichbar bleiben. Nach erfolgreichem
  Start darf der alte Entwurf nicht wiederkehren.
- **Sessions** Arbeitet, Angeheftet und Fertig falten und neu laden. Nach einer Übergabe
  muss ↪ die ursprüngliche Session auf dem richtigen Host öffnen.
- Ergebnisse mit Gerät, Browser, Version und Fehlertext unter [T000.88](../epics/EPIC-000-testsuite-fuer-menschen.md)
  festhalten. Die älteren Geräteprüfungen T000.82–86 laufen separat weiter.
