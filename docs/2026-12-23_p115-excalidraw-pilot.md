# P115 — Pilot Excalidraw im Rahmen über den Fensterwechsel (Stand 2026-12-24)

Speicherprobe aus [EPIC-P115](../epics/EPIC-P115-apps-kommandozentrale.md),
T115.1, Messlatte K10. **Ergebnis: bestanden.** Die Zeichnung überlebt den
Wechsel zwischen App-Seite und eigenem Fenster, und ein alter Rahmen
überschreibt beim Schließen nichts. Kein Datenverlust, kein manueller Export.

## 1. Prüfstand

| Was | Wert |
|---|---|
| Excalidraw | `excalidraw/excalidraw`, `master` bei `c2afe49` (22.12.2026), ohne lokale Änderung |
| Betrieb | Entwicklungsserver (`vite --port 5020 --host 127.0.0.1 --strictPort`), HTTP, nur auf diesem Rechner erreichbar |
| App-Origin | `http://127.0.0.1:5020` |
| Hub-Nachbildung | Wegwarf-Server mit zwei Seiten, jede bindet die App im iframe (1200×600, `sandbox="allow-scripts allow-same-origin"`). Einmal auf gleicher Site wie die App (`http://127.0.0.1:<Port>`, wie Hub `127.0.0.1:7373` auf diesem Rechner), einmal auf anderer Site (`http://127.0.0.2:<Port>`, wie im Betrieb) |
| Fenster | Hauptseite 1280 breit links, eigenes Fenster 960×700 rechts daneben, beide sichtbar |
| Browser | Playwright-Chromium `159.0.8154.6`, sichtbar unter Xvfb (3200×1080) |
| Profil | je Ablauf ein neues Profil; Speichertrennung Dritter eingeschaltet (Playwright schaltet sie standardmäßig ab) |
| Messwerkzeug | Wegwarf-Skript, nicht im Repo. Zeichnen mit Mausereignissen, Lesen über den Entwicklungshaken `window.h` und `localStorage` |
| Zeichnung | Rechteck 160×100 bei (240|160), Ellipse 120×100 bei (500|160). Im Ziel wird das Rechteck um 80|60 verschoben, auf (320|220) |
| Netz | nur die App und die Hub-Nachbildung, kein Drittrechner |

## 2. Abläufe

Je Ablauf: zwei Formen in der Quelle zeichnen, „In eigenes Fenster“ klicken,
im Ziel das Rechteck auswählen und verschieben.

| Ablauf | Ergebnis auf anderer Site | Ergebnis auf gleicher Site |
|---|---|---|
| A1 Das Ziel öffnet | beide Formen an den Ausgangsstellen | beide Formen an den Ausgangsstellen |
| A2 Quelle lesen, ohne ihr den Fokus zu geben | Rechteck noch bei (240|160) | Rechteck noch bei (240|160) |
| A3 Quelle anklicken | Rechteck bei (320|220) | Rechteck bei (320|220) |
| A4 Quelle neu laden | Rechteck bei (320|220) | Rechteck bei (320|220) |
| A5 Ziel schließen, Quelle neu laden | Rechteck bei (320|220) | Rechteck bei (320|220) |
| B1 veraltete Quelle ohne Fokus entfernen, neu einbinden | Rechteck bei (320|220) | Rechteck bei (320|220) |
| B2 veraltete Quelle ohne Fokus neu laden | Rechteck bei (320|220) | Rechteck bei (320|220) |
| C Quelle mit ungespeicherter Änderung schließen | Rechteck bei (247|160), die Verschiebung aus dem Ziel ist weg | ebenso |
| D dieselbe Adresse direkt als Tab öffnen | leer | gleiche Zeichnung |
| E `sandbox="allow-scripts"` ohne `allow-same-origin` | App lädt nicht | App lädt nicht |
| F Rechteck kopieren und einfügen | drei Formen | drei Formen |

A und B sind der Weg aus dem Epic: Ziel öffnen, dort ändern, zurückkehren,
die Quelle erst danach schließen. C ist künstlich, siehe Abschnitt 4.

## 3. Wie Excalidraw speichert

Gelesen im Quellstand `c2afe49`, nicht nur gemessen:

