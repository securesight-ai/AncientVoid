# Lokales Modell (T7.5)

**Art:** how-to

Ein lokales Coding-Modell, das echte Harnesses (opencode, dsh) mit Tools
bedienen — ohne Cloud, ohne Kosten pro Token. Entscheidung 2026-09-23:
**llama.cpp** (nicht Ollama, nicht vLLM): auf gpubox (AMD Strix Halo, RDNA
3.5, 123 GB Unified Memory) läuft das fertige Vulkan-Build ohne ROCm-Stack,
MoE-Modelle mit wenigen aktiven Parametern sind dort am schnellsten, und der
Server spricht die OpenAI-API inkl. Tool-Calls (`--jinja`).

## Betrieb auf gpubox

| | |
|---|---|
| Binärdatei | `~/ancientvoid-llm/llama/llama-server` (llama.cpp b11149, Linux Vulkan x64) |
| Modell | `~/ancientvoid-llm/models/Qwen3-Coder-30B-A3B-Instruct-UD-Q4_K_XL.gguf` (Unsloth, 17,7 GB) |
| Alias | `qwen3-coder` |
| Adresse | `http://100.64.0.10:8081/v1` — nur Tailnet-IP |
| Schlüssel | `~/ancientvoid-llm/key` (0600), per `--api-key-file` (nicht in der Prozessliste) |
| Unit | `systemctl --user {status,restart} ancientvoid-llama` (Linger aktiv) |

```ini
# ~/.config/systemd/user/ancientvoid-llama.service
[Service]
WorkingDirectory=%h/ancientvoid-llm/llama
Environment=LD_LIBRARY_PATH=%h/ancientvoid-llm/llama
ExecStart=%h/ancientvoid-llm/llama/llama-server -m %h/ancientvoid-llm/models/Qwen3-Coder-30B-A3B-Instruct-UD-Q4_K_XL.gguf --alias qwen3-coder --host 100.64.0.10 --port 8081 --api-key-file %h/ancientvoid-llm/key --jinja -ngl 99 -c 65536 --parallel 2 -fa on --metrics
Restart=on-failure
```

**Geteilte Maschine:** `halogen-starten.sh` (securesight, Halogen) beendet
beim Start *alle* `llama-server`, um Speicher freizumachen — auch AncientVoid Text
und Vision. Das ist gewollt und wird nicht bekämpft (`Restart=on-failure`
startet nach einem sauberen Beenden nicht neu). Danach beide Dienste explizit
starten:

```sh
systemctl --user start ancientvoid-llama ancientvoid-vision
```

Der RAG-Dienst auf Port 8001 bleibt unberührt.

Durchsatz und Messbedingungen: [Messlauf P7](messlauf/2026-09-24-p7-harness-gates.md)
(Median 82 tok/s Erzeugung, 58 tok/s mit ≈ 8k Kontext).

## Harnesses anbinden

**opencode (ACP)** — Provider über `OPENCODE_CONFIG_CONTENT`:

```json
{
  "id": "opencode-lokal",
  "module": "@ancientvoid/adapter-acp",
  "config": {
    "preset": "opencode",
    "label": "opencode+lokal",
    "env": { "OPENCODE_CONFIG_CONTENT": "{\"permission\":{\"edit\":\"ask\",\"bash\":\"ask\",\"webfetch\":\"ask\"},\"provider\":{\"gpubox\":{\"npm\":\"@ai-sdk/openai-compatible\",\"options\":{\"baseURL\":\"http://100.64.0.10:8081/v1\",\"apiKey\":\"{env:LLAMA_KEY}\"},\"models\":{\"qwen3-coder\":{\"tool_call\":true}}}},\"model\":\"gpubox/qwen3-coder\"}" }
  }
}
```

**dsh (DeepSeek-Harness, ACP)** — Route in `$DSH_HOME/settings.yaml`, der
Schlüssel bleibt in der Umgebung (`apiKeyEnv`):

```yaml
llm-pi-ai:
  providers:
    gpubox:
      displayName: gpubox llama.cpp
      apiKeyEnv: LLAMA_KEY
      api: openai-completions
      baseURL: http://100.64.0.10:8081/v1
      models:
        - id: qwen3-coder
          contextWindow: 65536
```

```json
{ "id": "dsh-lokal", "module": "@ancientvoid/adapter-acp", "config": { "preset": "dsh", "model": "gpubox/qwen3-coder", "env": { "DSH_HOME": "/pfad/zu/dsh-home" } } }
```

