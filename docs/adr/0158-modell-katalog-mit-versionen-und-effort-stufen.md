# ADR-0158 — Modell-Katalog mit Versionen und Effort-Stufen

Status: angenommen und umgesetzt (22.12.2026, EPIC-P122) · Bezug: [EPIC-P122](../../epics/EPIC-P122-modell-katalog-und-effort.md), ADR-0018, ADR-0054, ADR-0155.

## Kontext

Am 22.12.2026 kennt Claude Code 2.1.353 Opus 5.6 und Sonnet 5.6; die Aliase `opus` und `sonnet` zeigen
schon darauf. Das Dropdown zeigte nur die unversionierten Aliase (`packages/adapters/claude/src/index.ts`,
`models()`), und es gab keine Wahl der Denktiefe. Der Modellkatalog der CLI nennt je Modell die erlaubten
Effort-Stufen; `--effort` nimmt `low`, `medium`, `high`, `xhigh`, `max`. Nicht jedes Modell kennt alle
Stufen (Opus 4.6 und Sonnet 4.6 ohne `xhigh`, Haiku 4.5 ohne Stufen). `ModelOption` ist heute nur
`{ id, label? }`.

## Entscheidung

1. **Katalog:** `models()` liefert Aliase *und* feste Versionen. Der Alias folgt der neuesten Version,
   die feste ID hält sie fest. Das ist mit PR #1676 für Claude umgesetzt. `modelsCommand` (ADR-0054)
   schlägt weiter die eingebaute Liste.
2. **Effort ist ein eigenes Feld, nie Teil der Modell-ID.** `ModelOption` bekommt optional
   `efforts?: string[]` (die für dieses Modell erlaubten Stufen) und `defaultEffort?: string`.
   Fehlt `efforts`, zeigt die PWA keine Auswahl („unbekannt ≠ keine Stufen“ gilt nur für die Anzeige,
   der Adapter reicht dann nichts durch).
3. **Wahl je Session:** Der Wert reist beim Start als `args.effort` und danach über `configure`
   (`effort: null` = zurück auf den Standard). Der Hub hält ihn im Session-Record (Spalte `effort`)
   und reicht ihn bei Wieder-Öffnen, Fortsetzen, Übergabe und Recovery wieder durch. Der
   Claude-Adapter setzt `--effort <stufe>` und lässt es weg, wenn nichts gewählt ist (CLI-Standard
   gilt). `--effort` gilt je Prozess: `configure` wirkt ab dem nächsten Prozess-Start, der Ack sagt es.
   Der Hub prüft Stufe und Modell gemeinsam gegen den Katalog (auch bei einem Modellwechsel mit
   gesetzter Stufe) und lehnt Unpassendes vor jedem Spawn ab. **Nicht Teil dieser Umsetzung:** die
   Einmalwahl der Stufe pro Nachricht (ADR-0155) — sie braucht eine eigene Messung am
   Neustart-Pfad; die CLI warnt bei unbekannten Stufen nur („ignoring it“), deshalb prüft der Hub.
4. **Journal:** Die gewählte Stufe steht im Session-Record und in `session.configured` — was gewählt
   wurde, ist nicht das, was lief (Leitsatz ADR-0155).
5. **Quelle der Stufen:** zunächst feste Tabelle im Adapter, gepflegt wie die Modellliste. Ein Abruf
   aus dem CLI-Katalog ist ein Folgeschritt, sobald dessen Format als stabil belegt ist.
6. **Andere Adapter** (Codex, Copilot, ACP) liefern `efforts` nur, wenn ihr Anbieter eine solche Stufe
   hat; bis dahin bleibt das Feld leer.

## Folgen

- Additive Vertragsänderung, keine Migration. Alte Sessions und Clients bleiben gültig.
- Eine feste Tabelle veraltet; Test und Retro-Punkt: Katalog bei jedem neuen Modell nachziehen.
- Verworfen: Effort als Suffix der Modell-ID (`opus-5-6:high`) — vermischt zwei Wahlen, bricht
  `--resume` und die Anzeige der gelaufenen Modelle.

## Nachtrag 30.12.2026: ACP-Agenten und die Auswahl im Chat

- **ACP:** Die Stufe läuft über die Standard-Option `category: "thought_level"` (`session/set_config_option`). Der Adapter sagt
  `effortChoice` erst zu, wenn die Config es nennt; `modelsCommand` darf dafür JSON mit Stufen je Modell liefern. So geht es
  mit FreeHand (`freehand acp katalog`, Stufen-Karte aus `~/.pi/agent/models.json` für das geladene Modell).
- **Nur was ankommt:** `llm-meter` hebt bei DeepSeek, Mistral 5 Nano und Qwen4 jede Stufe auf die höchste (Regel vom 24.12.2026).
  FreeHand nennt dort deshalb nur „aus“ und die höchste.