- Elemente liegen in `localStorage` unter `excalidraw`, die Ansicht unter
  `excalidraw-state`, dazu der Zeitstempel `version-dataState`. Dateien liegen
  in IndexedDB (`excalidraw-app/data/LocalData.ts`).
- Speichern ist verzögert und pausiert, solange das Dokument verborgen ist.
  Beim Entladen und bei Fokusverlust wird nur eine ausstehende Änderung
  geschrieben (`excalidraw-app/App.tsx`).
- Bei Fokus und Sichtwechsel gleicht ein Rahmen mit dem Browser-Speicher ab
  und übernimmt einen neueren Stand. Das erklärt A2 und A3.
- Der Browser trennt den Speicher Dritter nach oberster Site. Seite und
  eigenes Fenster der PWA gehören zur Hub-Origin, ihre Rahmen teilen sich
  den Speicher (A1). Ein direkt geöffneter Tab hat im Betrieb deshalb einen
  eigenen (D). Auf gleicher Site trennt der Browser nicht.
- Der Quellbaum setzt weder `frame-ancestors` noch `X-Frame-Options`, auch
  `vercel.json` nicht. Eine selbst betriebene Instanz ist einbettbar.
  excalidraw.com selbst prüft der Pilot nicht.

## 4. Rechte des Rahmens

- **`allow-same-origin` ist nötig.** Ohne ihn bleibt der Rahmen schwarz: Das
  Lesen von `localStorage` wirft `SecurityError`, das Skript der App wird aus
  dem Ursprung `null` per CORS abgelehnt. Zusammen mit `allow-scripts` sind
  das die beiden Rechte, die der Pilot braucht.
- **Zwischenablage:** Kopieren und Einfügen im Rahmen geht ohne `allow`
  (F) und mit `allow="clipboard-read; clipboard-write"` gleich.
- **Permissions Policy:** weiter nicht nötig. Einfügen aus einer anderen App
  (Bild aus einem anderen Programm) ist nicht geprüft.

## 5. Was das nicht sagt

- **Abweichung vom Epic:** Es lief der Entwicklungsserver über HTTP auf
  diesem Rechner, nicht eine festgelegte Produktionsversion auf eigener
  HTTPS-Origin. Die Aussagen gelten für Speicher und Rechte im Rahmen, nicht
  für den Produktionsbau, für HTTPS oder die Erreichbarkeit vom Handy. Das
  bleibt Pflichtbeleg in T115.6 und in der Geräteabnahme (P000).
- Nur Chromium in einem künstlichen X-Display. Firefox, Safari, Brave und
  echte Geräte sind nicht geprüft.
- Ablauf C ist künstlich: Die Änderung in der Quelle wurde ohne Eingabe in
  die Szene geschrieben und der Rahmen im selben Augenblick geschlossen. Er
  zeigt die Grenze (wer zuletzt speichert, gewinnt), keine beobachtete Folge
  echter Bedienung.
- Die erste Form entstand vor dem Einbau einer Wiederholung in einem von
  dreizehn beobachteten Zeichenbeginnen nicht beim ersten Zug. Für die
  späteren Läufe ist nicht festgehalten, ob eine Wiederholung nötig war.
  Ursache offen, vermutlich der künstliche Zeiger auf einem frisch
  geöffneten Fenster.

## 6. Folgen für T115.2 bis T115.4

1. Der iframe bekommt `sandbox="allow-scripts allow-same-origin"`.
2. Die Quelle zeigt bis zum ersten Fokus den alten Stand. „Zurückholen“
   bindet die Quelle neu ein.
3. Ein alter Rahmen überschreibt nur, wenn in ihm eine Änderung ungespeichert
   ist (C). Echte Bedienung braucht den Fokus, und der Fokus gleicht vorher
   ab. Die Quelle wird nach der Rückkehr neu eingebunden, nie aus einem
   bearbeiteten Stand heraus entfernt.
4. „Extern öffnen“ zeigt im Betrieb eine andere Zeichnung als die
   eingebetteten Ansichten. Das gehört in die Vorschau von T115.2.

## 7. Wiederholung mit der finalen Oberfläche (T115.4, 23.12.2026)

T115.4, Messlatte K10, AC-P115-1. **Ergebnis: bestanden.** Der Weg aus
Abschnitt 2 — öffnen, im Ziel verschieben, zurückkehren, die Quelle erst
danach freigeben — lief über die fertige Oberfläche: Karte im Raster, Knopf
„In eigenes Fenster öffnen“, Frage in der Quelle, Rückkehr über „Hier weiter,
Fenster schließen“.

