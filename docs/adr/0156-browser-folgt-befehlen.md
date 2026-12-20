# ADR-0156 — Browser-Arbeitsplatz folgt den Befehlen der Session

Status: vorgeschlagen (EPIC-P119 T119.6, 20.12.2026; Abnahme ist das Menschen-Gate am Epic-Ende) · Bezug: [EPIC-P119](../../epics/EPIC-P119-session-oberflaeche-platz-reiter-browser.md) §3.6, ADR-0059 (Zielkontrolle), ADR-0146 (Feature-Schichten), PRD §8.5.

## Kontext

ADR-0059 erlaubt dem Browser-Arbeitsplatz von selbst nur `http://127.0.0.1:<Port>` eines **laufenden registrierten Workspace-Services**. Ein Frontend, das jemand über die Befehle der Session startet (`npm run dev`, Vite, ein Makefile-Ziel), ist kein Workspace-Service. Bisher öffnete man den Arbeitsplatz über „Mehr“ → „Browser“ und tippte die Adresse. Der Nutzerauftrag vom 19.12.2026 nimmt den Menüeintrag weg: der Browser gehört zu dem Befehl, der den Dienst startet.

Ohne Erweiterung der Zielkontrolle würde das automatische Öffnen an der Origin-Prüfung scheitern. Mit einer zu weiten Erweiterung könnte eine fremde Adresse in der Befehlsausgabe den Arbeitsplatz öffnen.

## Entscheidung

1. **Zusätzliche erlaubte Ports.** Solange ein Befehl der Session den Status `running` trägt, liest der Browser-Dienst dessen Ausgabe. Jede Loopback-URL mit Port (`127.0.0.1`, `0.0.0.0`, `localhost`, `[::1]`) liefert den Port; der Arbeitsplatz erlaubt danach `http://127.0.0.1:<Port>` — dieselbe Normalform wie bei Workspace-Services. DNS-Namen bleiben unvertraut: `localhost` in der Ausgabe öffnet den Port, die Navigation selbst geht auf `127.0.0.1` (ADR-0059 §3).
2. **Was nicht zählt.** Eine Adresse, die nur im Pfad einer fremden URL steht, zählt nicht. Der eigene Port des Hubs zählt nie. Ein beendeter Befehl meldet nichts mehr; der Port fällt aus der Freigabe, sobald kein laufender Befehl und kein Workspace-Service ihn mehr nennt. Config-Origins (`browserOrigins`) bleiben unverändert.
3. **Bindung.** Die Code-Routen halten den `ActionRunner` im Speicher (kein Event, keine neue State-Quelle, K7 unberührt). Die Composition reicht `followActions` an den Browser-Dienst; ein abgeschalteter Browser bekommt die Sicht nicht. Features importieren einander nicht.
4. **PWA.** Die Ansicht „Befehle“ öffnet den Arbeitsplatz genau einmal je Befehlslauf, sobald die Ausgabe eine solche Adresse trägt, und nie, solange das Antwortfeld einen Entwurf trägt. „Im Browser öffnen“ bleibt der bewusste Weg. Sessions eines anderen Rechners haben weder Knopf noch automatisches Öffnen.
5. **Erreichbarkeit ohne Menü.** Der Eintrag „Browser“ unter „Mehr“ entfällt. Die bestehende Adresse `#/sessions/<id>/browser` öffnet den Arbeitsplatz (Kachel bzw. Layer), damit P39-Wege und ⧉ weitergehen. Fensterkarte und Schließen-nimmt-Suffix-zurück bleiben T119.7.

## Folgen

- Die Zielkontrolle bleibt fail-closed: unbekannte Origins, Hub-URL, fremde Hosts und Zugangsdaten in URLs fallen weiter durch `checkUrl`.
- Ein Befehl, der `http://127.0.0.1:<Hub-Port>` ausgibt, öffnet den Hub nicht.
- Tests: `apps/hub/test/features/browser/announced-ports.test.ts`, `apps/pwa/test/features/code/loopback.test.ts`, E2E mit einem Stand-in-Befehl.