- **Ort im Chat:** am Eingabefeld statt im Betriebs-Blatt, wo sie niemand fand; schon vor der ersten Frage wählbar, sie gilt für
  dieses Gespräch. Kennt das Modell keine Stufen, fehlt die Auswahl.
- Beleg: [P0073](../../sim/P0073-denkstufe-im-chat-fehlt-weil.md). Der Modellkatalog ist im Hub zehn Minuten gemerkt; nach einem
  Wechsel der Engine stimmen die Stufen spätestens dann.

## Nachtrag 30.12.2026 (2): die Auswahl am schmalen Bildschirm

- **Ort nach Breite:** bis 639 px (dieselbe Grenze wie `68-chat.css`) steht die Auswahl als Icon in der
  Kopfzeile der Chat-Fläche, darüber bleibt sie am Eingabefeld. Grund ist eine Messung, kein Geschmack:
  die Eingabezeile hat auf 390 px deutsch **3 px** frei (vier Bedienelemente, Reihenbreite 329 px) — ein
  Icon dort verdrängt die Antwortlänge-Knöpfe; eine eigene Zeile kostet 46 px Höhe und 30 px Verlauf.
- **Dasselbe Auswahlfeld:** das `<select>` liegt deckgleich über dem Icon, ein Tipp öffnet die Liste des
  Geräts. Kein neuer Dialog, keine zweite Auswahl.
- **Sichtbarer Wert:** am Handy gibt es keinen Tooltip. Ist eine Stufe gesetzt, steht sie als Wort am Icon
  (Akzentfarbe); ist nichts gewählt, bleibt das Icon allein — die Standardstufe des Modells steht in der
  Auswahl selbst.
- Beleg: [P0074](../../sim/P0074-die-denkstufen-auswahl-braucht-am-handy.md).

## Nachtrag 31.12.2026: die Stufe nach einem Hub-Neustart

- **Angebot neu lesen:** Der Hub speichert das Angebot eines ACP-Agenten nicht. Fehlt die gewünschte Stufe darin (nach einer
  Übernahme oder einem Engine-Wechsel), lädt der laufende Agent seine Unterhaltung per `session/load` neu und nennt es dabei.
  Der Modellwechsel (ADR-0061) nutzt nach einer Übernahme denselben Weg.
- **Agent von vor einem Update:** Kennt er Denkstufen gar nicht, bekommt dieselbe Unterhaltung einen frischen Prozess.
- **Nur im Leerlauf:** Im laufenden Zug lehnt der Hub ab und sagt, wann es geht. Der Chat zeigt diesen Grund.
- Beleg: [P0081](../../sim/P0081-denkstufe-im-chat-wird-abgelehnt.md).

## Nachtrag 31.12.2026 (2): pi nennt nur, was das Modell hat

- **Quelle:** Die Stufen je Modell kommen aus pis `models.json` (Regel wie `getSupportedThinkingLevels`), eine laufende Sitzung schlägt sie.
  Die Grundmenge gilt nur noch für Modelle ohne Eintrag.
- **Jeder Startweg übergibt die Stufe:** `start()`, `recover()` und `configure`. Sonst nimmt pi die letzte aus seiner Sitzungsdatei.
- **„Standard“ ist nie „Aus“:** Fehlt dem Modell der Hausstandard, gilt die nächststärkere Stufe, wie in pi.
- Beleg: [P0082](../../sim/P0082-chat-antwortet-nach-dem-wechsel.md).

## Nachtrag 31.12.2026 (3): die Stufe rückt beim Modellwechsel mit

- **Bisher** lehnte der Hub einen Modellwechsel ab, solange eine Stufe stand, die das neue Modell nicht hat. Mit genauen Angeboten je Modell
  traf das den Alltag: Qwen 3.8 mit „Mittel“ → Qwen 4, Qwen 4 mit „Hoch“ → Qwen 3.8.
- **Jetzt** rückt die Stufe auf die nächste, die das neue Modell hat: dieselbe, sonst die nächststärkere, sonst die nächstschwächere
  (`nearestEffort`, wie in pi). Hat es keine, gilt der Standard. Der neue Wert steht im Record und im Journal.
- **Unverändert:** Wer eine Stufe ausdrücklich wählt, bekommt eine Ablehnung, wenn das Modell sie nicht hat. Andere Einstellungen (Rechte)
  prüft der Hub nicht mehr gegen die Stufe.
- **„Standard“ bei pi** nennt die Vorgabe aus pis `settings.json` (je Modell, sonst allgemein), nicht mehr fest „Mittel“.
- Beleg: [P0082](../../sim/P0082-chat-antwortet-nach-dem-wechsel.md) V5.
