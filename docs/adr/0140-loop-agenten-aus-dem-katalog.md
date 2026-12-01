# ADR-0140 — Agenten-Wahl für Loops: Harness und Modell aus dem Hub-Katalog, Befehl nach Standard

Status: angenommen (Nutzerauftrag 01.12.2026: die Agenten der Loops sollen „nicht als Freitext
eingeben werden müssen, sondern einem Standard folgen und vordefiniert sein") · Bezug: EPIC-P88
(T88.8a), ADR-0018 (`features`), ADR-0036 (`resume.argv` als Vorbild), ADR-0110 (ralph-hub).

## Kontext

Hub-getriebene Loops (ralph-hub) nehmen ihren Agenten als **Freitext-Befehl**. Wer `cursor`
tippt, öffnet die IDE statt des Agenten (Nutzermeldung 01.12.2026); welches Modell läuft, steht
nur im getippten Text. Die Adapter wissen längst, wie ihre CLI ohne Menschen läuft (`buildArgs`),
teilen es aber nicht. Freigabe-Schalter setzt heute der Betreiber per `extraArgs` — zu Recht, für
eine Session, die Menschen fragen kann. Ein Loop kann niemanden fragen (`asks: "none"`).

P88 plant die Entscheidungsfunktion (Empfehlung, Routing); sie braucht Messdaten aus P84/P87.
Vorher fehlt die schlichte Wahl aus dem, was der Hub hat.

## Entscheidung

1. **Standardform erklärt der Adapter.** `AdapterCapabilities.headless?` beschreibt einen Zug
   ohne Menschen: `{ argv, model? }` — eine argv-Vorlage wie `resume.argv`. `argv[0]` ist die
   aufgerufene CLI, `{prompt}` steht genau einmal darin, kein Teil enthält Leerraum (Loops
   übergeben Befehle als eine Zeile). `model` ist der Teil mit `{model}`. Wie `resume` gilt:
   nur mit Beleg am installierten CLI erklären. Die Form enthält den Unattended-Schalter des
   Harness, da ein Loop niemanden fragen kann; die `extraArgs` der Registrierung gehören nicht
   hinein (deren `--model` ist der Katalog-Default, doppelte Flags blieben).
2. **Loop-Vertrag, additiv.** `LoopOption.kind: "model"` mit `of` (Schlüssel der Option, die den
   Adapter nennt) und `LoopOption.requiredUnless` (Pflicht, solange die genannte Option leer ist).
3. **Der Hub setzt um, nicht der Connector.** Nur der Hub kennt die Adapter-Registry:
   `loopAgents(registry)` sammelt die Adapter mit `headless`; `LoopRegistry.list()` reicht sie
   an hub-getriebene Loops mit einer Befehls-Option als `agent` (select, in Registry-Reihenfolge,
   zuletzt „Eigener Befehl“) und `model` weiter und setzt `command` auf `requiredUnless: "agent"`.
   `assertStartable` prüft gegen dieselbe Liste. Ohne solchen Adapter bleibt alles wie bisher.
4. **Eine Stelle für die Umsetzung.** `loopAsAdapter` setzt beim Start `agent` (+ `model`) mit
   `withAgentCommand` in `options.command` um; ein direkt gegebener Befehl gewinnt. Der
   entstandene Befehl gehört zur Startvorgabe im Snapshot (K7): ein Neustart hängt nicht am
   damaligen Katalog. Der Connector-Vertrag ist unverändert — ralph-hub sieht weiterhin
   `options.command`. Automationen geben weiter ihren Befehl (T88.8b).
5. **Invariant (Testkit):** `headless.model` genau dann, wenn `features.modelChoice === "start"` —
   ein Modell beim Start hat sonst keinen Weg in den Zug.

## Beleg (Live, 01.12.2026, Wegwerf-Repo: Datei anlegen und committen ohne Rückfrage)

| Harness | Version | `argv` | `model` |
|---|---|---|---|
| cursor-agent | 2026.12.01-2cce722 | `-p --output-format text --trust --force -- {prompt}` | `--model {model}` |
| claude | 2.1.333 (Claude Code) | `-p --dangerously-skip-permissions {prompt}` | `--model {model}` |
| opencode | 2.4.3 | `run --auto {prompt}` | `--model {model}` |
| codex | codex-cli 0.172.0 | `exec --sandbox danger-full-access {prompt}` | `--model {model}` |

Gemessen: cursor 70 s, claude 5 s, opencode 5 s, codex 10 s. **Codex mit
`--sandbox workspace-write` scheitert am Commit** („`.git` schreibgeschützt") — committen kann
nur `danger-full-access`; ein Loop-Agent auf codex läuft deshalb ohne Sandbox. Andere Harnesses
(pi, aider, copilot, omp, maki, hermes, ACP) erklären keine Form: nicht belegt, kein Agent — der
Weg über den eigenen Befehl bleibt.

## Folgen

- PWA: „Agent“ und „Modell“ sind Auswahlen aus dem Katalog (Modell wie beim Session-Start, der
  Registrierungs-Default vorbefüllt); der Befehl ist ein Expertenfeld. Ein neuer Harness
  erscheint als Loop-Agent, sobald sein Adapter `headless` erklärt.
- Die Oberfläche sagt, dass der Agent ohne Rückfragen läuft; die Bestätigung der Betriebsart
  `dark` bleibt.
- Kein Routing: gewählt wird, was der Mensch wählt. P88s Entscheidungsfunktion setzt auf
  denselben Optionen auf (`agent`, `model`) und kann sie befüllen, ohne den Connector zu ändern.
- Was ein Loop-Agent tun darf, entscheidet weiter das Projekt (Branch-Protection, Sandbox des
  Hosts) — die Standardform nimmt dem Harness nur die Frage, nicht die Verantwortung.