| Punkt | Stand |
|---|---|
| PWA | Produktionsbau des Arbeitstands T115.4, ausgeliefert vom Hub der E2E-Nachbildung unter `http://127.0.0.1:<Port>`; Freigabe `VITE_AV_EMBED_ORIGINS=https://127.0.0.1:5021` |
| App | Excalidraw `master` bei `c2afe49`, Entwicklungsserver auf `127.0.0.1:5020`, erreicht über einen Wegwarf-TLS-Proxy auf `https://127.0.0.1:5021` — die Zielprüfung der Oberfläche nimmt nur HTTPS |
| Rahmen | `sandbox="allow-scripts allow-same-origin"`, `referrerpolicy="no-referrer"` |
| Browser | Playwright-Chromium `159.0.8154.6`, headless, Speichertrennung wie im echten Browser eingeschaltet |
| Messwerkzeug | Wegwarf-Spec, nicht im Repo. Zeichnen mit Mausereignissen, Lesen über den Entwicklungshaken `window.h` und `localStorage` |
| Zeichnung | Rechteck 160×100 bei (239|159), Ellipse 120×100 bei (499|159); im Ziel wird das Rechteck um 80|60 verschoben |

| Schritt | Ergebnis |
|---|---|
| Das Fenster öffnet | beide Formen an den Ausgangsstellen |
| Im Ziel das Rechteck verschieben | gespeichert bei (319|219) |
| Quelle lesen, ohne ihr den Fokus zu geben | Rechteck noch bei (239|159) |
| „Hier weiter, Fenster schließen“ | das Fenster schließt sich, die Quelle liest neu: Rechteck bei (319|219) |
| In der Quelle das Rechteck um 40 nach links schieben | gespeichert bei (279|219) |
| Zweites Fenster öffnen | zeigt (279|219); dort um 10 verschoben: (289|219) |
| „Im Fenster weiter“, Fenster schließen, aus der Leiste neu öffnen | Rechteck bei (289|219) |

Bis zur Entscheidung bestanden Quelle und Fenster nebeneinander: Die Karte
blieb eingehängt, ein zweiter Klick auf den Knopf meldete das offene Fenster
(`focused`) und öffnete kein zweites.

### Was das nicht sagt

- PWA über HTTP, App über HTTPS auf `127.0.0.1`: nach Schema verschiedene
  Sites. Beide Rahmen teilen sich die Speicherpartition ihrer obersten Site
  (Seite und Fenster der PWA). Ein direkt geöffneter Tab der App (D) und der
  Betrieb vom Handy über eine echte Domain sind nicht geprüft.
- Das Zertifikat des Proxys ist selbstsigniert; der Browser der Probe
  ignoriert Zertifikatsfehler. Verschlüsselung und Erreichbarkeit vom Handy
  bleiben Pflichtbeleg in T115.6 und in der Geräteabnahme (P000).
- Nur Chromium, headless. Ablauf C (Quelle mit ungespeicherter Änderung) ist
  hier nicht wiederholt; die Oberfläche schließt die Quelle nie von selbst.

### Beobachtung für die Bedienung

Der erste Auswahl-Zug im frisch geöffneten Fenster wählte in zwei Läufen
nichts; nach einem Klick in die Zeichenfläche klappte er in zwei Läufen.
Ursache offen, vermutlich der Fokus im Rahmen. Die PWA nimmt daran nichts
verändert; die Rückkehr über „Hier weiter“ braucht diesen Zug nicht.
Abschnitt 8 schränkt die Vermutung ein.

## 8. Wiederholung über die Schleife-Adresse ohne TLS (T115.7, 24.12.2026)

T115.7, Messlatte K10, AC-P115-8 und der Speicher-Hinweis im Formular
(`apps.opens_same_site_hint`). **Ergebnis: bestanden, drei von drei Läufen.**
Die App wird ohne TLS-Proxy angesprochen, wie der Nutzer sie betreibt: Die
Zielprüfung der Oberfläche nimmt Klartext zu `127.0.0.1`.

