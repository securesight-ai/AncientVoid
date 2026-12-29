---
id: P0052
title: Chat-Knöpfe am PC als verschwunden gemeldet; Vermutung: am Gerät gespeicherter Zustand oder ein fehlgeschlagener Profil-Abruf
status: open
area: pwa
opened: 2026-12-29
updated: 2026-12-29
models: [glm-5.4]
adr: []
skills: []
superseded_by:
---

# P0052: Chat-Knöpfe am PC als verschwunden gemeldet; Vermutung: am Gerät gespeicherter Zustand oder ein fehlgeschlagener Profil-Abruf

**Suspected cause:** In frischen Profilen zeigen Live-Stand und main alle Chat-Knöpfe. Offen sind zwei Wege, die nur am betroffenen Gerät auftreten: ein gespeicherter Zustand (so wie bei P0045) oder ein einmal fehlgeschlagener Abruf von `/api/chat/profile`. `createChatProfileClient.profile()` machte aus jedem Fehler `null` (= kein Chat); die Kopfzeile lud nur bei einem Wechsel von `ready`, die Kachel nur beim Einhängen.

V1 bis V4 sind **nachgetragen**: Die Erwartungen standen vor den Messungen nicht in dieser Akte. Ab V5 stehen sie vorher hier.

## Attempts

- V1 2026-12-29
  - **Context:** Live-Stand `e998acfbd` (seit 01:01), vorheriger Stand `07181401e`, Playwright Chromium, Desktop 1280×720 und 1920×1080, frisches Profil, Chat-Profil `enabled:true`
  - **Change:** Keine; Mess-Spec zu den drei Chat-Knöpfen (Kopfzeile der Übersicht, Kachel-Kopf, Seitenleiste): Fläche, `elementFromPoint`, versteckender Vorfahre
  - **Why:** Meldung „am PC nicht mehr zu sehen, vorhin ging es noch“
  - **Hypothesis:** Der Live-Stand hat gegenüber `07181401e` einen der Knöpfe verloren
  - **Expected:** Am Live-Stand fehlt mindestens ein Knopf, am vorherigen Stand sind alle drei da
  - **Result:** Am Live-Stand sind alle drei da und treffen sich selbst: Kopfzeile 38×30 px, Kachel 38×34 px, Seitenleiste 55×44 px, an beiden Breiten. Minimierte Seitenleiste: nur noch „Sidebar ausklappen“ und „Sidebar konfigurieren“ sichtbar (2 von 15), also Einklappen aller Einträge, kein Chat-Fall. Am Stand `07181401e` wurde nur das Bild der Sitzung angesehen: Blase da.
  - **Decision:** rejected
  - **Evidence:** Protokolle `/tmp/chat-icon-pc/icon-e998.raw`, nicht im Repo

- V2 2026-12-29
  - **Context:** wie V1; dazu 1896×1030 und dunkles Design
  - **Change:** Keine; zweiter Bildschirm unter `/?desk=2#/sessions/<id>` im zweiten Fenster desselben Profils, Icon-Kontrast im dunklen Design, Chat-Fläche `#/chat`
  - **Why:** Der Nutzer hat zwei Fenster: „AncientVoid“ und „Bildschirm 2 · AncientVoid“; das zweite liegt auf einer ausgeblendeten Arbeitsfläche
  - **Hypothesis:** Im Bildschirm-2-Fenster fehlt die Blase
  - **Expected:** Im Bildschirm-2-Fenster 0 sichtbare Blasen im Kachel-Kopf
  - **Result:** Bildschirm 2 und Hauptfenster gleich: je 1 Blase im Kachel-Kopf, sichtbar, an beiden Breiten. Dunkles Design: 25 Icon-Knöpfe in Kopfzeile, Seitenleiste und Chat-Fläche, alle mit Kontrast ab 6,16; nur „Senden“ (inaktiv, leerer Eingang) mit 1,02.
  - **Decision:** rejected
  - **Evidence:** Protokolle `/tmp/chat-icon-pc/desk-e998.raw`, `/tmp/chat-icon-pc/dunkel-e998.txt`, nicht im Repo

- V3 2026-12-29
  - **Context:** Hub-Journal `ancientvoid-hub`, 01:00:56 bis 09:33 Uhr
  - **Change:** Keine; Antworten auf `/api/chat/profile` je Gerät ausgezählt
  - **Why:** Ein fehlgeschlagener Abruf wäre im Journal sichtbar
  - **Hypothesis:** Der PC hat beim Profil-Abruf eine Fehlerantwort bekommen
  - **Expected:** Mindestens eine Antwort ≥ 400 oder eine Antwort ohne Abschluss an `127.0.0.1` um die Meldung
  - **Result:** 45 Antworten mit 200, zwei mit 401 (02:34:01, 02:46:10, beide `127.0.0.1`). Beide 401 sind eigene Prüfaufrufe ohne Anmeldung; der zweite steht in derselben Sekunde wie der eigene Abruf von `/sw.js`. Das Journal führt keinen User-Agent. Zwischen 02:02:45 und 09:39 erreichte kein Profil-Abruf von `127.0.0.1` den Hub.
  - **Decision:** rejected — für Abrufe, die den Hub erreichen. Ein im Browser gescheiterter Abruf steht nicht im Journal.
  - **Evidence:** `journalctl --user -u ancientvoid-hub`, verknüpft über `reqId`

