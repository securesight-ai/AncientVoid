---
id: P0053
title: Hub-Start hängt: FIFO-Öffnen ohne Leser belegt Nodes Threadpool (BUG-0487)
status: solved
area: hub
opened: 2026-12-29
updated: 2026-12-29
models: []
adr: []
skills: []
superseded_by:
---

# P0053: Hub-Start hängt: FIFO-Öffnen ohne Leser belegt Nodes Threadpool (BUG-0487)

**Suspected cause:** `pipeWriter` öffnet das stdin-FIFO mit `"w"` im libuv-Threadpool (4 Threads). Hat das FIFO keinen Leser (Worker starb, während der Hub weg war; die Pane steht wegen `remain-on-exit`), kehrt `open` nie zurück. Ab vier solchen Workern steht jeder Dateizugriff: Wiederherstellung und Start enden nicht (BUG-0487, 29.12.: 181 s, 4 s CPU, keine Zeile nach `team identity ready`).

## Attempts

- V1 2026-12-29
  - **Context:** Node 26, tmux 3.8, vitest, eigener tmux-Server (`TMUX_TMPDIR`)
  - **Change:** keine am Produktcode; neuer Test: vier gestorbene Pipe-Worker übernehmen, danach eine Datei lesen
  - **Why:** Vermutung am Verhalten prüfen, ohne den Live-Hub anzufassen
  - **Hypothesis:** blockierendes Öffnen ohne Leser belegt den Threadpool
  - **Expected (before the test):** ohne Fix liest die Datei nicht innerhalb von 3 s (Test rot)
  - **Result:** Wie erwartet rot: nach 3 s war die Datei nicht gelesen (`expected false to be true`).
  - **Decision:** open (Vermutung am Mechanismus bestätigt)
  - **Evidence:** `packages/workers/test/tmux-ende.test.ts`

- V2 2026-12-29
  - **Context:** wie V1
  - **Change:** `pipeWriter` öffnet das FIFO mit `O_RDWR` statt `"w"`
  - **Why:** Lesen-und-Schreiben-Öffnen blockiert unter Linux nie, ohne Wettlauf zwischen Prüfen und Öffnen
  - **Hypothesis:** dieselbe
  - **Expected (before the test):** neuer Test grün, `packages/workers` und `recovery-deadline` bleiben grün
  - **Result:** 7 Testdateien, 61/61 grün; typecheck und lint grün.
  - **Decision:** adopted
  - **Evidence:** `packages/workers/src/tmux-io.ts`

- V3 2026-12-29
  - **Context:** Live-Rollout von `e998acfbd` auf `7a53c6ac8`, 14 Sessions
  - **Change:** Fix ausgerollt
  - **Why:** Prüfung am echten Hub
  - **Hypothesis:** dieselbe
  - **Expected (before the test):** erster Start erreicht „bereit“ ohne Notfallpfad
  - **Result:** `recovery finished` mit 14 von 14, kein Notfall, 40 s stabil. Ob diesmal verwaiste FIFOs vorlagen, ist nicht geprüft; ein einzelner Start widerlegt den Hänger nicht.
  - **Decision:** adopted
  - **Evidence:** `rollout/2026-12-29-sammel/rollout.log` im Release-Ordner

**Grenze des Belegs:** Ob am 29.12. tatsächlich vier verwaiste FIFOs hingen, ist nicht mehr prüfbar (der Notfall
beendete den tmux-Server). Der Mechanismus passt zu allen Beobachtungen. Bei einem erneuten Hänger zuerst
`cat /proc/<hub-pid>/task/*/wchan` lesen: `wait_for_partner` = Thread hängt an einem FIFO.