| Punkt | Stand |
|---|---|
| PWA | Produktionsbau des Arbeitstands T115.7 (Commit dieses Berichts), ausgeliefert vom Hub der E2E-Nachbildung unter `http://127.0.0.1:<Port>`; Freigabe `VITE_AV_EMBED_ORIGINS=https://draw.example,http://127.0.0.1:5020` |
| App | Excalidraw `master` bei `c2afe49`, Entwicklungsserver auf `http://127.0.0.1:5020`, seit 23.12.2026 10:19 Uhr in Betrieb; kein Proxy, kein Zertifikat |
| Hub und App | gleiche Site: Schema `http`, Rechner `127.0.0.1`, verschiedene Ports |
| Rahmen | `sandbox="allow-scripts allow-same-origin"`, `referrerpolicy="no-referrer"` |
| Browser | Playwright-Chromium `159.0.8154.6`, headless, Fenster 1440×900; Speichertrennung Dritter aus (Voreinstellung von Playwright) |
| Messwerkzeug | Wegwarf-Spec, nicht im Repo, drei Wiederholungen. Zeichnen über den Werkzeugknopf „Rechteck“ und Mausereignisse. Gelesen am Entwicklungshaken `window.h` (lebende Szene) und in `localStorage["excalidraw"]` (gespeicherte Szene, ein Feld von Formen) |
| Zeichnung | Rechteck 160×100 bei (299|259). Im Fenster um 80|60 verschoben, danach in der Quelle ein zweites Rechteck 120×80 bei (319|479) |
| Netz | nur die App und die Hub-Nachbildung auf diesem Rechner |

| Schritt | Ergebnis, in drei Läufen gleich |
|---|---|
| In der Quelle zeichnen (Rahmen 862×646) | Rechteck bei (299\|259) im ersten Versuch; gespeichert gleich der Szene |
| Das Fenster öffnen (Rahmen 928×532, Stufe 100 %) | dasselbe Rechteck bei (299\|259) |
| Im Fenster verschieben | (379\|319), Abweichung unter 4 Bildpunkten in beiden Achsen; der erste Zug wirkte |
| Quelle lesen, ohne ihr den Fokus zu geben | noch (299\|259) |
| „Hier weiter, Fenster schließen“ | das Fenster schließt sich, die Quelle liest (379\|319) |
| In der Quelle das zweite Rechteck zeichnen, Seite neu laden | beide Formen: (379\|319) und (319\|479) |
| Eigener Tab der App unter `http://127.0.0.1:5020/`, ohne AncientVoid | dieselben zwei Formen an denselben Stellen: geteilter Speicher |

Streuung: keine. Drei Läufe, gleiche Werte bis auf den Port des E2E-Hubs.

### Was das nicht sagt

- Speichertrennung Dritter war aus (Voreinstellung von Playwright). Gemessen
  ist nur der Fall gleicher Site, der keine Trennung braucht. Getrennte
  Speicher auf verschiedener Site stehen in Abschnitt 7, dort mit
  eingeschalteter Trennung.
- Nur Chromium, headless. Firefox und Safari sind nicht gemessen.
- Der eigene Tab wurde geöffnet, nachdem gespeichert war. Wie schnell
  Excalidraw nach dem Zeichnen speichert, ist nicht gemessen; gewartet wurde
  höchstens 30 s.
- Am Handy zeigt die Schleife-Adresse auf das Handy selbst. Das ist nicht
  gemessen; es folgt aus der Adresse und steht in
  [apps-einrichten.md](apps-einrichten.md).
- Konsole der Probe: `501` für `/api/player` und `/api/player/events` am
  E2E-Hub, ein Aufruf der PWA, nicht der App; dazu `unload is not allowed`
  in der App (Chromium führt `unload` nicht mehr aus).

### Beobachtung für die Bedienung

Anders als in Abschnitt 7 griff der erste Auswahl-Zug im frisch geöffneten
Fenster in drei von drei Läufen. In zwei Vorläufen dieser Probe wirkte er
nicht: Der Fokus-Klick lag 60 Bildpunkte von der unteren rechten Rahmenecke,
dort sitzt der schwebende Knopf von AncientVoid. Mit dem Klick unten in der
Mitte der Zeichenfläche wirkte er. Der Zug selbst ist in Ordnung; dass die
Probe vorher neben der Zeichenfläche klickte, erklärt die Beobachtung
wahrscheinlich.
