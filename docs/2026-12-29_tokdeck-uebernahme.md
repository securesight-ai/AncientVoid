# Was AncientVoid aus tokdeck übernimmt

**Art:** bericht · Stand 29.12.2026, tokdeck `231e1f2`, AncientVoid `abd4e0a7c` · Empfehlung, noch
nicht vom Menschen bestätigt.

| Baustein in tokdeck | Empfehlung | Wann / warum |
|---|---|---|
| vLLM-Adapter | übernehmen | nach EPIC-P131 T131.2, als weiterer Adapter der Registry (ADR-0184) |
| Kontext-Druck (Prompt ÷ Fenster, gelb ab 75 %, rot ab 90 %) | übernehmen | nach T131.8, damit die Seite nicht doppelt umgebaut wird |
| `llm-meter` (Messproxy) | vorerst nicht | P131 misst für die Pool-Modelle im Stromweg (`stromzaehler.mjs`); erneut prüfen, wenn eine Engine außerhalb des Pools keine Einzelwerte liefert |
| Kostenvergleich mit Cloud-Preisen | nicht | beruht auf angenommenen Listenpreisen (ADR-0023) |
| GTK-Widget und eigene Web-Karte | nicht | AncientVoid hat die PWA; tokdeck bleibt Versuchsfeld |

**Vor jeder Code-Übernahme:** tokdeck hat keine Lizenzdatei. AncientVoid steht unter AGPL-3.0 mit
Kauflizenz ([ADR-0086](adr/0086-lizenz-agpl-mit-kauflizenz.md)); Kai muss den Beitrag entsprechend
einbringen. Strata, Halogen und llama.cpp gibt es bereits auf beiden Seiten.
