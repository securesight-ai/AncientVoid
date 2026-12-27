# Apps einrichten: Starter übernehmen, Excalidraw einbetten, Weblinks, Obsidian

**Art:** how-to

Ziel: die Apps des Rechners aus AncientVoid starten, eine Web-App als Seite oder im eigenen Fenster
öffnen und Notizen auf diesem Gerät in Obsidian öffnen (EPIC-P115, EPIC-P125). Was die Oberfläche
kann, steht im [Funktionsinventar](funktionsinventar.md) unter G88–G93.

## Was wo gilt

- **Apps aus dem Starter öffnen am Rechner des Hubs.** Einstellungen → Apps → „Vom Starter übernehmen“ führt
  die Einträge, die der Starter des Rechners kennt (unter Omarchy: dessen Starter). Ein Tipp unter „Apps“ startet
  sie dort mit dem Aufruf des Starters — getippt am Handy, erscheint das Fenster am PC. Nur der Mensch startet
  ([ADR-0167](adr/0167-apps-des-rechners-starten.md)).
- **Die App-Liste gehört zu diesem Browser auf diesem Gerät.** Der Hub kennt sie nicht, sie wandert
  nicht zu anderen Geräten. Ein anderer Browser, ein privates Fenster oder gelöschte Browserdaten der
  Hub-Adresse starten mit einer leeren Liste.
- **Drei Vorlagen:** Weblink (öffnet extern), Excalidraw (hier eingebettet), Obsidian (App auf diesem
  Gerät).
- **Einbetten ist eine Freigabe vom Bau der PWA.** Sie steht in der Umgebungsvariable
  `VITE_AV_EMBED_ORIGINS` und lässt sich in den Einstellungen nicht ändern.
- **Klartext nur zu diesem Rechner.** Eine Adresse mit `http://` gilt nur mit `127.0.0.1`, `localhost`
  oder `[::1]`. Für alles andere bleibt HTTPS Pflicht, für Weblinks wie für eingebettete Apps. Eine App
  auf diesem Rechner funktioniert auch nur dort: am Handy zeigt der Rahmen nichts, die Adresse zeigt
  auf das Handy selbst.

## Apps aus dem Starter übernehmen

Voraussetzung: Der Hub läuft auf einem Rechner mit Starter (`gtk-launch`), unter Omarchy der Starter
von Omarchy. Ohne Starter meldet der Dialog es und bietet nichts an.

1. Einstellungen → „Apps“ → „Vom Starter übernehmen“. Der Dialog führt die Einträge des Starters
   alphabetisch, ausgeblendete fehlen: Web-App, Programm oder Terminal.
2. Suchen oder einzeln anwählen; „Alle gefundenen auswählen“ nimmt, was die Suche gerade zeigt.
   „Ausgewählte übernehmen“ trägt sie in die Liste ein. Eine Kennung wird nur einmal übernommen;
   was schon drin ist, bleibt, wie es ist — auch umbenannt oder ausgeblendet.
3. Dock „Mehr“ → „Apps“ → Eintrag (am PC: Bereich „Apps“ in der Leiste). Die Seite startet die App
   am Rechner des Hubs und sagt es — einmal je Besuch; „Erneut öffnen“ startet nochmals.
4. Name, Reihenfolge und Anzeige änderst du wie bei jedem Eintrag („Ändern“, Pfeile, Schalter).
   Der Eintrag bleibt beim Starter: Ein Weblink ist ein anderer Eintrag mit eigenem Ziel.

Das Symbol eines übernommenen Eintrags ist das aus dem Starter: in Menü, Einstellungen,
Übernahme-Dialog und der Fensterkarte am Handy. Der Hub liefert es als Datei, nie lädt AncientVoid
eine fremde Adresse. Hat der Starter keins — etwa weil das Herunterladen beim Installieren
fehlschlug —, steht ein Symbol der Liste, das die Art der App nennt.

Der Hub behält nichts davon: Die Liste bleibt im Browser (Regel 2 von P115). Fehlt der Eintrag im
Starter, sagt die Seite es, und „Eintrag entfernen“ nimmt ihn aus der Liste. Ein Agenten-Token liest
den Starter nicht und startet nichts.

## Excalidraw hier einbetten

Voraussetzung ist eine selbst betriebene Excalidraw-Instanz: über HTTPS, hier `https://draw.example.org`,
oder auf diesem Rechner, hier `http://127.0.0.1:5020`.

1. PWA mit Freigabe bauen:
   `VITE_AV_EMBED_ORIGINS=https://draw.example.org npm -w @ancientvoid/pwa run build`.
   Mehrere Ursprünge stehen mit Komma getrennt. Jeder muss genau `https://Host[:Port]` sein, ohne
   Pfad und ohne `/` am Ende, oder `http://` mit `127.0.0.1`, `localhost`, `[::1]`; ungültige Einträge
   werden übersprungen und in den Einstellungen unter „Apps“ gemeldet. `setup.sh` und
   `scripts/fleet-deploy.sh` bauen die PWA und übernehmen die Variable aus der Umgebung.
   Release-Artefakte enthalten die PWA ohne Freigabe ([releases.md](releases.md)).
2. Dock „Mehr“ → „Einstellungen“ → „Apps“ → „Hinzufügen“. Vorlage „Excalidraw (hier eingebettet)“,
   als Ziel den Ursprung der Instanz mit `/`: `https://draw.example.org/` oder `http://127.0.0.1:5020/`.
   Speichern.
