# 0185: Ein Gespräch hat einen Kopf mit einer Zeile, der Rest öffnet sich auf einen Tipp

- **Status:** angenommen — Entscheid des Nutzers am 29.12.2026 nach Ansicht auf dem Testhub
- **Date:** 2026-12-29
- **Evidence:** [P0062](../../sim/P0062-kopf-und-eingabe-der-session.md), Entwurf [2026-12-29_sessionkopf](../mockups/2026-12-29_sessionkopf/DESIGN.md)
- **Löst ab:** die Lauf-Leiste und ihre Handy-Zeile (Nutzerwunsch 30.11.2026), die Kontextleiste aus EPIC-P20 T20.5, das Menü „⋮“ und den Knopf „Steuern“ (EPIC-P43 T43.4/T43.5) sowie die stehende Zeile der To-do-Liste im Chat (ADR-0180)
- **Ergänzt:** [ADR-0174](0174-arbeitsplan-der-session-faltet-der-hub-aus.md), [ADR-0181](0181-der-hub-haelt-die-to-do-liste-ehrlich.md), [ADR-0085](0085-zustellung-waehlen-und-vorgemerktes-editieren.md)

## Anlass

Über dem Gespräch standen bis zu neun Zeilen: Titel, Ursprung, Projekt, Harness, Rechner, Zustand, Nebenläufe, Reiter,
Lauf-Leiste, Plan und Messwerte. Am Handy blieb dem Gespräch weniger als die Hälfte der Höhe, und nichts davon war als das
Wichtige zu erkennen.

## Entscheidung

1. **Eine Zeile.** Sie zeigt Zustand, Fortschritt, Titel, was gerade geschieht und die Ansichten. Ein Ring trägt Zustand,
   Anteil und die nächste Handlung (anhalten, weitermachen, Anfrage ansehen).
2. **Knappes meldet sich, der Rest schweigt.** Kontext ab 70 %, Kontingent ab 90 % Verbrauch stehen in der Zeile. Alle
   Messwerte stehen im aufgeklappten Kopf, im Bericht weiter vollständig.
3. **Ein Tipp auf den Titel öffnet alles Weitere:** Aufgaben, „Auf einen Blick“, Notiz, Sitzungsdetails und die Aktionen als
   eine Leiste. Es gibt kein zweites Menü.
4. **Derselbe Kopf im einfachen Chat,** beschränkt auf das, was Menschen ohne Technikbezug brauchen: Stand, Aufgaben, neue
   Unterhaltung. Harness, Modell, Tokens und Projekt erscheinen dort nicht.
5. **Die Eingabe ist eine Fläche.** Text, Werkzeuge, Zustellung und Senden liegen in einer Karte. Die Zustellung ist ein
   Schalter mit zwei Plätzen („am Zugende“, „lenken“); Vorgabe und Bedeutung aus ADR-0085 bleiben.

`HeadBar` kennt weder Session noch Chat; beide Seiten geben ihm fertige Teile. Der Chat bekommt ihn über seinen Rahmen
(`ChatHeadPort`), nicht über einen Import.

## Folgen

- Harness, Modell und Rechner sind in der Session einen Tipp entfernt statt immer sichtbar.
- Die Schätzung des Hubs erscheint erst, wenn sie Daten hat; „zu wenig Läufe“ steht nicht mehr im Kopf.
- Browser-Tests öffnen den Kopf über `openHead` und die Ansichten über `viewBar` (`e2e/support/fixtures.ts`).
- Offen: Der Abstand zur Messung am echten Handy; geprüft ist die Ansicht in Chromium bei 360, 390, 412 und 1500 px.