Das Modell wird beim Start über ACP `session/set_config_option` gewählt
(`provider/modell` passt auf dsh-Werte wie `["gpubox","qwen3-coder"]`); ein
nicht angebotenes Modell bricht den Start sichtbar ab. dsh bekommt vom
Preset `DSH_PERMISSION_MODE=read-only`: Lesen läuft in der OS-Sandbox,
alles Weitere fragt am Handy.

## Gatekeeper (T7.9)

Derselbe Server bewertet Tool-Anfragen ([ADR-0024](adr/0024-tool-gatekeeper.md)):

```json
"gatekeeper": { "model": { "url": "http://100.64.0.10:8081/v1", "model": "qwen3-coder", "apiKeyFile": "~/.config/ancientvoid/llama.key" } }
```

Ohne `model` laufen nur die Regeln. Ist der Server weg (z. B. nach
`halogen-starten.sh`), gilt fail-closed: Regeln + mindestens WARNING.

## Spracherkennung (P10)

Auf gpubox läuft zusätzlich `ancientvoid-stt`, ein systemd-User-Dienst
([ADR-0028](adr/0028-local-stt.md)). Er startet `whisper-server` aus
`~/ancientvoid-stt/whisper.cpp` (Vulkan-Build) mit `ggml-large-v3-turbo-q5_0.bin`
und lauscht nur auf der Tailnet-IP, Port 8094. Er hat keinen Schlüssel.

```json
"stt": { "url": "http://100.64.0.10:8094/inference" }
```

Optional sind `engine`, `language` (Standard `de`), `vocabulary` (Wörter, die
richtig geschrieben werden sollen; die Projektnamen kommen automatisch dazu)
und `timeoutMs`. Der Hub braucht `ffmpeg`. Ohne `stt` nutzt die PWA die
Browser-Erkennung und kennzeichnet sie als Cloud.
Messwerte: [Messlauf P10](messlauf/2026-09-24-p10-stt.md).

## Videoanalyse (P10.5)

