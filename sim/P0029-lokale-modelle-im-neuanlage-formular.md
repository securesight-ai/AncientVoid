---
id: P0029
title: Lokale Modelle im Neuanlage-Formular nicht waehlbar: der Grund des gescheiterten Evo-Starts geht verloren oder kommt ohne Ursache an
status: open
area: hub
opened: 2026-12-28
updated: 2026-12-28
models: [av-evo/halogen-qwen3.8-flash-next-uncensored-iq4xs, av-evo/gemma-4-12b]
adr: []
skills: []
superseded_by:
---

# P0029: Lokale Modelle im Neuanlage-Formular nicht waehlbar: der Grund des gescheiterten Evo-Starts geht verloren oder kommt ohne Ursache an

**Suspected cause:** Zwei Dinge. Der Weg zum Evo steht (alle drei Vermittler-Zugänge
scheitern mit `No route to host`) — Betrieb, kein Code. Und im Code war der Grund dafür
dreifach versteckt: Der Hub machte aus jeder Antwort der Brücke ohne Strom „Evo-Brücke oder
Modell nicht verfügbar“ (`POST /api/inference/evo`), die Brücke las die Fehlerausgabe des
Vermittlers nicht (`scripts/evo/bridge.mjs`, `stream()`), und nach dem Fehler stand die alte
Phase weiter unter dem Grund (`use-evo-warm.ts`).

## Attempts

Nachgetragen am 28.12.2026 aus dem Lauf — die Erwartungen standen vor den Messungen nur
im Kopf, nicht hier.

- V1 2026-12-28
  - **Context:** Hub `a2d1c36ac` (Node 26.13.1), Handy über Tailscale, Adapter pi; Hub-Log,
    Journal der Brücke, `av-zugang check`, `netbird status -d`.
  - **Change:** Nur lesen: Hub-Log ab 12:27 Uhr, Journal der Brücke, Zugänge und Mesh-Netz.
  - **Why:** „Lokale Modelle im neuen Session-Modal nicht mehr sauber auswählbar“, mit dem
    Satz „über den Vermittler nicht erreichbar (Zugänge … und den Pool-Dienst auf dem Evo
    prüfen)“ — zuerst den Auslöser finden, nicht die Meldung.
  - **Hypothesis:** Der Pool-Dienst oder Halogen auf dem Evo ist ausgefallen (das empfiehlt
    der Satz).
  - **Expected (before the test):** `av-zugang ssh evo` antwortet, der Pool-Dienst ist inaktiv.
  - **Result:** Weder noch. `av-zugang check` meldet alle drei Zugänge (`evo`,
    `evo-securesight`, `evo-qwen`) mit FAIL, ssh mit `No route to host`. Das Mesh-Netz führt
    den Evo seit 10:24 Uhr als „Idle“ ohne Handshake; 25 s Verbindungsversuche ändern daran
    nichts. Der Rechner antwortet im LAN (Ping 0,7 ms) und im zweiten Mesh (direkt). Im
    Hub-Log drei Vorwärm-Anfragen in zehn Sekunden: zweimal 503 (je 1,1 s), einmal 200 (2,3 s).
  - **Decision:** übernommen — der Ausfall ist Betrieb. Offen, siehe V4.
  - **Evidence:** `bugs/bug-0499-evo-grund-verloren-oder-ohne-ursache.md`, Abschnitt „Logs“.

- V2 2026-12-28
  - **Context:** E2E-Hub aus dem Zweig gegen die laufende Brücke (Wegwerf-Spec, Handy
    412 × 915); `curl` gegen die Brücke.
  - **Change:** Nur lesen: Modell des Pools und Halogen im Formular wählen, Text der
    Startanzeige messen.
  - **Why:** V1 — sehen, was im Formular für denselben Ausfall steht.
  - **Hypothesis:** Das Formular zeigt für alle Modelle denselben Satz.
  - **Expected (before the test):** zweimal derselbe Satz.
  - **Result:** Widerlegt. Pool-Modell: „Evo-Brücke oder Modell nicht verfügbar“ (503 des
    Hubs). Halogen: der Weg-Satz als Stromzeile (200), darunter weiter „Warte auf die
    Speicherprüfung“. Die Wahl bleibt im Feld, „Starten“ bleibt an. Die Brücke antwortet auf
    `POST /v1/warm` für Gemma 502 mit ihrem Satz — der Hub ersetzt ihn.
  - **Decision:** übernommen — drei Code-Stellen: Hub, Brücke, PWA.
  - **Evidence:** Journal der Brücke (`evo-bridge fehler` ohne Text), Hub-Log req-s0g.

