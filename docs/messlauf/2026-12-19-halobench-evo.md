# HaloBench auf dem EVO-X2 am 19. Dezember 2026

Abgleich mit dem Masterplan 2.0 vom 18. Dezember. Funktionsprobe für
P7 T7.5 und P15 T15.2 (K3, K7, K9), keine Leistungsabnahme. Stand
`c639750de`, [PR 1475](https://github.com/securesight-ai/AncientVoid/pull/1475).

## Was jetzt funktioniert

Der Hub nutzt die Kataloge der CLIs. In einer neuen Sitzung Pi oder
OpenCode wählen, im Modellfeld nach `av-evo/` suchen. Nach einem Wechsel
geht der nächste Prompt an das neue Modell. Bereits gestartete CLI-Prozesse
können noch den alten Katalog haben. Die Hub-Liste hat zehn Minuten Cache.
Bei Speicherknappheit bleibt die laufende Anfrage geschützt. Ein abgelehnter
Start wird als Fehler sichtbar. Die Wahl allein lädt keine Gewichte.

| Modell | Nachweis | Grenze |
|---|---|---|
| Qwen4 35B A3B UD-Q4_K_M | Beide Teile vorhanden. Nach Ende des separaten Testprozesses hat der Pool Qwen gestartet, Text und Werkzeugaufruf erhalten. | Text, 16K, CPU |
| Gemma 4 12B QAT UD-Q4_K_XL und Ministral 3 14B Q5_K_M | Zeitgleich angefordert. Beide Server geladen, beide lieferten lookup mit Berlin. Nach Leerlauf waren beide Listener weg. | Je ein Slot. Kein Nachweis für Dauerlast. |
| Muse Glimmer 1.5 30B Uncensored | [AtomicChat](https://huggingface.co/AtomicChat/Muse-Glimmer-1.5-30B-Uncensored-GGUF/tree/9404f0a7cfe2da1b79946fd72bbce2d03fbf6dc0) mit SHA-256 geprüft, Text und lookup erfolgreich. Pi, OpenCode und ACP listen die Modell-ID. | Q4_K_M, nur Text |
| NemoChonk Nano Preview UD-Q4_K_XL | Fehlenden zweiten Teil nachgeladen. Beide SHA-256 stimmen mit [Unsloth](https://huggingface.co/unsloth/NemoChonk-Nano-95B-A7B-Preview-GGUF/tree/230bd63684ec5070de38c6feecec8ce2767de429/UD-Q4_K_XL) überein. | 49,72 GiB allein für die Gewichte. Über dem Poollimit, kein Inferenztest. Originalmodell, keine Uncensored-Variante. |
| Halogen Qwen 3.8 Flash-Next IQ4_XS | Die Modellliste antwortet. Die Testanfragen liefen nach 60 s und nach 120 s (Streaming, beide Pool-Worker entladen) ohne Antwortdaten ins Zeitlimit. Später sieben erfolgreiche Streaming-Proben ohne Neustart. | Bestehender Container unverändert. Kein gesicherter Leistungswert. |
| Inkling 2 Small | BLOCKED | Siehe Speicherrechnung unten. |

Werkzeugprobe mit curl über die lokale Brücke, Temperatur 0, maximal 256
Ausgabetoken. Prompt „Call lookup with city Berlin now. Do not write a message.“
Ein Werkzeug `lookup` mit einem Pflichtfeld `city` vom Typ String. Erwartet
wurde ein parsebarer Tool Call, kein Zugriff auf eine echte Datenquelle.
Pi RPC wechselte in einer Sitzung von Muse auf Gemma und dann auf Qwen4.
Alle drei antworteten mit OK. Im Anschluss lief nur noch Qwen4 im Pool.
OpenCode ACP bestätigte die Wahl von Muse und dann Qwen4 per
`session/set_config_option`. Die Tests prüfen den Textpfad, keine Bilder.
Der Mobiltest verwendet CLI-Attrappen hinter einem echten Test-Hub.
Er prüft den Modellwert vor und nach dem Neuladen und die Fortsetzung der
Sitzung im nächsten Zug. Die realen CLI-Proben sind davon getrennt.

## Halogen-Kurzprobe

Am 19. Dezember gegen 18:52 Uhr MEZ auf dem EVO-X2 mit Python urllib
über die vom Vermittler gemeldete URL für evo-qwen und
`POST /v1/chat/completions`. Modell `halogen-qwen3.8-flash-next-uncensored-iq4xs`,
ein User-Turn „Reply only OK“, Temperatur 0, stream true, max_tokens 64.
Gemessen mit time.monotonic vom Aufruf bis zum ersten nicht leeren
content-Delta beziehungsweise Ende des Streams. Der Prompt blieb gleich,
Cache-Effekte sind möglich.

| Lauf | Erstes sichtbares Delta (ms) | Ende (ms) |
|---|---:|---:|
| Warmup 1 | 978 | 978 |
| Warmup 2 | 949 | 949 |
| 1 | 950 | 951 |
| 2 | 940 | 941 |
| 3 | 950 | 950 |
| 4 | 941 | 941 |
| 5 | 952 | 952 |

Median 950 ms für beide Messgrößen. Spannweite 940–952 beziehungsweise
941–952 ms. Alle sieben Antworten lauteten OK. Die zwei vorherigen
Timeouts unter anderer Last bleiben separate Fehlschläge. Ein weiterer
erfolgreicher Verbindungscheck vor dem Warmup floss nicht in den Median ein.

## Prüfstand und Speicher

- GMKtec NucBox EVO-X2, BIOS 1.12, Ryzen AI Max+ 395, Radeon 8060S, AirDisk 2 TB.
  Linux 7.2.11-arch1-1, Mesa und RADV 26.2.5, ROCm Core 7.2.4, Governor
  performance, Seitengröße 4096 Byte. 123 GiB System-RAM sichtbar, rund
  2 GiB VRAM und 123,46 GiB dynamische GTT-Grenze. Nicht addieren.
- Node 26.12.0, llama.cpp b13517 (`075e6c75d`), CPU mit acht Threads und
  `--device none`. Vulkan-Gerät erkannt. Kein Beleg für HIP-Inferenz.
- Halogen-Image-ID `sha256:87e8a2ac9a9f239b423a5d968f5ae15071d39ba5501d42f08ce006c6e01f95fa`.
  Der Test lief neben Downloads und weiteren Diensten. Die Ein-Minuten-Last
  überschritt 2. Es gab keine exklusive GPU-Zuteilung.
- Erfasst mit `free -h`, `df -h`, `/proc/pressure/memory`, `/proc/meminfo`,
  DRM-Sysfs, `llama-server --list-devices`, `systemctl --user show` und
  `memory.events` der Dienstgruppe. Keine BIOS- oder Bootänderung.
- Der ungenutzte manuelle Qwen-Prozess belegte rund 23 GiB GTT und
  12 GiB Swap. Vier freie Slots, keine verbundene Sitzung. Nach seinem
  Ende stieg MemAvailable von etwa 51 auf 84 GiB. Vier Modelle teilen sich
  nun ein Limit von 44 GiB und keinen Swap. 16 GiB Aufnahmereserve, bei
  anhaltendem Speicherdruck 32 GiB. Das Limit umfasst Halogen nicht.
  Beim Wechsel Qwen → Gemma plus Ministral und später Muse → Gemma →
  Qwen blieb der OOM-Zähler bei null. Die gemessene Spitze der
  Dienstgruppe lag bei 35,37 GiB. Freier Platz auf der Modellpartition
  nach den Downloads rund 32 GiB. Die Build-Ausgabe war für das
  vermittelte Konto nicht löschbar.
- Unter `/srv/android` liegen Quellcode, Releases und Modellgewichte auf
  derselben Partition. Die Build-Ausgabe `lineage/out` enthält rund 81 GiB
  Soong, 32 GiB Target und 4,4 GiB Host. Nur die Build-Ausgabe nach
  Freigabe und Prüfung auf lokale Einzelstücke löschen. Git-Repos,
  Signaturmaterial, Releases und **models** ausnehmen. Bei drei überzähligen
  Vision-Projektoren vor dem Entfernen die HF-Prüfsummen kontrolliert,
  je Modell F16 behalten. Freigegeben wurden 6.064.606.176 Byte.

## Nachtrag Übergabe, 19. Dezember 19:40 Uhr

Zweiter Agent auf demselben Branch, eigener Prüfstand nur wo genannt.

- **CI:** `e2e-pr-shards (2)` war rot wegen `layout.spec.ts:8` (390×844,
  sichtbarer Inhaltsanteil unter 0,5). Die zusätzliche Modellzeile nahm dem
  Chat den Platz. `d2ee99fb8` legt die alleinige Modellwahl in die Kopfzeile
  des Docks. Lokal danach 16 mobile Fälle aus `layout` und `modus-modell` sowie
  15 Fälle der Tablet- und Desktop-Projekte grün.
- **Fail loud:** Der Pool-Dienst verwarf die Ausgabe von llama-server. Jetzt
  schreibt er Start, Bereitschaft und Stopp und leitet jede Zeile von
  llama-server ins Journal; ein gescheiterter Start nennt im Chat die letzten
  zwei Meldungen. `scripts/evo/server.test.mjs` prüft das mit einem Stand-in.
- **Schlüssel:** llama-server b13517 kennt `--api-key` mit der Umgebung
  `LLAMA_API_KEY`. Der Pool übergibt so den zufälligen Schlüssel je Worker.
- **Live am 19.12. um 19:37 Uhr**, nach Installation auf dem Evo, curl über
  die Brücke, Gemma 4 12B QAT UD-Q4_K_XL, Temperatur 0: kalt geladen nach
  4531 ms, 22 Prompttoken in 503 ms, 69 Ausgabetoken in 8,1 s (8,4 tok/s),
  Antwort „OK“. Die Dienstgruppe hielt danach 8,5 GB, Spitze 10,2 GB bei einem
  Planwert von 14 GiB. Ein Einzelfall ohne Wiederholung, die Maschine war
  sonst nicht in Ruhe (andere Sitzungen liefen).

### Aufräumen: Inventar um 19:30 Uhr

Frei auf der Modellpartition `/srv/android` sind 32 GiB, auf dem
Systemlaufwerk 98 GiB. Das Vermittler-Konto `jan` gehört zur Gruppe
`securesight-team`, die dort nur lesen kann.

| Pfad | Größe | Eigentümer | Lage |
|---|---:|---|---|
| `/srv/android/lineage/out` | 117,6 GiB | securesight | Build-Ausgabe vom 24.09., neu baubar. Größter Posten, nicht löschbar für `jan`. |
| `/srv/android/hiveos-v31`, `hiveos-v32` | je 7,8 GiB | securesight | `system31.img`, `vendor31.img`, `pkg` |
| `/srv/android/hiveos-v1` | 5,3 GiB | securesight | signiertes OTA-Paket und signierte target-files vom 10.09. |
| HiveOS-Quellen (`hiveos-checkout`, `hive`, `hiveos.git`, `vendor-hive.git`, `hive-transport`) | 0,2 GiB | securesight | bleiben als Einzelstücke |
| `/srv/android/ccache` | 9,2 GiB | securesight | Compiler-Cache, beschleunigt einen Neubau |
| `…/peonist-ai/halogen-qwen3.8-flash-next/.cache/huggingface/download/*.incomplete` | 15,5 GiB | securesight | abgebrochener Download vom 13.09. |
| `/srv/android/ancientvoid-gen` | 71 GiB | jan | ComfyUI mit 60 GiB Bildmodellen und 7,7 GiB venv, vom 24.11. |

Modellgewichte von `jan` liegen vollständig vor, ohne Teil-Download. Die
Löschung von heute 14:46 Uhr als `jan` (`/tmp/cleanup.log`) scheiterte an
allen 6.520 Einträgen von `hive`, `hiveos-checkout`, `hiveos.git`,
`vendor-hive.git` und den drei Releases mit „Permission denied“.
`hiveos.git` und `vendor-hive.git` haben keinen Remote und sind die einzige
bekannte Kopie des Quellstands, zusammen mit `hiveos-checkout` und `hive`
unter 0,3 GiB. In `lineage/out` liegt kein veröffentlichtes Paket, nur eine
zwischenständige `lineage_FP6-ota.zip` vom 11.09.; die signierten Pakete der
drei Releases liegen außerhalb in ihren eigenen Ordnern.

## Inkling 2 Small und Mini getrennt behandeln

[Small](https://huggingface.co/thinkingmachines/Inkling-2-Small) ist ein
eigenständiges MoE-Modell mit rund 594 Milliarden Parametern. Die vier
[IQ1_S-Teile von Bartowski](https://huggingface.co/bartowski/Inkling-2-Small-GGUF/tree/f61326c9d9450371b19c2f12c31de1c39dd4e479/Inkling-2-Small-IQ1_S)
ergeben 127.516.283.168 Byte (118,76 GiB). Der Anbieter warnt vor
Qualitätsverlust. Bereits 118,76 + 16 GiB überschreiten den physischen
Speicher. Die [Unsloth-Fassung UD-IQ1_S](https://huggingface.co/unsloth/Inkling-2-Small-GGUF/tree/42593c63926d23380ea03d643ab2cde742427608/UD-IQ1_S)
benötigt 159,93 GiB. Der [Strix-Halo-Port](https://huggingface.co/Harsha001/Inkling-2-Small-StrixHalo-GGUF)
reduziert die Experten von 384 auf 307 und belegt rund 92 GiB.
Das ist ein anderes Qualitätsprofil. Keine stillschweigende Ersetzung durch
[Mini](https://huggingface.co/unsloth/Inkling-2-Mini-GGUF).

Nachgelesen am 19.12. um 19:35 Uhr in den Modellkarten und Dateilisten:

- [Small](https://huggingface.co/thinkingmachines/Inkling-2-Small) hat 594
  Milliarden Parameter, 17 Milliarden aktiv, 8 von 384 Experten je Token.
- Bartowski IQ1_S: vier Teile, zusammen 127.516.283.168 Byte (118,76 GiB),
  eigene Einstufung „Extremely low quality, not recommended“.
- Der [Strix-Halo-Port](https://huggingface.co/Harsha001/Inkling-2-Small-StrixHalo-GGUF)
  hat drei Teile mit 98.507.391.264 Byte (91,75 GiB). Seine Karte nennt
  Perplexität 5,08 gegen 3,52 des Originals, KL 0,36 und in 79,7 % denselben
  ersten Token. Er braucht laut Karte den Fork ROCmFPX, Werkzeugaufrufe
  werden dort nicht geparst, und er lief bis dahin nur auf einer CPU.
- Mini UD-Q4_K_M: ein Teil mit 16.610.544.608 Byte (15,47 GiB).

Mit 123 GiB Speicher passt keine vollständige Small-Fassung neben ein
laufendes System. Der Port passt nur allein und nur, solange Halogen nicht
geladen ist; sein Prozess hält rund 74 GB resident. Für beide fehlt heute
der Platz auf der Platte. Mini passt in den Pool.

Als nächstes freien Platz nach Bereinigung messen. Für Small zunächst
einen explizit für diese Architektur geprüften SSD-Offload-Pfad und die
Shard-Reihenfolge nachweisen. Nur bei genügend Platz alle Teile laden und
einzeln prüfen. Eine isolierte Probe mit 2K Kontext, einem Slot und
Telemetrie für NVMe, PSI und Swap durchführen. Bei Paging-Schleifen,
GPU-Reset oder OOM abbrechen. Ohne brauchbaren Durchsatz und korrekte
Tool Calls kein Eintrag im Alltagskatalog.

## Restarbeiten nach der Checkliste

| Abschnitt | Stand | Nächster nachprüfbarer Schritt |
|---|---|---|
| 1. Hardware und Halogen | Teilweise | Leistungsprofil, reale Bandbreite, Steckdosenmessung und ruhige Referenz ergänzen. |
| 2. Crucible | Offen | [Crucible](https://github.com/jaedync/crucible-strix-halo) dokumentiert gfx1151 und NemoChonk. Revision und Lizenz prüfen, eigener Port, Qwen4 gegen Flash-Next. Keine fremden Benchmarkwerte übernehmen. |
| 3. Gufo | Offen | [Gufo](https://github.com/gufo-org/gufo) listet Mini. Small und SSD-Streaming separat validieren. |
| 4. llama.cpp | CPU funktioniert | Vulkan und HIP aus demselben Commit isoliert bauen. Identische GGUF, 512 und 2048 Prompttoken, 128 Ausgabetoken. Offload im Log prüfen. |
| 5–6. NemoChonk | Preview-Gewichte vollständig | Original und [Uncensored](https://huggingface.co/OpenUncensored/NemoChonk-Nano-95B-A7B-Uncensored) mit Tokenizer und Lizenz pinnen. Der [Mistral-Fork](https://github.com/mistral/Mistral5-NemoChonk-Preview) dokumentiert CUDA. Für AMD zuerst llama.cpp und [Crucibles eigenen Gewichtsweg](https://github.com/jaedync/crucible-strix-halo/blob/main/docs/NEMOCHONK_DESIGN.md) getrennt prüfen. Erst nach realem Budget für Gewichte, Cache und Reserve einen isolierten 8K-Test starten. Text, Tools, Bild und MTP separat abnehmen. Die Gewichte liegen über dem Poollimit von 44 GiB, und neben dem geladenen Halogen mit rund 74 GB resident fehlt der Speicher. Ein Inferenztest braucht ein eigenes Zeitfenster ohne Halogen oder einen GPU-Pfad mit kleinerem Fußabdruck. |
| Inkling 2 Small | BLOCKED | Vollständige Fassung passt nicht in 123 GiB. Der Port E307 läuft nur allein und ohne Halogen, braucht ROCmFPX und parst keine Werkzeugaufrufe. Mini passt in den Pool; ein Download erst nach der Entscheidung, welche Fassung gemeint ist. |
| 7. GLM und DeepSeek | Offen | Exakte Revision, Quantisierung und Dateisummen vor jeder Installation prüfen. |
| 8–9. Tuning und Kontext | Offen | Zwei Kandidaten pro Aufgabe, erst Quantisierung und Cache, dann Cold/Warm, Resume und Fork. Bei Überlänge sichtbaren Fehler testen. |
| 10. Last | Nur zwei kleine Modelle | 1, 2, 4 und erst bei Reserve mehr Anfragen. Je Profil mindestens 100 für P95. Temperatur, Energie, Wartezeit und Fairness je Agent protokollieren. |
| 11. Anwendungen | Nur Funktionsproben | 10–20 repräsentative Coding-, RAG- und Tool-Aufgaben als Screening. Gleiche Budgets und isolierte Worktrees. Holdout getrennt, Fehler und Timeouts mitzählen. |
| 12. Dauerlauf | Offen | Erst nach fehlerfreien Kurzläufen 24 Stunden, danach Rückfall auf separat geprüfte Baseline demonstrieren. |
| 13. Auswahl | Offen | Nur bestandene Profile werten. Erfolg, Bearbeitungszeit und Energie je Erfolg, keine Punktzahl bei fehlenden Daten. |

### Umsetzung in AncientVoid

1. Den gemeinsamen Katalog um versionierte, verifizierte Profile mit
   Engine-Commit, Gewichten, Quantisierung, Tokenizer, Kontext, VRAM- und
   RAM-Spitze erweitern. Messungen getrennt vom Live-Pool starten.
2. Einen Runner mit Probe, Start, Health, Inferenz, Metriken und Stop
   je Engine anbinden. JSONL pro Lauf atomar schreiben, per Run-ID
   fortsetzen. Zwei Warmups und fünf randomisierte Wiederholungen.
3. Im Inferenzbereich die Zustände verfügbar, lädt, aktiv, wartet und
   gesperrt mit Grund anzeigen. Explizite Modellwahl respektieren.
   Erst nach erfolgreichem Dauerlauf automatische Profile freigeben.
   Keine stillen Providerwechsel oder unbeschränkten Wiederholungen.

### Was das nicht sagt

Aus Einzelantworten folgen weder P95-Werte noch ein Leistungsranking.
Kein Nachweis für 99 % JSON-Validität, maximal 5 % Qualitätsverlust,
Vision, 128K Kontext, Stromverbrauch oder 24 Stunden Stabilität. Die
genannten Speicherwerte sind Momentaufnahmen und keine Garantie gegen
Erschöpfung durch fremde Prozesse.
