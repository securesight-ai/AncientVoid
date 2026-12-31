# Erste 15 Minuten — vom Klon zum ersten gesteuerten Agenten

**Art:** tutorial

Stand 2026-12-29, Nachreview (32 Commits seit dem Review desselben Tages): `setup.sh` und das Tailscale-Skript sind unverändert (0 Commits). `hubctl` hat `inferenz sonde` dazubekommen — ein Lese-Befehl für Inferenz-Endpunkte, keiner der hier gezeigten Befehle ändert sich. An `app/` lagen Sitzungskopf, einklappbare Ergebnis-Karten, die eigene Chat-Gruppe, das Benachrichtigungs-Panel und die Eingabe als Karte mit Zustellungsschalter — alles an der Session- und Chat-Fläche, nicht an Klon, Wizard, Anmeldung, Kopplung oder dem ersten Zug. `tutorial-schritte.test.ts` läuft grün (9/9); `erststart.spec.ts` nicht gefahren (E2E im Nightly); am Gerät nicht nachgesehen. Die Schritte 1 bis 7 bleiben gleich.) Stand 2026-12-29 (Review nach 45 Commits: `setup.sh` und das Tailscale-Skript sind unverändert, `hubctl` hat `plan`
dazubekommen, die Befehle hier bleiben. An `app/` lagen Chat-Verlauf und Vorlesen, der Eintrag „System“, der Start-Dialog mit
Companions, die To-do-Leiste und der Swarm-Leitstand mit Workflow-Besetzung; die Schritte 1 bis 7 bleiben gleich. `tutorial-schritte.test.ts` und `erststart.spec.ts` (mobil)
laufen grün; am Gerät nicht nachgesehen.) Stand 2026-12-28 (Review: `setup.sh` und das Tailscale-Skript sind unverändert, `hubctl` hat `zugang`
dazubekommen und `activity` nutzt den Session-Zugang — die hier gezeigten Befehle bleiben. An `app/` ändert
den Erststart das Bedienprofil: die Anmeldung zeigt eine Auswahl, ein neues Gerät startet mit
„Chat & Recherche“; in Schritt 6 ergänzt. Zusätzlich im Zweig Chat-Fassade: `#/chat` (nur mit Hub-Profil
`chat`), Theme-Vorgabe `auto` und ein kompakter Betrieb-Knopf mit Harness, tatsächlich gemeldetem Modell,
Live-Warteschaetzung und menschlicher Bestätigung für Modell- oder Übergabe-Wechsel; die Schritte 1 bis 7
bleiben gleich. `tutorial-schritte.test.ts` und
`erststart.spec.ts` laufen grün; am Gerät nicht nachgesehen.)
22.12. unverändert, `hubctl` hat keinen inhaltlichen Commit dazubekommen. An `app/` lagen seit dem
22.12. die Apps aus EPIC-P115 (eigener Bereich „Apps“ in Einstellungen und Seitenmenü, eigenes Fenster
eingebetteter Apps), das Beta-Schild (EPIC-P117), die Chat-Stufen und zwei Layout-Korrekturen
(BUG-0444, BUG-0445) — keine ändert die Schritte 1 bis 7: Knöpfe und Namen sind dieselben.
`tutorial-schritte.test.ts` und `erststart.spec.ts` laufen grün auf `9b5db5d64a`; am Gerät nicht
nachgesehen. Ergänzt unter „Weiter“: der Weg zu eigener Web-App und Obsidian.) Stand 2026-12-22 (Review nach Stufe F der Architecture Note 1: `setup.sh` und das Tailscale-Skript sind
unverändert, `hubctl` hat nur `fabric create` und `fabric metrics` dazubekommen — `token`, `adapters` und
`sessions` laufen wie beschrieben, `tutorial-schritte.test.ts` führt die Befehle gegen einen echten Hub. Die
Commits an `app/` seit dem 21.12. sind Typen und Verdrahtung ohne Laufzeitunterschied, je Datei als erzeugtes
JavaScript gegen die Merge-Basis verglichen; davor lagen drei Umbauten der Oberfläche, die den Erststart
berühren: das Handy-Dock (`8e1f9d9e2`), Nebenstatus an Karte und Kopf (`486d73769`) und die einklappbare
Sektion Nebenläufe (`d176cdc4f`). Korrigiert: die neue Session heißt in der Leiste am Handy „＋“, und den
Dock-Griff zum Wechseln offener Fenster gibt es nicht mehr. `erststart.spec.ts` läuft grün; am Gerät nicht
nachgesehen.) Stand 2026-12-20 (Nachreview: seit dem 17.12. wurde `app/` auf je Instanz verdrahtete Frames umgestellt — `main.tsx` rendert die Provider einmal an der Wurzel, am Ablauf des Erststarts ändert das nichts; `erststart.spec.ts` läuft grün, `setup.sh` und das Tailscale-Skript sind unverändert). Stand 2026-12-17 (Review der beobachteten Bereiche: `setup.sh`, `hubctl`, `apps/pwa/src/app/`,
Tailscale-Skript — Ablauf hält: `setup.sh` und das Tailscale-Skript sind unverändert, `hubctl` hat nur
`worktrees` dazubekommen (`token revoke` bleibt), `app/main.tsx` ist in Hooks zerlegt, T117.15 verdrahtet
in `app/wire-frame.ts` nur das Modul „Hier weiterarbeiten“; der Erststart ist per `erststart.spec.ts`
belegt. Nicht am Gerät nachgesehen: die Sätze zu Karte und Sitzungskopf nach den P103-Umbauten.
Stop-Knopf heißt „Stop“, nicht „Stopp“). Der Erststart führt vom Setup-Wizard über den Device-Token
zur ersten Session mit dem eingebauten Übungsagenten. Titel und ursprünglicher
Auftrag lassen sich durch Antippen im Sitzungskopf vollständig lesen. In der
Übersicht bleiben die Karten unverändert; verfügbare VCS-Kürzel sitzen unten
links und öffnen die Session-Registerkarte oder die externe Forge; die Einmalwahl im Composer (T117.6)
und die Zweitmeinung an Antwort und Diff (T117.12) sind Aktionen in der laufenden Sitzung und ändern den
Erststart nicht).