Medien-Jobs ([ADR-0030](adr/0030-media-jobs.md)) nutzen dieselben Dienste:
`stt` für Sprache und `assistant.model` (bzw. den Gatekeeper-Server) für
Kapitel und Zusammenfassung. Auf gpubox läuft zusätzlich
[Qwen2.5-VL-3B-Instruct-GGUF](https://huggingface.co/ggml-org/Qwen2.5-VL-3B-Instruct-GGUF)
über llama.cpp mit separatem mmproj. `ancientvoid-vision` lauscht auf
der Tailnet-IP `100.64.0.10:8095`, nutzt den Alias `qwen-vl` und akzeptiert
Anfragen nur mit eigenem Schlüssel `~/ancientvoid-llm/vision.key` (0600). Die
Modellartefakte liegen außerhalb des Repositories unter
`~/ancientvoid-llm/models/`; der Hub-Schlüssel liegt in
`~/.config/ancientvoid/vision.key` (0600). Hub-Konfiguration:

```json
"media": { "vision": { "url": "http://100.64.0.10:8095/v1", "model": "qwen-vl", "apiKeyFile": "~/.config/ancientvoid/vision.key" }, "maxDurationSec": 1800, "maxFrames": 30, "keepSource": false }
```

Der User-Service `~/.config/systemd/user/ancientvoid-vision.service` startet
`llama-server` mit `-m ~/ancientvoid-llm/models/Qwen2.5-VL-3B-Instruct-Q4_K_M.gguf`,
`--mmproj ~/ancientvoid-llm/models/mmproj-Qwen2.5-VL-3B-Instruct-Q8_0.gguf`,
`--alias qwen-vl`, `--host 100.64.0.10`, `--port 8095`,
`--api-key-file ~/ancientvoid-llm/vision.key`, `--jinja`, `-ngl 99`, `-c 8192`,
`--parallel 1`, `-fa on`, `--cache-ram 0` und `--metrics`. Der Dienst ist
aktiviert und startet nach einem Host-Neustart automatisch.

Ohne `vision` gibt es für Bilder nur OCR (tesseract). Gemini wird nur für
Jobs gefragt, bei denen in der PWA „Cloud erlauben“ gesetzt ist.
Messwerte: [Messlauf P10.5](messlauf/2026-09-24-p10.5-media.md).

Der 3B-Dienst ist mit Halogen und `ancientvoid-llama` parallel geladen. Nach dem
Laden standen auf gpubox 29 GiB von 123 GiB als verfügbar zur Verfügung. Die
Messung nutzte das 18-s-Slides-Fixture; Langvideos, gleichzeitige Media-Jobs
und eine echte Harness-Session sind damit nicht abgenommen.

## Was fehlt

- **aider** mit dem lokalen Modell nicht live abgenommen (aider hat kein
  Tool-Gate, `--yes-always`).
- AncientVoid Text- und Visionmodell sind geladen; größere Modelle (Qwen3.5-122B-A10B)
  gehören zu anderen Diensten und teilen denselben Unified Memory.

## Halogen Qwen3.8 (gpubox) in pi, maki und oh-my-pi

Das Modell `halogen-qwen3.8-flash-next-uncensored-iq4xs` läuft auf gpubox hinter einem OpenAI-kompatiblen Endpunkt
(`http://100.64.0.10:8100/v1`, nur Tailnet; 131072 Kontext, Reasoning). **pi** kennt es über `~/.pi/agent/models.json`
(Provider `gpubox`). maki und oh-my-pi tragen den Provider in ihre **eigene** Config ein — der Hub schreibt dort
nichts (ADR-0060); der Schlüssel steht in keiner dieser Dateien, sondern in `~/.config/ancientvoid/gpubox.key` (0600)
und kommt per `envFiles` als `GPUBOX_API_KEY` in den Agenten-Prozess.

**maki** — `~/.config/maki/providers.toml` (Schema: maki-Doku „Custom provider“; `protocol`, `base_url`, `api_key_env`):

```toml
[gpubox]
display_name = "gpubox (Halogen)"
protocol = "openai"
base_url = "http://100.64.0.10:8100/v1"
api_key_env = "GPUBOX_API_KEY"

[[gpubox.models]]
id = "halogen-qwen3.8-flash-next-uncensored-iq4xs"
tier = "strong"
context_window = 131072
max_output_tokens = 32768
```

**oh-my-pi** — `~/.omp/agent/models.yml` (`apiKey` ist der *Name* der Umgebungsvariable):

```yaml
providers:
  gpubox:
    baseUrl: http://100.64.0.10:8100/v1
    api: openai-completions
    apiKey: GPUBOX_API_KEY
    models:
      - id: halogen-qwen3.8-flash-next-uncensored-iq4xs
        name: Halogen Qwen3.8 (gpubox)
        contextWindow: 131072
        maxTokens: 32768
        reasoning: true
```

**Hub** (`hub.config.json`, je `maki`- und `omp`-Eintrag) — Schlüssel aus der Datei in die Umgebung:

```json
"envFiles": { "ZHIPU_API_KEY": "~/.config/ancientvoid/glm-coding.key", "GPUBOX_API_KEY": "~/.config/ancientvoid/gpubox.key" }
```

Danach Hub neu starten; das Modell steht als `gpubox/halogen-qwen3.8-flash-next-uncensored-iq4xs` im Modell-Dropdown
beider Harnesses (Katalog per ACP-Probe, ADR-0054) und lässt sich in der laufenden Session wechseln (ADR-0061).
Das Kontextfenster (131072) kommt aus der kuratierten Tabelle (`@ancientvoid/models`, ADR-0032).

**Live belegt 2026-11-10** (Adapter-Lauf, gpubox erreichbar): maki und omp wählen das Modell beim Start und antworten
auf „Antworte nur mit ANKUNFT“ mit „ANKUNFT“. Der Schlüssel ist dabei nie in Config, Log oder Commit gelandet.

**Metriken (EPIC-P59/ADR-0078 Nachtrag 2026-11-17):** Reicht das Gateway
`/metrics` nicht durch, zeigt `aiMetrics.servers[].metricsUrl` auf den Zähler-Endpunkt der Engine (BUG-0278);
sonst fallen kurze Anfragen zwischen zwei Abfragen. Ohne Zähler nutzt der Hub-Sampler `/health`
(Queue, busy, Slots, Kontext) und optional `aiMetrics.servers[].halogenLog`
(Pfad zum Serverlog, Format wie Kais `halogen-livelog.py`) für Prefill-/
Decode-tokens/s. Systemmetriken kommen vom Hub auf dem KI-Host
(`hostProbe`); der Home-Hub merged Peer-Reports (`mergePeers`, Default an).

Adressen zum KI-Host laufen über NetBird (`*.netbird.selfhosted`); Tailscale ist nur der Ersatzweg.

Bewusst manuell auf dem Peer (User `securesight` / laufender Hub-Prozess):

```json
"aiMetrics": {
  "hostProbe": true,
  "mergePeers": true,
  "probeKnown": true,
  "servers": [{
    "url": "http://evox2-securesight.netbird.selfhosted:8100/v1",
    "label": "halogen",
    "apiKeyFile": "~/.config/ancientvoid/evox2.key",
    "halogenLog": "~/.local/state/llama-server/halogen.log"
  }]
}
```

Der Hub-Prozess braucht Leserecht auf `halogen.log`; sonst bleiben Tokens/s
„nicht gemeldet“, Queue aus `/health` trotzdem sichtbar. Kein Halogen-
Dienstneustart nötig.

**Halogen-Image auf dem Evo wechseln (20.12.2026):** Auf dem EVO-X2 läuft
Flash-Next Uncensored als Container `halogen-flash-uncensored` unter
securesights Unit `halogen-uncensored-server.service`. Das Image steht im
Skript des Eigentümers (`/srv/android/models/davenetdev/start-halogen-uncensored.sh`,
Vorgabe 0.18.2). Ein Drop-in der Unit (`image.conf` mit `HALOGEN_IMAGE`)
überschreibt es, seit dem 20.12.2026 auf 0.23.9.
`/srv/android/ancientvoid-gen/halogen-image-wechsel.sh` bündelt `status`,
`testen`, `uebernehmen` und `zurueck`; ausführen als securesight, über den
Vermittler `av-zugang ssh evo-securesight`. Der Start der Unit beendet alle
`llama-server`. Über AncientVoid läuft das Modell seit dem Beschluss vom
25.12.2026 über die Brücke; sie hält die Modelle des Pools vorher an
([Schlichter](#schlichter-halogen-und-die-modelle-des-pools)).

## Evo über den Vermittler (P7 T7.5, P15 T15.2)

Auf dem Hub-Rechner richtet `bash scripts/evo/install.sh` den Pi-Provider,
die OpenCode-Ergänzung und zwei systemd-Benutzerdienste ein. Ein erneuter
Aufruf aktualisiert Pool, Brücke und Katalog und startet beide Dienste neu;
die eigenen Provider-Dateien bleiben dabei stehen.
Voraussetzungen sind ein funktionierendes `av-zugang ssh evo`, Node 22.18+,
curl, python3 auf dem Evo (fragt den freien Grafikspeicher über `/dev/kfd`
ab), die Modellordner aus [catalog.mjs](../scripts/evo/catalog.mjs) (je mit
Loom-Modelkarte `model.json`) und `~/.local/bin/loom-serve` auf dem Evo.
Seit dem Beschluss vom 23.12.2026 startet der Pool ausschließlich Loom; gufo
und ROCmFPX bleiben Handbetrieb. Für Halogen kommt der Vermittlerzugang
`evo-securesight` (seine Units) hinzu; seine Antworten holt die Brücke über
`evo` am Anschluss `127.0.0.1:18099` des Evo (sim/P0071).

**Schonfrist und `laufend` (30.12.2026):** 15 Minuten nach seiner letzten Antwort weicht
Halogen keiner Chat-Anfrage an den Pool (507 mit Restzeit; `BRIDGE_HALOGEN_GRACE_MS`).
Eine Wahl in der Oberfläche (Vorwärmen) wechselt sofort. Der Modellname `laufend` ist
kein eigenes Modell: Die Brücke antwortet mit dem, was geladen ist (Halogen, sonst das
zuletzt benutzte Pool-Modell, sonst Qwen4). Er steht nicht in der Modellwahl der App.
Ministral 3 14B fiel aus dem Katalog (keine unterstützte spezielle Engine).
Vorhandene opencode.jsonc oder
Pi-Erweiterungen gleichen Namens, die nicht von AncientVoid stammen, bricht
der Installer ab, statt sie zu überschreiben. Dann den Provider aus
`node scripts/evo/opencode.mjs` in die vorhandene Konfiguration übernehmen.

In der App Pi, OpenCode oder Hermes wählen und unter Modell nach `av-evo/`
suchen (Hermes: Provider `av-evo` in `~/.hermes/config.yaml`, Schlüssel
`AV_EVO_API_KEY` in der Umgebung des Hermes-Prozesses; omp und maki tragen den
Provider in ihre eigene Konfiguration ein, ADR-0060). Dort steht auch
Halogen: `av-evo/halogen-qwen3.8-flash-next-uncensored-iq4xs`.
Der Hub hält den Katalog bis zu zehn Minuten vor. In der Session zwischen
zwei Zügen wechseln. Die Auswahl im Formular, an der Eingabe oder für einen einzelnen Zug startet
das Laden über `POST /api/inference/evo`. Die Anzeige zeigt die Phase
(Speicherprüfung, Laden, Probelauf) und eine Zeitschätzung ab Ladebeginn.
Als Richtwert dient der letzte erfolgreiche Ladevorgang dieses Modells
seit Dienststart, davor der Messwert aus dem Katalog. „Bereit“ heißt: Das
Modell hat eine Anfrage beantwortet (Probelauf des Pools); erst die erste
Anfrage legt bei festem Pool den Zustand an. Scheitert das Laden oder passt
das Modell nicht in den freien Grafikspeicher, steht der Grund des Pools
statt des Balkens, mit „Erneut starten“. Meldet die Brücke eine laufende
Antwort als Hindernis, prüft die Oberfläche bis zu zwölfmal nach jeweils fünf
Sekunden erneut. Ein Modellwechsel oder das Schließen beendet die Nachprüfung. Auch ohne Vorladen fordert der
erste Chat das Modell an.
Das gilt auch für gekoppelte Hubs über Fleet. Für die Startanzeige den Hub
mit der Evo-Brücke direkt öffnen (ADR-0017). Dieselbe Auswahl
gilt für weitere Züge. Die CLI braucht bei langen Systemprompts auf CPU
teils mehrere Minuten. Die Registrierung gilt für den Benutzer des Hubs.

Die [Brücke](../scripts/evo/bridge.mjs) lauscht nur auf Loopback. Die
Provider-Kennung ist öffentlich, kein Zugangsschutz gegenüber lokalen
Benutzern. Nur auf einem vertrauenswürdigen Hub-Rechner betreiben.
Der Vermittler überträgt Prompts per SSH zum privaten Unix-Socket.
Der Evo serialisiert Starts. Maßstab der Aufnahme ist der Grafikspeicher,
den der Kernel noch vergibt (`/dev/kfd`, über alle Programme hinweg):
Halogen reserviert dort weit mehr, als resident ist, und `MemAvailable`
sagt darüber nichts. Ein geladenes Modell zählt mit seiner Belegung und
hält bis zu seinem Planwert frei. Die Aufnahme rechnet mit 16 GiB Reserve
Arbeitsspeicher.
Bei anhaltendem Speicherdruck (Linux PSI `full` über 10 und 60 Sekunden
jeweils mindestens 10 %) steigt die Reserve auf 32 GiB. Für Gemma, Muse,
Qwen4, Inkling 2 Mini und NemoChonk gelten Planwerte von 24, 24, 46, 50
und 54 GiB bei einem Gesamtbudget von 96 GiB (Messlauf
[2026-12-23](messlauf/2026-12-23-evo-modellvergleich-spezial-engines.md),
Belegung am 25.12.2026 über die KFD-Abfrage).
Reicht der Platz nicht, weicht zuerst ein eigenes unbenutztes Modell;
sonst lehnt der Pool vor dem Start ab (507, „Evo: Zu wenig Grafikspeicher
für …“) und nennt die Modelle, die jetzt passen. Gemma läuft elastisch: Der
feste Pool legt den Zustand für den vollen Kontext der Modellkarte an
(59 GiB) und scheitert immer.

### Schlichter: Halogen und die Modelle des Pools

Beschluss vom 25.12.2026: Wählt jemand ein Modell, weicht alles, was ihm im
Weg steht — ohne Handgriff. Die [Brücke](../scripts/evo/bridge.mjs) führt die
Regel aus; der Pool liefert die Zahlen und startet nur eigene Modelle.

**Halogen und die Modelle des Pools laufen nie nebeneinander.** Halogen
braucht die Maschine allein: 90 GiB von 120 GiB Grafikspeicher (KFD-Abfrage
vom 25.12.2026), und neben Muse kam es 150 s lang nicht zum ersten
Textstück; allein brauchte es 0,2 s.

| Gewählt | Was passiert |
|---|---|
| Modell des Pools, Halogen läuft | Die Brücke hält Halogens Units an („Halogen wird angehalten“), dann lädt das Modell |
| Halogen, Modelle des Pools geladen | Sie enden alle („Stopp: …“), dann startet die Brücke Halogens Unit und wartet auf den Dienst |
| Modell des Pools, eigenes Modell im Weg | Unbenutzte eigene Modelle weichen, bis der Plan passt (Grafikspeicher, Arbeitspeicher, Planwerte): Qwen4 und Muse passen beispielsweise |
| Etwas antwortet noch | Nichts weicht. Der Satz nennt, was noch läuft; später erneut senden |

- Bis Halogen antwortet: am 25.12.2026 44–94 s, einmal 237 s direkt nach Qwen4
  (Gewichte von der Platte, ein gescheiterter Versuch). Scheitert ein Versuch,
  wiederholt die Unit nach 30 s von selbst; nach fünf Minuten ohne Antwort
  steht der Grund im Strom.
- Nur Antworten über die Brücke zählen als „in Gebrauch“. Wer Halogen direkt
  anspricht (Port 8100), wird nicht gesehen. Die direkten Provider sind deshalb
  überall entfernt (Pi, OpenCode, omp, maki, Hermes): Alle Harnesses erreichen
  die Modelle des Evo nur über `av-evo`. omp und maki lesen den Schlüssel aus
  `AV_EVO_API_KEY`; der Hub setzt ihn für ihre Adapter in `hub.config.json`.
- Die Brücke prüft Halogen ohne Schlüssel an seinem Anschluss (Port 18099,
  Antwort 401) — am Live-Log-Proxy vorbei, der jede Anfrage protokolliert.
- Läuft Halogen und niemand fragt etwas anderes, bleibt es an. Nach einem
  Neustart der Brücke gilt ihr Wissen als leer; die nächste Anfrage zählt neu.
Der Katalog gilt für Text bei 32.768 Token (Gemma und Qwen4) bzw. 65.536
Token (Muse, Inkling, NemoChonk) und einem Slot je Modell.
Der Installer prüft je Modellordner die Loom-Modelkarte und keine toten
Symlinks. Das Denken ist pro Modell festgelegt: aus bei Gemma, Qwen4 und
Inkling 2 Mini, `low` bei Muse und NemoChonk (auf Loom nicht abschaltbar).
Der Pool startet jede Engine auf dem pinned Device
`amdgpu://?completion_spin_ns=4294967295` (Beschluss 23.12.2026).
Der Dienst wird von systemd ohne Swap auf 100 GiB begrenzt.
Nach fünf Minuten Leerlauf oder bei Platzbedarf enden eigene unbenutzte
Prozesse. Der Pool-Dienst beendet nichts, was ihm nicht gehört: Halogen
hält die Brücke an.
Ein unvollständiger Modellordner gehört erst nach vollständiger Installation
und Speicherprüfung in den Katalog.

Start, Bereitschaft, Stopp und jede Meldung von loom-serve stehen im
Journal des Dienstes (`av-zugang ssh evo 'journalctl --user -u ancientvoid-models -n 50'`),
Ablehnungen als `evo refuse`, aufgelöste Werkzeugnamen als `evo rename`. Die
Brücke schreibt jeden Wechsel an Halogen (`halogen start`, `halogen stop`,
`halogen ready`) und jede eigene Ablehnung ins Journal des Hub-Rechners
(`journalctl --user -u ancientvoid-evo`).
Was der Pool ablehnt, antwortet er mit 507 und einem Satz ab „Evo: “. Im
Chat steht er als „Modell auf dem Evo nicht verfügbar“, und Pi wiederholt
ihn nicht (andere 5xx-Antworten sendet es viermal).
Schreibt ein Modell den Werkzeugnamen mit Namensraum (Muse Glimmer je nach
Prompt in acht von acht Aufrufen: `bash.bash` statt `bash`), löst der Pool
ihn an der Werkzeugliste der Anfrage auf. Was die Anfrage so führt oder
wovon sie den letzten Teil nicht kennt, bleibt unverändert, und der Harness
meldet es weiter als unbekanntes Werkzeug (BUG-0511).
Steht der Weg zum Evo nicht, antwortet die Brücke 502 mit dem Satz „über den Vermittler nicht
erreichbar“ und der Zeile, die ssh oder curl genannt hat — im Chat und im Formular steht
derselbe Satz.

`bash scripts/evo/start.sh` hebt beide Dienste, falls sie nicht laufen, und
wärmt die Optimalkonfiguration: ohne Argumente Qwen4 und Muse (Messlauf
2026-12-23: 46 + 24 GiB, ins 96-GiB-Budget passend). Andere Katalogmodelle
lassen sich als Argumente übergeben, Halogen ebenso. Läuft Halogen, hält
die Brücke es an, bevor das erste Modell lädt. Was nicht lädt, nennt das
Skript mit dem Grund und endet mit 1.

Betrieb prüfen mit `systemctl --user status ancientvoid-evo`,
`av-zugang ssh evo 'systemctl --user status ancientvoid-models'`,
`pi --list-models` und `opencode models`.
Nennt der Weg-Satz `No route to host`, steht der Weg, nicht der Pool: `av-zugang check evo`
und `netbird status -d` zeigen, ob das Mesh-Netz den Evo noch führt.

### Inferenz-Seite: die Modelle des Evo (EPIC-P131)

**Statistik → Inferenz** führt jedes Modell des Katalogs als eigene Quelle — Halogen und die fünf
Modelle des Pools —, sobald der Hub die Brücke als Inferenz-Quelle kennt (`inference.engines` mit
`kind: "pool"`, Adresse der Brücke auf dem Hub-Rechner; Eintrag in [inference-token-tempo.md](inference-token-tempo.md)).
Voraussetzung ist, dass Pool und Brücke in der Fassung von EPIC-P131 laufen: `bash scripts/evo/install.sh`
verteilt beide und **startet sie neu** — das unterbricht laufende Antworten; also nur ausliefern, wenn
gerade niemand ein Modell benutzt.

Je Modell zeigt die Seite den Zustand aus der Tafel des Pools und die Werte der Engine:

| Zustand | Bedeutung | Was daneben steht |
|---|---|---|
| verfügbar | im Katalog, kein Prozess | Planwert in GiB; lädt, sobald eine Session das Modell wählt |
| lädt | eine Anfrage wartet auf den Start | seit wann |
| aktiv | Prozess geladen; beschäftigt oder in Leerlauf | belegter Grafikspeicher, Echtzeit-Tempo, laufende Antwort |
| wartet | Anfrage gestellt, der Exklusiv-Slot des Pools ist besetzt | — |
| gesperrt | letzter Start abgelehnt oder Modell mitten in der Antwort ausgefallen | Grund in wenigen Worten, der Satz der Engine in den Hinweisen |

Die Zahlen kommen aus zwei Quellen (ADR-0184, „Stufenleiter“): **Tempo als „tok/s“** ist das Delta des
Token-Zählers der Engine (`loom_serve_model_output_tokens_total`, `/metrics`), das der Pool jede Sekunde
unter Last liest; **Zeit bis zum ersten Stück, Dauer und Ausgabe je Antwort** misst der Pool im Stromweg
(`scripts/evo/stromzaehler.mjs`), weil die Engine sie je Antwort nicht meldet. Meldet eine Engine keinen
Token-Zähler, steht die Zahl aus dem Stromweg als „Stücke/s“ im Hinweis — nie als „tok/s“. Vorlaufraten
(`prefillTokS`) bleiben für Pool-Modelle leer: Auf Loom ist die Zeit bis zum ersten Stück von der Länge
unabhängig, eine „Vorlaufrate“ daraus wäre erfunden.

Fällt die Brücke aus, tragen alle Evo-Quellen denselben Satz („Modell-Dienst „Evo“ auf … meldet HTTP …“);
Halogen als eigene Quelle bleibt unberührt. Nach einem Hub-Neustart stehen die Verteilungen aus
`inference-requests.jsonl` wieder da; die Tafel selbst ist flüchtig (nach einem Neustart des Pools ist jedes
Modell „verfügbar“). Was ein Endpunkt kann, zeigt vor dem Adapterbau
`hubctl inferenz sonde --url <basis>` — die Sonde vom 29.12.2026 hat `/metrics` und `/health` von
`loom-serve` zuerst gesehen, nachdem die Planung beides ausgeschlossen hatte.