- V4 2026-12-29
  - **Context:** Echtes Fenster „AncientVoid“ des Nutzers, 3406×1390 px, Live-Stand `e998acfbd`
  - **Change:** Keine; Bildschirmaufnahme mit `grim`
  - **Why:** Frische Profile zeigen nicht, was am Gerät gespeichert ist
  - **Hypothesis:** Im echten Fenster fehlen die Knöpfe jetzt
  - **Expected:** Mindestens eine der vier Stellen ohne Blase
  - **Result:** 09:44 Uhr sind alle da: Kopfzeile neben „AncientVoid“, drei Sitzungs-Karten, Seitenleiste unten. Das Fenster „Bildschirm 2“ ist nicht aufgenommen.
  - **Decision:** rejected
  - **Evidence:** `output/chat-knoepfe-pc-0944.png` in der Session, nicht im Repo

- V5 2026-12-29
  - **Context:** main `c88dee62d` (gegenüber dem Live-Stand nur `wire-chat.ts` und `wire-frame.ts` geändert), Playwright Chromium, Desktop 1280×720 und 1896×1030, frisches Profil
  - **Change:** Keine; Mess-Spec mit weiteren Klicks auf `.session-open` und danach Projektansicht
  - **Why:** Das echte Fenster zeigt drei Kacheln und ein Seitenpanel; bislang war nur eine Kachel gemessen
  - **Hypothesis:** Ab einer Kachelbreite blendet das CSS die Blase im Kachel-Kopf aus
  - **Expected:** In jeder Kachel genau 1 Blase, sichtbar und trifft sich selbst, bei 1 bis 4 Kacheln und beiden Breiten
  - **Result:** Nur teilweise geprüft: Die weiteren Klicks legten keine zweite Kachel an, es blieb bei einer. Gemessen: Kopfbreite 1198, 950, 734 und 334 px, jeweils 1 Blase mit 38×34 px, die sich selbst trifft.
  - **Decision:** rejected für die gemessenen Breiten; mehrere Kacheln nebeneinander offen
  - **Evidence:** Protokoll `/tmp/chat-icon-pc/main-v5-v6.raw`, nicht im Repo

- V6 2026-12-29
  - **Context:** wie V5
  - **Change:** Keine; `GET /api/chat/profile` in der Mess-Spec blockiert, danach freigegeben
  - **Why:** `profile()` meldet bei jedem Fehler „kein Chat“; nichts lädt erneut
  - **Hypothesis:** Ein einziger fehlgeschlagener Profil-Abruf lässt alle drei Knöpfe verschwinden, und sie kommen ohne Neuladen nicht zurück
  - **Expected:** Mit blockiertem Abruf 0 von 3 Knöpfen sichtbar. Nach Freigabe und Wechsel zwischen Übersicht und Sitzung: Kachel 1, Kopfzeile 0, Seitenleiste 0. Nach Neuladen 3.
  - **Result:** 1 fehlgeschlagener Abruf, Blase in der Kachel weg. Kopfzeile und Seitenleiste blieben da: Der Aufruf war nur ein Adresswechsel in der laufenden Seite, ihr Abruf lag vorher. Nach Freigabe und Wechsel kein neuer Abruf, Kachel weiter ohne Blase. Nach Neuladen alle da, 2 Antworten mit 200.
  - **Decision:** Messaufbau unvollständig, durch V7 ersetzt
  - **Evidence:** Protokoll `/tmp/chat-icon-pc/main-v6b.raw`, nicht im Repo

- V7 2026-12-29
  - **Context:** wie V6
  - **Change:** Keine; `GET /api/chat/profile` blockiert und die Seite **neu geladen** (in V6 war es nur ein Adresswechsel in der laufenden Seite)
  - **Why:** V6 hat nur die Kachel beim Start erwischt; Kopfzeile und Seitenleiste kamen aus dem vorherigen, erfolgreichen Lauf derselben Seite
  - **Hypothesis:** wie V6
  - **Expected:** Start mit blockiertem Abruf: 0 von 3 Knöpfen, Netz 2 Fehler. Nach Freigabe, Wechsel zwischen Übersicht und Sitzung und gemeldetem Fokus: weiter 0 von 3, kein neuer Abruf. Nach Neuladen 3 von 3, Netz 2 Antworten mit 200.
  - **Result:** Wie erwartet: Start 0 von 3, Netz 2 Fehler. Nach Freigabe, Wechsel und gemeldetem Fokus, Sichtbarkeit und Netz weiter 0 von 3, kein Abruf. Nach Neuladen 3 von 3, Netz 2 Antworten mit 200.
  - **Decision:** adopted — der Weg ist belegt und als BUG-0515 aktenkundig. Ob er die Meldung am PC war, bleibt offen.
  - **Evidence:** Protokoll `/tmp/chat-icon-pc/main-v7.raw`, nicht im Repo

