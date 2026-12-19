# Strix Halo: Engines und Konfiguration für die Modelle des EVO-X2

Prüfstand `4bb78c596`, 19.12.2026. Nutzersauftrag: herausfinden, welche Engine
und welche Einstellungen auf dem EVO-X2 (Ryzen AI Max+ 395, Radeon 8060S,
123 GiB) das Beste aus Qwen3.8 Flash-Next, Qwen4-35B-A3B, NemoChonk Nano
95B-A7B und Inkling 2 Mini holen. Crucible bleibt auf Nutzerwunsch außen vor
und steht nur als Vergleichszahl da.

Die Zahlen haben drei Lagen: **eigen** ist auf dem EVO-X2 gemessen am 19.12.
([Messbericht](messlauf/2026-12-19-llamacpp-cpu-vulkan-evo.md)), **unabh.** ist
von Dritten ohne Interesse am Ergebnis gemessen, **Hersteller** ist die
Angabe des Engine- oder Modellautors. Alle Angaben gelten für einen Strom,
sofern nicht anders steht.

## Ergebnis

1. 49 tok/s mit Qwen4-35B-A3B auf llama.cpp und Vulkan ist der normale Wert
   ohne spekulatives Decodieren (unabh. 44 bis 52). Die Maschine ist nicht
   langsam.
2. 300 tok/s mit Qwen 4 sind auf Strix Halo nur als Kopier-Benchmark mit
   Lookup belegt: Crucible 310,8 mit `--lookup 7`, Gufo 306 beim Datei-Edit,
   huppiflupp 378 beim Datei-Rewrite. Für neuen Code und Prosa liegen die
   Bestwerte bei 99 bis 161 tok/s.
3. Qwen4-35B-A3B: Halogen ab 0.22 ist die schnellste Engine außer Crucible
   (Hersteller 161 greedy, unabh. 99 Prosa bis 159 Code). llama.cpp mit
   MTP-Draft kommt auf 63 bis 78.
4. NemoChonk Nano: Loom, AMDs Laufzeit, erreicht auf gleichem Gehäuse 61 bis
   88 tok/s und 2.200 bis 2.700 tok/s Vorlauf (Hersteller). llama.cpp mit
   MTP bleibt bei 31 bis 46, ohne Draft bei 32 (eigen).
5. Flash-Next: Die 37 t/s des Nutzers liegen unter den 67 bis 105 tok/s, die
   Dritte mit Halogen messen. Die Gründe stehen in der Konfiguration und im
   Image (0.18.2 gegen 0.23.9), nicht in der Hardware.

## Eigene Messungen

llama-server b13517, vorab gebaut, ein Slot, Temperatur 0, kein Draft.
Vorlauf rund 2.400 bis 2.900 Token, Schreiben 400 Token Zählen.

| Modell | Quant | CPU tok/s | Vulkan tok/s | Vulkan Vorlauf tok/s | Bereit nach s (CPU/Vulkan) |
|---|---|---:|---:|---:|---|
| Qwen4-35B-A3B | UD-Q4_K_M | 16,5 | 49,4 | 1.231 | 22 / 25 |
| NemoChonk Nano 95B-A7B | UD-Q4_K_XL | 10,6 | 32,4 | 598 | 49 / 36 |
| Inkling 2 Mini | UD-Q4_K_M | 12,7 | nicht gemessen | 41,7 (ein Lauf) | 11 / – |
| Ministral 3 14B | Q5_K_M | 7,8 | 21,0 | 694 | 11 / 13 |
| Gemma 4 12B | QAT UD-Q4_K_XL | 5,3 | 29,8 | 809 | 4 / 7 |
| Muse Glimmer 1.5 30B | Q4_K_M | 4,2 | 12,9 | 348 | 20 / 13 |

NemoChonk belegte auf Vulkan 72,4 GiB GTT zusammen mit Halogen; verfügbar
blieben mindestens 33 GiB, Speicherdruck bis 8,6 %. Beide Modelle mit
Reasoning-Teil vor der Antwort, Werkzeugaufruf `lookup(city="Berlin")` korrekt.