Ziel: Du hast einen laufenden Hub, dein Handy zeigt ihn an, und du hast von
dort aus eine Nachricht an eine laufende Agent-Session geschickt. Wir nehmen
den eingebauten Übungsagenten `dummy` — er braucht kein Konto und keinen
API-Schlüssel und kann nichts kaputt machen. Einen echten Agenten bindest du
danach an ([`onboarding.md`](onboarding.md) §6). Zeitplan: Hub ≤ 5 Minuten,
Handy erreicht den Hub ≤ 10, erste Nachricht ≤ 15 (Richtwerte, noch nicht
gemessen — EPIC-P57 T57.10).

Du brauchst: Node 22.18+, 24 oder 26+, git, npm, curl, ein Handy und
[Tailscale](https://tailscale.com) oder [NetBird](zugang-netbird.md) auf Rechner und Handy für den mobilen Zugriff.

Bezeichner wie `<…>` sind Platzhalter. Befehle in Blöcken mit `tutorial-step`
werden im Test gegen einen echten Hub ausgeführt; `tutorial-manual` sind
Schritte, die auf deinem Rechner oder Handy passieren.

## 1. Klonen und Wizard starten

```bash tutorial-manual
git clone <repo-url> AncientVoid && cd AncientVoid
./setup.sh --yes --adapter=dummy
```

Der Wizard prüft die Voraussetzungen, legt `hub.config.json` an, installiert,
baut die PWA, stellt ein **Device-Token** aus und startet den Hub. Er
schlägt laut fehl, wenn etwas fehlt; die Exit-Codes stehen in
[`referenz-wizard.md`](referenz-wizard.md). Im interaktiven Modus kannst du auch
die lokale Spracherkennung vormerken. Ein zweiter Lauf ist sicher.

**Kopiere das angezeigte Token jetzt** — es wird nur einmal gezeigt (der Hub
speichert nur einen Hash). Verloren? `hubctl token revoke` und neu ausstellen
([Token-Rollen](security.md)).

Erwartetes Ende der Ausgabe: `bereit: http://127.0.0.1:7373 (GET /api/ready = 200)`.

## 2. Prüfen, dass der Hub läuft

```bash tutorial-step
curl -sf "$ANCIENTVOID_URL/api/ready"
node apps/hubctl/src/cli.ts adapters
# erwartet: dummy
```

Siehst du `dummy` in der Liste, ist der Übungsagent angebunden. Siehst du
nichts, hilft [`referenz-wizard.md`](referenz-wizard.md) (Exit-Code) oder der
Skill `setup-wizard`.

## 3. Projekt-Wurzeln eintragen

Sessions laufen in deinen Repos. Am einfachsten beim Wizard:

```bash tutorial-manual
./setup.sh --projects=/home/du/repos
```

(das Flag trägt `projectRoots` in `hub.config.json` ein — Ordner, dessen
**direkte Unterordner** deine Git-Repos sind, Tiefe 1). Ohne das Flag bleibt
die Projektliste leer und der Erststart hängt an dieser Stelle
([BUG-0153](../bugs/bug-0153-erstinstallation-ohne-projektwurzeln.md)).

Alternativ von Hand: Öffne `hub.config.json` im Repo (Felder:
[`referenz-config.md`](referenz-config.md)):

```json
"projectRoots": ["/home/du/repos"]
```

Der Hub liest die Config beim Start — einmal neu starten (beide Befehle,
siehe auch [`howto-provider-wechseln.md`](howto-provider-wechseln.md)):

```bash tutorial-manual
scripts/hub.sh stop && scripts/hub.sh start
```

**Erwartet:** der Hub meldet sich mit `bereit` bzw. `GET /api/ready = 200`.
Danach findest du in „Neue Session“ dein Repo als Projekt.

## 4. Am Rechner anmelden und eine Session starten

Öffne `http://127.0.0.1:7373`, trage unter **Device-Token** dein Token ein und
tippe **Verbinden**. Die Übersicht zeigt den Einstieg für den Erststart. Tippe
auf **Probe-Session (dummy)** — oder in der Leiste auf **Neue Session** (am Rechner
links, am Handy unten in der Mitte als „＋“; es öffnet sich ein Fenster), wähle
den Adapter `dummy` und dein Projekt und tippe **Starten**. Die Session
startet auf dem aktuellen `origin/main` und erscheint in der Übersicht; sie
füllt sich mit Ereignissen.

```bash tutorial-step
node apps/hubctl/src/cli.ts sessions
# erwartet: dummy
```

## 5. Handy erreicht den Hub

Nutzt du NetBird, öffne die [eingerichtete HTTPS-Adresse](zugang-netbird.md)
im NetBird-Netz und gehe zu Schritt 6. Für ein bereits gekoppeltes Gerät
bleib bei derselben Adresse. Der Wechsel zu einer anderen Adresse kann eine
neue Kopplung erfordern.

### Über Tailscale

Der Hub lauscht nur lokal; fürs Handy gibt es **keinen** offenen Port, sondern
`tailscale serve` (Ende-zu-Ende im privaten Tailnet).

```bash tutorial-manual
scripts/setup-tailscale-serve.sh 7373
```

Das Skript druckt `https://<rechnername>.<tailnet>.ts.net`. Öffne diese
Adresse im Handy-Browser (das Handy muss im selben Tailnet angemeldet sein).

## 6. Handy koppeln

Das Gerät braucht ein **eigenes** Token, damit du es einzeln widerrufen kannst:

```bash tutorial-manual
node apps/hubctl/src/cli.ts token issue handy --db data/hub.db
```

Bringe das Token auf einem selbst gewählten sicheren Weg aufs Handy
(Passwortmanager, „an mich selbst senden“) und gib es im Handy-Browser unter
**Device-Token** ein, dann **Verbinden**. Hänge es **nie** an eine URL
(Browserverlauf). Warum es hier kein Scannen/Koppeln per Code gibt:
[ADR-0073](adr/0073-handy-kopplung.md).

Bei der Anmeldung wählst du auch das **Bedienprofil**. Ein neues Gerät startet mit „Chat & Recherche“: In der
Sitzung steht der Chat vorn, weitere Werkzeuge liegen unter **Mehr**. Du kannst das Profil jederzeit in
den Einstellungen ändern.

## 7. Den Agenten vom Handy steuern

Öffne auf dem Handy die `dummy`-Session. Der Übungsagent erzählt kurz
los und beruhigt sich dann von selbst. Schreibe im Eingabefeld eine
Nachricht und tippe **Weiter** — während er erzählt, heißt der Knopf
**Vormerken** und deine Nachricht wartet, bis der Zug endet. Gesendet
erscheint sie im Verlauf — du hast den Agenten vom Handy aus gesteuert.
Mit **Stop** beendest du den Lauf.

Geschafft. Der Übungsagent verlangt keine Freigaben; das siehst du erst mit
einem echten Agenten (Schritt „Weiter“).

### Was die Chat-Fläche dabei zeigt

- **Weiterfragen**: Unter einer fertigen Antwort stehen drei Vorschläge, so formuliert,
  wie du sie selbst schreiben würdest. Ein Tipfen sendet den Vorschlag; ein schon
  getippter Text bleibt in der Eingabe stehen. Passt zu einer Antwort nichts, bleiben die
  Knöpfe weg — es gibt sie nicht als Lückenfüller.
- **Verlauf und Ablage**: Die Leiste links zeigt deine Gespräche dieses Arbeitsplatzes.
  Abgelegte Gespräche stehen darunter eingeklappt („Abgelegte Gespräche · 3“) — auch sie
  kannst du von dort löschen. Am ✕ einer Zeile fragt die Fläche nach; erst das zweite
  Tipfen löscht.
- **Mikrofon**: Beim Senden endet die Aufnahme. Kommt die Erkennung zu spät, wandert der
  Satz mit einem Hinweis zurück in die Eingabe und wird **nie** von selbst abgeschickt.
  Ein ✕ am Mikrofon-Knopf bricht die Aufnahme ab, ohne etwas zu senden.

**Zurück auf dem Handy.** Der Zurück-Knopf der Browser-Leiste oder die
Handy-Wischgeste führt über die Seiten zurück, die du wirklich besucht
hast: aus einer Sitzung zurück in die Übersicht, von dort zurück auf die
Seite davor. Die Übersicht steht sofort — die eigenen Sitzungen kommen
zuerst, die Sitzungen anderer Rechner des Verbunds einen Moment später,
weil der Hub dafür jeden Partner befragen muss. (Am 01.12.2026 geprüft:
`history.length` wächst beim Öffnen einer Sitzung um eins,
`history.back()` landet auf der Übersicht;
VCS-Kürzel nur wenn Forge/Repo greifbar.)

## Weiter

- **Echten Agenten anbinden** (claude, codex, opencode, …): [`onboarding.md`](onboarding.md) §6,
  Adapter-Status in der README-Matrix.
- **Freigaben** (der Agent will etwas schreiben, du entscheidest vom Handy):
  erscheinen unter „Du bist dran“ in der Übersicht.
- **Eigene Web-App oder Obsidian einbinden:** [`apps-einrichten.md`](apps-einrichten.md).
- **Passwörter und Schlüssel:** nie in den Chat. Bei eingerichtetem
  [Vermittler](zugaenge-vermittler.md) öffnet „Zugang anlegen“ das separate
  Formular im Dialog der App. Ohne Vermittler trägst du sie am Rechner in die
  Zugangsdatei ein; ihr Pfad steht unter Einstellungen → „Zugänge“
  ([`configuration.md`](configuration.md), Abschnitt „Zugangsdatei“).
- **Alle Befehle und Felder nachschlagen:** [`referenz-hubctl.md`](referenz-hubctl.md),
  [`referenz-config.md`](referenz-config.md).
- **Brauche ich VoidWarden?** Das ist ein optionales Zusatzgerät (altes
  Handy/Tablet als Kiosk mit Touch-Freigaben und Sprachausgabe, oder ein
  ESP32-Board nur als Statusanzeige). Du brauchst es nicht, um Agenten zu
  steuern. Wenn du es willst: README-Abschnitt „Zusammenspiel mit VoidWarden“.