- V3 2026-12-28
  - **Context:** `routes.test.ts`, `bridge.test.mjs`, `use-loaders.test.ts` (vitest),
    `modus-modell.spec.ts`, `custom-models.spec.ts` (Playwright, Handy und Desktop); Brücke
    aus dem Zweig am echten Vermittler auf freiem Anschluss.
  - **Change:** Test zuerst, dann drei Stellen: Der Hub reicht den Satz der Brücke durch
    (JSON ab „Evo: “), die Brücke liest die Fehlerausgabe und nennt die letzte Zeile im
    Journal und im Weg-Satz, der Fehler in `useEvoWarm` löscht die Phase.
  - **Why:** V2 — derselbe Ausfall, zwei Sätze, keiner mit Ursache; die alte Phase liest
    sich als „es geht weiter“.
  - **Hypothesis:** Liegt der Grund an diesen drei Stellen, sind die neuen Tests ohne Fix rot
    und mit Fix grün, und der Satz trägt die ssh-Zeile.
  - **Expected (before the test):** ohne Fix genau die drei neuen Unit-Tests rot (3 von 33),
    die zwei Evo-Fälle der E2E-Specs rot (`.evo-start .dim` 1 statt 0); mit Fix 33 von 33 und
    22 von 22 grün; der Satz der Brücke enthält „ssh: connect to host … No route to host“.
  - **Result:** Bestätigt. Ohne Fix 3 failed, 30 passed; beide Evo-Fälle der E2E-Specs rot
    (1 statt 0). Mit Fix 33 passed, 22 passed. Brücke am echten Vermittler: Gemma 502 und
    Qwen4 502 mit der ssh-Zeile im Satz, Halogen 200 mit derselben Zeile als Stromzeile,
    Journal `evo-bridge fehler ssh: connect to host … No route to host`.
  - **Decision:** übernommen (PR #1926, Akten BUG-0505 und BUG-0506). Der laufende
    Brückendienst nennt die Ursache erst nach `bash scripts/evo/install.sh`.
  - **Evidence:** PR #1926, Abschnitt „Test evidence“.

- V4 2026-12-28
  - **Context:** Hub-Rechner ohne Root (kein `sudo -n` für `systemctl`), Vermittler-Regeln
    zeigen auf den Namen im Mesh-Netz.
  - **Change:** Keine — der Weg steht: `sudo systemctl restart netbird` auf dem Hub-Rechner
    oder am Evo, oder die Regeln `evo` und `evo-securesight` auf den Namen im zweiten Mesh
    stellen (`sudo av-zugang-edit rules`).
  - **Why:** V1 — ohne Weg bleiben alle lokalen Modelle unbrauchbar, so deutlich die Meldung
    jetzt auch ist.
  - **Hypothesis:** Das Mesh-Netz wählt den Evo nach seinem erneuten Anmelden nicht mehr an
    („Idle“, kein Wahlversuch in 25 s); ein Neustart des Dienstes auf einer Seite stellt den
    Weg her.
  - **Expected (before the test):** `av-zugang check evo` meldet ok; `POST /v1/warm` für
    `gemma-4-12b` endet mit `{"ready":true}`.
  - **Result:** offen.
  - **Decision:** offen — braucht Root, liegt bei der Person.
  - **Evidence:** noch keins.

- V5 2026-12-28
  - **Context:** AncientVoid, lokaler Hub, EVO und CLI-Inventar.
  - **Change:** Leseprüfung über Vermittler, isolierte Wechseltests.
  - **Why:** Laufende Antworten beim Modellwechsel schützen.
  - **Hypothesis:** Netzpfad oder konkurrierende Wechsel unterbrechen Anfragen.
  - **Expected (before the test):** Erreichbarkeit unbekannt, keine Stopps während einer Antwort, UI meldet Warten und Fehler.
  - **Result:** Alle drei SSH-Wege OK. Pi und OpenCode listen sechs lokale Modelle. Gemma → Muse → Gemma am echten Pool und im Test-Hub mit vorgegebenem Pi-Katalog mobil und Desktop bereit. Echte Pi-Antworten in derselben Folge sowie OpenCode mit Gemma und Muse lieferten den Testmarker. In der Probe zwei Starts, zwei Bereitschaften, kein Dienstneustart. Die installierte Brücke war älter als der Repo-Stand. Kein Live-Rollout.
  - **Decision:** Bestehenden Netzpfad beibehalten. Die manuelle NetBird-Maßnahme aus V4 entfällt aktuell. Ein Geräte- und Lastnachweis für den geänderten Stand fehlt noch.
  - **Evidence:** Vermittler, systemd, Pi und OpenCode, temporäre Live-Spec am 28.12.2026.

- V6 2026-12-28
  - **Context:** Vitest mit Loom- und Halogen-Stellvertretern und Playwright Chromium, dieselbe Erwartung wie V5.
  - **Change:** Geteilten Worker erst nach letzter Antwort abbauen, Halogen gegen bereits begonnene Poolanfragen absichern, bei explizitem Belegtsignal begrenzt nachprüfen.
  - **Why:** Fehler einer Antwort und überlappende Starts können andere Sessions treffen.
  - **Hypothesis:** Eine fehlende Sperre und die sofortige Fehlerbereinigung umgehen die normale Belegungsprüfung.
  - **Expected (before the test):** Wie V5, kein Stopp während aktiver Antworten, Warten und Fehler sichtbar.
  - **Result:** Reproduziert. Ein belegter Testport 18343 verursachte zwei weitere Fehlschläge. Mit dynamischen Testports und Schutzmechanismen 73 Tests bestanden. Vorher kein automatisches Wiederholen. Erste mobile Aufnahme zeigte das Dock, nach Sichtbarkeitskorrektur den Modellstatus. 6 Browserfälle bestanden.
  - **Decision:** übernommen im Arbeitsbaum. Echtbetrieb mit aktuellem Pool und Brücke im Wartungsfenster nachprüfen.
  - **Evidence:** scripts/evo/{bridge,server,pool}.test.mjs, use-loaders.test.ts, session-client.test.ts, inference/routes.test.ts, custom-models.spec.ts, modus-modell.spec.ts.
