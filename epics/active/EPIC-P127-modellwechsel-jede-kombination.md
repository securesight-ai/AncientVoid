# EPIC-P127 — Modellwechsel in jeder Kombination: jeder Adapter, jedes Modell, aus der App

**Status:** geplant 2026-12-26 · **Phase:** P127 · **Dauer:** unbekannt (nicht geschätzt; T127.1 klärt den Umfang) · **Tracker:** [#2142](https://github.com/securesight-ai/AncientVoid/issues/2142)
**Abhängigkeit:** [P117](EPIC-P117-multi-modell-sessions.md) (Modellwechsel je Session und je Zug),
[P122](EPIC-P122-modell-katalog-und-effort.md) (Katalog und Stufe). Den Zustand des Pools in der
App plant [P118](EPIC-P118-lokale-modelle-zustand.md); dieses Epic ersetzt es nicht.

Startcheck für die Planung (26.12.2026): Basis `main cd1a36c72`. Die Abbrüche lokaler Modelle
sind ein eigener Strang und dort bearbeitet (BUG-0476, BUG-0477).

## 1. Ziel

Auftrag des Nutzers (26.12.2026): „Das muss in jeder Kombination sauber funktionieren und alles
komplett über AncientVoid wechselbar sein.“ Ich wähle in der App für eine laufende Session ein
anderes Modell — auch ein lokales vom Evo — und der nächste Zug läuft damit. Wo ein Werkzeug das
nicht kann, sagt die App es mit einem Satz und bietet den Weg, der geht.

## 2. Scope

| In | Out |
|---|---|
| Wechsel nach dem Start für die Adapter, die ihn heute ablehnen | Wechsel mitten in einem laufenden Zug (wie P117) |
| Lokale Modelle (`av-evo`) in jedem Adapter, dessen Werkzeug einen eigenen Anbieter annimmt | Werkzeuge, die nur die Modelle ihres Anbieters kennen |
| Ein Satz und ein Weg (Übergabe), wo beides nicht geht | Empfehlung oder Automatik der Modellwahl (P102) |

## 3. Design-Details

### Stand heute (`main cd1a36c72`)

| Adapter | Wechsel nach dem Start | lokale Modelle (`av-evo`) |
|---|---|---|
| pi | ja | ja (`scripts/evo/pi.mjs`) |
| opencode | ja | ja (`scripts/evo/opencode.mjs`) |
| claude | ja | nein |
| acp (omp, dsh, maki, eigene) | ja, außer ohne Modellwahl (copilot über ACP) | kein `av-evo`-Eintrag |
| hermes | nein (`modelSwitch: false`) | ja, über seine eigene Konfiguration |
| codex, cursor, aider, copilot | nein | nein |

`modelSwitch` ist die Fähigkeit aus dem Adapter-Vertrag
(`packages/contracts/src/harness/adapter.ts`); die PWA zeigt die Auswahl nur, wenn sie gesetzt
ist. „Nein“ in der rechten Spalte heißt: Es ist kein Weg eingerichtet — ob das Werkzeug einen
eigenen Anbieter annimmt, ist ungeprüft (T127.1).

### Regeln

1. **Erst messen, dann zusagen.** `modelSwitch: true` nur mit einem Test, der den Wechsel am
   gesendeten Aufruf belegt.
2. **Keine stille Ersatzwahl.** Ein nicht verfügbares Modell wird gemeldet, nie ersetzt.
3. **Adapter bleiben getrennt.** Der Unterschied zwischen den Werkzeugen steckt im Adapter,
   nicht in Hub oder PWA.

## 4. Aufgaben

- [ ] **T127.1 Matrix belegen.** Je Adapter am installierten Werkzeug prüfen: Lässt sich das
  Modell beim Fortsetzen ändern? Nimmt es einen OpenAI-kompatiblen Anbieter an? Ergebnis je
  Zelle mit Beleg in diesem Epic. → AC-P127-1
- [ ] **T127.2 Wechsel nachrüsten** für codex, cursor, aider, hermes und copilot, soweit T127.1
  ihn belegt. Ein PR je Adapter. → AC-P127-2
- [ ] **T127.3 Lokale Modelle nachrüsten** für die Adapter, bei denen T127.1 einen Anbieterweg
  belegt. → AC-P127-3
- [ ] **T127.4 Wo es nicht geht:** ein Satz an der Auswahl und der Weg zur Übergabe mit
  vorgewähltem Modell. → AC-P127-4
- [ ] **T127.5 Nachweis am laufenden Hub** mit einem lokalen und einem Cloud-Modell je
  unterstütztem Adapter; Rest nach P000. → AC-P127-5

## 5. Acceptance Criteria

- **AC-P127-1:** Jede Zelle der Matrix trägt „ja“ oder „nein“ mit Beleg (Version und Aufruf).
- **AC-P127-2:** Wenn ein Adapter `modelSwitch` meldet, dann muss der nächste Zug nach dem
  Wechsel das neue Modell aufrufen (← PM127-1). Beweis: Adapter-Test.
- **AC-P127-3:** Wenn ein Adapter ein `av-evo`-Modell anbietet, dann muss ein Zug damit eine
  Antwort liefern (← PM127-2). Beweis: Lauf am Evo.
- **AC-P127-4:** Wenn ein Adapter nicht wechseln kann, dann muss die PWA den Grund nennen und
  die Übergabe anbieten. Beweis: Spec in `e2e/specs/`.
- **AC-P127-5:** Die Kombinationen aus T127.5 sind mit Ergebnis protokolliert.

- **AC-P127-6:** Wenn der Verlauf das Kontextfenster des Zielmodells übersteigt, dann muss die App vor dem Wechsel warnen oder den Verlauf verdichten (← PM127-3). Beweis durch einen Wechseltest mit einem kleineren Kontextfenster und Prüfung auf stillen Textverlust.

## 6. Premortem

1. **PM127-1 Anzeige wechselt, Aufruf nicht.** Die App zeigt das neue Modell, das Werkzeug ruft
   das alte. ⇒ Test am Aufruf, nicht an der Anzeige.
2. **PM127-2 Modell steht zur Wahl und antwortet nicht** (Werkzeug-Aufrufe, Kontextlänge,
   Vorlage). ⇒ Ein echter Zug je Kombination vor der Zusage.
3. **PM127-3 Verlauf passt nicht zum neuen Modell** (kleinerer Kontext). ⇒ Vor dem Wechsel
   warnen oder verdichten; nie still abschneiden.

## 7. Definition of Done

- [ ] `npm run gate` lokal grün; CI auf dem Abschluss-PR grün.
- [ ] Die Matrix ist vollständig belegt; Funktionsinventar und `docs/local-llm.md` nennen sie.
- [ ] Die Sichtprüfung am Gerät ist in P000 eingetragen (T000.80).