3. Dock „Mehr“ → „Apps“ → Eintrag. Am PC steht in der Leiste der Bereich „Apps“.
4. Am PC: „In eigenes Fenster öffnen“ im Kopf der Seite. Die Seite bleibt und fragt, wo es
   weitergeht: „Hier weiter, Fenster schließen“ oder „Im Fenster weiter, diese Ansicht schließen“.

Verweigert die Seite den Rahmen, ist „Extern öffnen“ sofort bedienbar. Ist das Ziel nicht freigegeben,
lädt die Seite nichts. Eingebettet und extern geöffnet hat die App getrennte Browserspeicher: eine
andere Zeichnung. Das gilt nicht, wenn App und AncientVoid auf demselben Rechner und Schema liegen
(`http://127.0.0.1:5020` in einem Tab mit `http://127.0.0.1:7373`): Dann teilen der eigene Tab der App
und der Rahmen eine Zeichnung, und das Formular sagt es unter der Adresse.

Eine Schleife-Adresse zeigt immer auf den Rechner, auf dem der Browser läuft: Am Handy oder von
einem anderen Rechner aus öffnet sie dort nichts.

## Weblink anlegen

Einstellungen → „Apps“ → „Hinzufügen“, Vorlage „Weblink (öffnet extern)“, eine HTTPS-Adresse ohne
Zugangsdaten oder eine Adresse auf diesem Rechner (`http://127.0.0.1:Port`). Die App öffnet erst nach dem Klick in einem neuen Tab. Blockiert der Browser den Tab,
bleibt die Seite offen und nennt die Ursache: Popups für AncientVoid erlauben und erneut versuchen.

## Notizen in Obsidian öffnen

1. Obsidian auf diesem Gerät installieren und den Vault einmal öffnen.
2. Einstellungen → „Apps“ → „Hinzufügen“, Vorlage „Obsidian (App auf diesem Gerät)“, bei „Vault in
   Obsidian“ den Vault-Namen eintragen, wie Obsidian ihn anzeigt.
3. Optional unter „Zuordnung zu den Notizen“ den Notizen-Ordner wählen. Jede Notiz dieses Ordners
   bekommt dann im Kopf „In Obsidian öffnen“.
4. Speichern. Der Menüeintrag unter „Apps“ öffnet den Vault.

AncientVoid kopiert keine Dateien: die Notizen des Ordners müssen auf diesem Gerät im Vault liegen,
mit denselben Unterordnern. Die Zuordnung gilt nur für dieses Gerät. Am Handy fehlt sie, bleibt die
Notiz in AncientVoid und es startet nichts am PC. Fehlt Obsidian oder kennt es den Vault nicht,
passiert nichts — die Notiz bleibt offen.

Die Übergabe an Obsidian ist nur am Ziel aufgeschrieben, nicht an einem Gerät geprüft
([P000](../epics/EPIC-000-testsuite-fuer-menschen.md), T000.71).

## Aktualisieren

- **AncientVoid:** Die App-Liste bleibt, sie liegt im Browser. Die Einbettungs-Freigabe steht im Bau:
  Wer ohne `VITE_AV_EMBED_ORIGINS` neu baut, verliert sie. Eine Liste einer neueren AncientVoid-Version
  bleibt unverändert und wird gemeldet, statt überschrieben zu werden.
- **Excalidraw:** Die Instanz aktualisiert sich selbst. AncientVoid kennt nur ihren Ursprung, hier ist
  nichts zu tun.
- **Ziel ändern:** Einstellungen → „Apps“ → „Ändern“. Hat die App gerade einen offenen Editor, fragt
  AncientVoid nach.

## Freigabe ziehen, App entfernen

- **Einbetten entziehen:** PWA ohne den Ursprung neu bauen. Der Eintrag bleibt. Die Seite lädt nichts,
  zeigt „Dieser Ursprung ist nicht zum Einbetten freigegeben“ und bietet „Extern öffnen“. Steht keine
  Freigabe mehr in der PWA, sagen die Einstellungen, dass sich Apps nur noch als externer Link
  eintragen lassen. Eintrag „Ändern“ und auf „Weblink“ umstellen, oder entfernen.
- **App entfernen:** Einstellungen → „Apps“ → „Entfernen“. Das löscht nur die Verknüpfung, nie die
  Daten der App. Hat die App gerade einen offenen Editor, fragt AncientVoid vorher nach.

## Was davon geprüft ist

Automatisch laufen `apps-settings.spec.ts`, `apps-embed.spec.ts`, `apps-window.spec.ts` und
`apps-obsidian.spec.ts` unter `e2e/specs/`: Formular, Rahmen und externer Weg, das eigene Fenster
mit blockiertem Popup und gefälschten Fensternachrichten, das Obsidian-Ziel mit Leerzeichen, Umlauten
und Sonderzeichen. `apps-target.test.ts` und die Specs prüfen, dass Klartext nur zu `127.0.0.1`,
`localhost` und `[::1]` gilt. `apps-starter.spec.ts` prüft Übernahme, Start und Symbol gegen einen
nachgebildeten Starter; `apps/hub/test/features/apps/` prüft, wie der Hub den Starter liest und
startet (Vorrang, Ausblendung, Aufruf des Starters, Agenten-Token 403) und wie er das Symbol findet
und ausliefert (SVG vor PNG, eigenes vor System, eine ICO-Datei hinter einem absoluten Pfad, Skript in
SVG gesperrt) — mit nachgebauten
Verzeichnissen, ohne ein Fenster zu öffnen. Nicht automatisch geprüft ist, was nur das Gerät kann:
das echte Fenster auf dem Schreibtisch, die Übergabe an Obsidian und das Fenster wie im Starter —
alles steht in P000 (T000.71, T000.74).