- V8 2026-12-29
  - **Context:** wie V7
  - **Change:** `profile()` wirft bei Netz, 401 und 5xx, `null` nur bei 404 und 501. Neuer Hook `useChatStatus` für Kopfzeile, Seitenleiste und Kachel: „unbekannt“ statt „aus“, einmal Wiederholung nach 2 s, sonst bei Fokus, Sichtbarkeit und Netz. Die Fläche behält „kein Chat“.
  - **Why:** V7
  - **Hypothesis:** Trennt ein gescheiterter Abruf von „kein Chat“, kommen die Einstiege von selbst zurück.
  - **Expected (before the test):** Vorher 3 neue Unit-Fälle rot, nachher alle 13 grün. Die neue E2E-Falle in `chat-fenster.spec.ts` zeigt nach Freigabe und Fokus alle drei Einstiege ohne Neuladen.
  - **Result:** Wie erwartet. Unit vor dem Fix 3 von 13 rot, danach 13 von 13; die Ordner `apps/pwa/test/app` und `apps/pwa/test/features/chat` mit 454 von 454 grün. E2E `chat-fenster.spec.ts` 3 von 3, darunter der neue Fall. Lint, Typecheck, PWA-Bau und `check:*` grün.
  - **Decision:** adopted — der Weg ist behoben. Die Meldung am Gerät bleibt offen.
  - **Evidence:** `apps/pwa/test/app/chat-surface.test.ts`, `apps/pwa/test/features/chat/start.test.ts`, `e2e/specs/chat-fenster.spec.ts`, `bugs/bug-0515-chat-einstiege-fehlen-bis-neuladen.md`

- V9 2026-12-29
  - **Context:** Hub-Journal `ancientvoid-hub`, 01:00:56 bis 10:00 Uhr; Dienstarbeit `sw.js` am Live-Stand `e998acfbd`
  - **Change:** Keine; Seitenstarts des PC über `/api/vault/state` und seine Anfragen je Minute gezählt, `networkFirstApi` gelesen
  - **Why:** V7 ist behoben, aber ob der Weg die Meldung war, steht offen
  - **Hypothesis:** Der Weg aus V7 ist am PC um die Meldung aufgetreten
  - **Expected (before the test):** Ein Seitenstart des PC ohne folgende Antwort auf `/api/chat/profile`, oder eine Lücke im Takt seiner Anfragen (kein Netz), um 02:33 Uhr
  - **Result:** Weder noch. Am PC gab es seit dem Neustart zwei Seitenstarts (01:41:33 Bildschirm 2, 01:55:53). Jeder Profil-Abruf des PC, der den Hub erreichte, hatte 200; der letzte war um 02:02:45. Zwischen 02:00 und 02:40 fragte der PC ohne Lücke (565 bis 867 Anfragen je Minute). Der Dienstarbeit antwortet auf `/api/chat/profile` ohne Netz mit 503, weil die Adresse nicht einlagerbar ist — dieser Fall ist seit V8 behoben, trat um die Meldung aber nicht ein.
  - **Decision:** rejected — BUG-0515 war nicht die Meldung. Offen bleibt, welches Fenster der Nutzer meinte.
  - **Evidence:** `journalctl --user -u ancientvoid-hub`, `sw.js` (`networkFirstApi`, `CACHEABLE_API_PATTERNS`)

- V10 2026-12-29
  - **Context:** Live-Stand `e998acfbd`, Playwright Chromium, 1896×1030 (Größe von „Bildschirm 2“) und 3406×1390 (Größe des Hauptfensters), frisches Profil
  - **Change:** Keine; Kacheln mit Strg+Klick auf `.session-open` anlegen — V5 klickte ohne Strg und ersetzte die Kachel jedes Mal
  - **Why:** V5 blieb bei einer Kachel; das echte Fenster zeigt mehrere nebeneinander
  - **Hypothesis:** Ab einer Zahl nebeneinander liegender Kacheln wandert der Chat-Reiter in „Mehr“ oder die Blase verschwindet
  - **Expected (before the test):** Die Kachelzahl notieren, ab der in einer Kachel die Blase oder der Chat-Reiter fehlt
  - **Result:** Bis 4 Kacheln fehlt an beiden Breiten nichts: Kopfbreiten 546 bis 1616 px, in jeder Kachel die Blase sichtbar und freigegeben und alle sechs Reiter (Chat, Änderungen, Git, Suche, Befehle, Mehr). Der fünfte Klick lief zweimal in die Frist; schmaler als 546 px ist nicht gemessen.
  - **Decision:** rejected für 1 bis 4 Kacheln; darunter offen
  - **Evidence:** Protokoll `/tmp/chat-icon-pc/reihe.txt`, nicht im Repo

## Abhilfe

Seite neu laden, dann sind die Einstiege wieder da. Offen: In welchem Fenster sie fehlten. Das Fenster „Bildschirm 2 · AncientVoid“ liegt auf einer ausgeblendeten Arbeitsfläche und ist nicht aufgenommen.