## Qwen3.8 Flash-Next auf Halogen

Der laufende Container ist Image 0.18.2 vom 24.11. mit dem uncensored
IQ4_XS-Checkpoint und diesen Umgebungsvariablen: `HALOGEN_TEMPERATURE=1.0`,
`HALOGEN_TOP_K=20`, `HALOGEN_MIN_P=0.0`, `HALOGEN_REASONING_EFFORT=xhigh`,
`HALOGEN_KV_SLOTS=2`, `HALOGEN_KV_POOL_POSITIONS=216064`.

| Stand | Decode tok/s | Vorlauf tok/s | Herkunft |
|---|---|---|---|
| Hersteller, greedy, Thinking aus, Prompt-Cache an | 100 Code, 70 Prosa, 121 Edit | 1.983 / 1.876 / 1.796 bei 8k / 32k / 128k | [Halogen README](https://github.com/peonist-ai/halogen-flash-server) |
| unabh., Image 0.22.4, eigene 4-bit-Gewichte | 67 Prosa, 105 Werkzeugaufruf, 144 Edit | 2.114 bei 7,2k | [chandotnet](https://github.com/chandotnet/strix-halo-notes/blob/main/posts/2026-12-05-qwen4-35b-a3b.md) |
| Nutzer, Image 0.18.2, Sampling, Reasoning xhigh | 37 | nicht gemessen | eigene Angabe |

Was seit 0.18.2 dazukam ([CHANGELOG](https://github.com/peonist-ai/halogen-flash-server/blob/main/CHANGELOG.md)):
0.22.0 entwirft auch bei Sampling aus dem Text der Anfrage (Prompt-Lookup,
Standard an) und macht den Vorlauf um etwa 3 % schneller. 0.23.0 zählt
`/metrics` erzeugte Tokens schon während des Stroms; vorher stand dort bis
zum Ende der Anfrage null. Seit 0.23.0 führt der Server außerdem Loom-Programme
aus. Aktuell ist 0.23.9.

Hebel in dieser Reihenfolge: am Engine-Sockel messen (greedy gegen Sampling,
Thinking aus), Sampling-Einstellung prüfen (top-k gegen min-p), Reasoning-Aufwand
für schnelle Antworten senken, dann das Image heben. Das Image zu wechseln
ändert die Baseline aus dem Masterplan und braucht das Go des Eigentümers.

## Qwen4-35B-A3B

| Engine | Decode tok/s | Vorlauf tok/s | Herkunft |
|---|---|---|---|
| Halogen 0.22.x, ht4 mit Draft-Kopf und Lookup | 161 greedy, 134 gesampelt; 238 bei 8, 436 bei 64 Strömen | etwa 3.400 / 3.300 bei 8k / 32k | Hersteller, [Qwen4-Seite](https://github.com/peonist-ai/halogen-flash-server/blob/main/docs/qwen4-35b-a3b.md) |
| Halogen 0.22.4 | 99 Prosa, 159 Code, 236 Edit | 3.964 bei 7,2k | unabh., chandotnet |
| Gufo 0.40 mit MTP | 70 Prosa, 104 Code, 306 Edit | 1.952 bei 7,2k | unabh., chandotnet |
| llama.cpp mit MTP | 50 Prosa, 72 Code, 73 Edit; 63 bis 78 ein Chat | 786 bis 1.151 | unabh., chandotnet, smithiii, sudoingX |
| llama.cpp, `ngram-simple` und MTP 3 | 242 Datei-Rewrite, 151 Ersetzen, 66 neuer Code | – | unabh., [huppiflupp](https://github.com/huppiflupp/strix-halo-llm-speeds/blob/main/README.md) |
| llama.cpp, ohne Draft | 49,4 | 1.231 bei 2.549 | eigen |
| Crucible (nur Vergleich) | 128 real, 310,8 Copy mit Lookup 7 | 4.518 bei 16k | Hersteller |

Bandbreite: 3 Mrd. aktive Parameter zu 4,5 bit ergeben 1,69 GB je Token. Bei
256 GB/s liegt die Decke bei 152 tok/s, bei den gemessenen 215 GB/s bei 127.
Werte darüber entstehen nur, wenn ein Durchlauf mehrere Entwürfe bestätigt.

Halogen-Dateien aus `peonist-ai/halogen-qwen4-35b-a3b-ht4`: Checkpoint 18,4 GB,
Lookup-Tabelle 20,5 GB, Draft-Kopf 510 MB, Block-Drafter 305 MB (0.23.6 und
später), optional Vision 893 MB. Zusammen mit dem KV-Pool braucht der Server
etwa 45 bis 65 GiB. Neben einem laufenden Flash-Next-Server mit rund 74 GB
passt das nach dieser Rechnung nicht in 123 GiB: Entweder das eine oder das
andere, oder Qwen4 bleibt bis auf Weiteres im Pool.

## NemoChonk Nano 95B-A7B

Die Gewichte liegen vollständig auf dem Evo (Unsloth UD-Q4_K_XL, 49,72 GiB).
Loom bietet dafür ein fertiges Paket für genau diese GGUF.

| Engine | Decode tok/s | Vorlauf tok/s | Herkunft |
|---|---|---|---|
| Loom, greedy | 67,9 kurz, 78,9 bei 2k, 77,4 bei 32k; Code 77,2, Mathe 87,8, Werkzeug 86,0 | 2.166 bei 1k, 2.497 bei 2k, 2.718 bei 16k | Hersteller, gleiches Gehäuse, 123 W, [Loom-Karte](https://huggingface.co/loom-fun/NemoChonk-Nano-95B-A7B-Preview-loom) |
| Loom, empfohlenes Sampling | 60,8 kurz, 70,8 bei 2k | – | Hersteller |
| Loom, 4 Ströme zusammen | 138 gesampelt, 161 greedy | – | Hersteller |
| llama.cpp HIP, MTP n=3 | 35,7 Code, 38,7 Mathe, 36,5 Werkzeug, 46,1 Copy | etwa 605 bis 630 (abgeleitet) | Hersteller, Vergleichsmessung |
| llama.cpp Vulkan, MTP n=3 | 31,4 Code, 35,4 Mathe, 35,4 Werkzeug, 43,0 Copy | etwa 605 bis 630 (abgeleitet) | Hersteller, Vergleichsmessung |
| llama.cpp Vulkan, ohne Draft | 32,4 (Zählen) | 598 bei 2.413 | eigen |
| Gufo-Erweiterung gufochonk, ROCm 10.2 | 41,4, Spitze 49,1 | 597 | Hersteller, [gufochonk](https://github.com/boomskats/gufochonk) |
| Crucible (nur Vergleich) | 99,2 Prosa | 2.654 bei 2k | Hersteller |

Loom ist `ROCm/hrx-system` (Apache-2.0, „kein offizieller Bestandteil des
ROCm-Stacks"). Es braucht weder ROCm-SDK noch ROCr, sondern nur die
Kerneltreiber. Installation im Heimatverzeichnis: `pipx install
"hrx-loom[hf]==0.3.0"`, `loom-fetch
huggingface:loom-fun/NemoChonk-Nano-95B-A7B-Preview-loom:chat-1m`, `loom-serve
--device=amdgpu://`. `/dev/kfd` und der Render-Knoten sind für `jan` offen.

Der MTP-Draft für llama.cpp liegt in demselben Unsloth-Repository:
`mtp-NemoChonk-Nano-95B-A7B-Preview-Q8_0.gguf`, 3,29 GiB. Der Aufruf der
Vergleichsmessung: `-md <MTP> --spec-type draft-mtp --spec-draft-n-max 3 -fa on
-ctk f16 -ctv f16 -ngl 999`. Unser Build b13517 kennt alle diese Schalter.

## Inkling 2 Mini

Halogen führt eine eigene Fassung (`peonist-ai/halogen-inkling-2-mini`, rund
19 GB) mit wahlweiser Speculation (`HALOGEN_FLINT_SPEC=1`, nur greedy). Gufo
listet das Modell mit 32 bis 34 GiB. Auf der CPU im Pool lädt es in 11 s und
schreibt 12,7 tok/s (eigen). Vulkan, Halogen und Loom sind dafür noch nicht
gemessen.

## llama.cpp: Einstellungen, die wirken

- **Draft:** `--spec-type draft-mtp` mit der MTP-Datei des Modells, oder
  `ngram-simple` für Text, der aus der Anfrage stammt. Für Qwen4 liegt
  `MTP/mtp-Qwen4-35B-A3B-Q8_0.gguf` (1,87 GiB) bei Unsloth.
- **Mesa 26:** `GGML_VK_MMV_NO_SPLIT=1`. Ohne die Variable halbiert RADV auf
  gfx1151 die Geschwindigkeit mit MTP ([sypherin](https://github.com/sypherin/strix-halo-setup)).
- **Vorlauf:** `-ub 2048` (verdoppelt die Prompt-Geschwindigkeit auf Kosten
  weniger Prozent Decode), Coopmat eingeschaltet lassen (minus 45 % Vorlauf
  ohne), `--lazy-mode on-direct` bringt bei Flash-Next 20 bis 32 % kalten Vorlauf.
- **Kleine Hebel:** Flash-Attention, einheitlicher KV-Cache, no-mmap und
  Batch-Größen brachten in unabhängigen Läufen unter 3 % zusammen. Der Build
  selbst macht den Unterschied: dasselbe Modell 11,9 gegen 18,3 tok/s
  ([huppiflupp](https://github.com/huppiflupp/strix-halo-llm-speeds/blob/main/README.md)).

## Engine-Überblick

| Engine | Lizenz | Modelle | Stand 19.12. | Einordnung |
|---|---|---|---|---|
| Halogen | keine erkannte SPDX-Lizenz | Flash-Next, Qwen3.8-27B, Qwen4-35B-A3B, Inkling 2 Mini, Loom-Programme | 0.23.9, täglich gepflegt | läuft schon; Hebel für Qwen4 und den Rest |
| Loom (hrx-system) | Apache-2.0 | NemoChonk, Qwen4 (92 tok/s, Hersteller) | 0.3.0, sehr neu | schnellster Weg für NemoChonk |
| llama.cpp | MIT | alles mit GGUF | b13517 auf dem Evo | Basis des Pools, mit Draft und Vulkan brauchbar |
| Gufo | MIT | Flash-Next, Qwen4, Inkling 2 Mini, DeepSeek V4.1; NemoChonk nur per Erweiterung mit ROCm 10.2 | aktiv | gute zweite Wahl, keine NemoChonk-Route ohne ROCm-Wechsel |
| ROCmFPX | MIT | niedrigbitige Typen für andere Architekturen, kein Qwen4 oder NemoChonk | 11 Sterne | zurzeit kein Gewinn |
| strix-llama.cpp | MIT | llama.cpp mit MoE- und GEMM-Umbau | – | Vorlaufgewinn, Decode plus 5 %; Readme nicht abrufbar |

## System

Der Evo ist bereits richtig eingestellt: Kernel-Zeile mit `amd_iommu=off`,
`amdgpu.gttsize=126976` und TTM-Grenze, Gouverneur, EPP und Profil auf
performance, 2 GiB VRAM und 123,5 GiB GTT. Offen ist `vm.swappiness=150`
mit 123 GiB zram: Unter Druck weicht der Kernel gern auf Swap aus; Guides
empfehlen 1 bis 10. Am 19.12. lag Halogen mit 0,6 GiB im Swap, andere Dienste
mit 2 bis 4 GiB. Die Leistungsstufe ließ sich nicht ablesen; independiente
Messungen geben ab 85 W noch 16 % Decode.

## Empfohlene Reihenfolge

1. **Messfenster und Schutzwächter.** Am 19.12. brach eine laufende
   Qwen3.8-Sitzung mit `engine went silent for 300s mid-decode` ab, während ein
   Benchmark von mir auf demselben Rechner lief (Speicherdruck bis 13,9 %). Messungen
   nur noch in vereinbarten Ruhefenstern und mit Wächter, der bei Halogen-Last
   abbricht.
2. **Flash-Next vermessen und einstellen:** greedy gegen Sampling am Engine-Sockel,
   Reasoning-Aufwand, dann Image 0.18.2 auf 0.23.9 heben.
3. **NemoChonk über Loom** im Heimatverzeichnis von `jan`, ohne Systemänderung.
   Erwartet 60 bis 88 tok/s gegen 32 heute.
4. **Qwen4 über Halogen** (41 GB Download), sobald Flash-Next nicht gleichzeitig
   resident sein muss. Bis dahin MTP im Pool: 63 bis 78 tok/s.
5. **Pool auf Vulkan** mit Aufnahme nach GTT und Host-Speicher, Flash-Attention,
  `-ub 2048` und der Mesa-Variable.
6. **Optional:** swappiness senken, Leistungsstufe prüfen, Wärmeleitpads.

## Was das nicht sagt

Drei von vier Recherchen sind an ein Nutzungslimit gelaufen; zu
ktransformers, Lemonade, vLLM und SGLang auf gfx1151 gibt es hier keine
geprüften Angaben. Herstellerzahlen sind auf dem Evo nicht nachgemessen, vor
allem nicht Loom und Halogen mit Qwen4. Ob Flash-Next und ein zweites
Halogen-Modell gleichzeitig resident passen, ist gerechnet, nicht gemessen.
Qualität der Ausgaben, Energie und Dauerlast fehlen.

## Quellen

- Halogen: README, Qwen4-Seite, Konfiguration, CHANGELOG: https://github.com/peonist-ai/halogen-flash-server
- Loom-Karte NemoChonk: https://huggingface.co/loom-fun/NemoChonk-Nano-95B-A7B-Preview-loom
- HRX und Loom: https://github.com/ROCm/hrx-system
- chandotnet, Qwen4-35B-A3B auf Strix Halo: https://github.com/chandotnet/strix-halo-notes/blob/main/posts/2026-12-05-qwen4-35b-a3b.md
- huppiflupp, Strix-Halo-Tempi: https://github.com/huppiflupp/strix-halo-llm-speeds/blob/main/README.md
- smithiii, Qwen4 auf Strix Halo: https://smithiii.co/how-to/qwen4-35b-a3b-strix-halo/
- sudoingX, Qwen4 MTP: https://github.com/sudoingX/qwen4-35b-mtp/blob/master/strix-halo/README.md
- matnum, lokale LLM-Benchmarks: https://github.com/matnum/local-llm-benchmarks
- visorcraft, Strix-Halo-LLM-perf: https://github.com/visorcraft/strix-halo-llm-perf
- lhl, Bandbreite und IOMMU: https://github.com/lhl/strix-halo-testing/blob/main/llm-bench/README.md
- Gufo: https://github.com/gufo-org/gufo und https://github.com/boomskats/gufochonk
- ROCmFPX: https://github.com/HV3002/ROCmFPX
- sypherin, Mesa-26-Regression: https://github.com/sypherin/strix-halo-setup
- llama.cpp #28843 (Coopmat): https://github.com/ggml-org/llama.cpp/issues/28843
- llama.cpp PR #28136 (Lazy-PLE): https://github.com/ggml-org/llama.cpp/pull/28136
- AMD, Strix-Halo-Speicher: https://rocm.docs.amd.com/en/docs-7.2.0/how-to/system-optimization/strixhalo.html
- Power-Modi: https://strixhalo.wiki/Guides/Power_Modes_and_Performance/
- Crucible, nur Vergleich: https://github.com/jaedync/crucible-strix-halo/blob/main/docs/BENCHMARKS.md
