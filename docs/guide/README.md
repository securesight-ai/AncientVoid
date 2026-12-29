# AncientVoid — User Guide

**Art:** how-to

**Stand:** 2026-11-16 (EPIC-P62 T62.4) · **Screenshots:** generated deterministically
from the demo hub (`npm run demo:seed`, `npm run guide:shots`) — never from a live setup (rules: [demo-media.md](../demo-media.md)). · **Surface contract:**
[inventory.md](inventory.md) — every section below maps to an inventory ID;
the CI test keeps both in sync.

AncientVoid is a local-first hub for monitoring and steering coding agents from your phone, tablet or PC. This guide walks through every surface of the app. Each section names the e2e spec that pins its behavior — if the app and this guide ever disagree, the spec is the tiebreaker.

**First steps:** run `./setup.sh` (or `npm run setup`), pair your phone via
the device token, and you are on the overview. The German first-steps
tutorial with verified commands lives in
[`docs/tutorial-erste-schritte.md`](../tutorial-erste-schritte.md).

## Pages

### page:dashboard — Overview

![Overview with session cards and view tabs](assets/overview-01.png)

The start page (`#/`). Session cards show project, last activity and status;
tabs switch between **Sessions**, **Projects**, **Hosts** and **Discovery**.
A card tap opens the session, the card fold-out shows details. Order is
"your turn first, then working, then quiet" — approvals and questions
surface at the top.

Spec: [overview-shell.spec.ts](../../e2e/specs/overview-shell.spec.ts)

### page:new — New session

![New session form with project, adapter and prompt](assets/new-01.png)

`#/neu`. Pick the project first — the path follows the selection and stays
overridable. Choose the adapter (or a loop), type the start prompt, pick the
workplace mode (worktree or direct folder) and press **Starten**. A second
session in a non-git folder asks for explicit confirmation before writing in
parallel.

Spec: [session.spec.ts](../../e2e/specs/session.spec.ts)

### page:settings — Settings

![Settings page with appearance and provider options](assets/settings-01.png)

`#/einstellungen`. Appearance (accent color, fonts, presets), branding,
providers and language — per device where it makes sense, shared where the
hub owns it. Session rules and the per-project progress file sit under
Sitzungsregeln; the keyboard cheat sheet (`?`) is reachable from here.

Spec: [settings-layout.spec.ts](../../e2e/specs/settings-layout.spec.ts), [session-rules-settings.spec.ts](../../e2e/specs/session-rules-settings.spec.ts)

### page:approvals — Approvals

![Approval queue with an agent request](assets/approvals-01.png)

`#/freigaben`. Agent requests that need a human decision: starts, prompts,
tool permissions. Approve, reject or answer inline; every decision is
attributed to the device that made it. Pending approvals survive a hub crash
and run exactly once.

Spec: [quick-confirm.spec.ts](../../e2e/specs/quick-confirm.spec.ts)

### page:status — System status

![Hub system status page](assets/status-01.png)

`#/status`. Hub health at a glance: uptime, memory, workers, adapters and
the recovery state. What is unknown is said out loud — never a green guess. Provider cards (EPIC-P95): quota bar, share left, reset time with zone and "in …"; after a restart the last report keeps its age. Local engines show 5 h / 7 d average power of their machine.

Spec: [tool-pane.spec.ts](../../e2e/specs/tool-pane.spec.ts), [status-kontingent.spec.ts](../../e2e/specs/status-kontingent.spec.ts)

### page:media — Media hub

`#/medien`. The hub renders its tabs from the contracts registry: player (cliamp
bridge), YouTube paste, streaming embeds and the games placeholder. The video
analysis lives on its own page now ([page:analyse](#pageanalyse--analyse)).

Spec: [media-hub.spec.ts](../../e2e/specs/media-hub.spec.ts)

### page:analyse — Analyse

![Media library with an uploaded item](assets/media-01.png)

`#/analyse`. Uploads and video analyses: transcripts, key frames, chapters,
summaries as session material. Local models first; cloud only when a job
explicitly allows it.

Spec: [media.spec.ts](../../e2e/specs/media.spec.ts)

### page:pc — PC workspace

![PC workspace with session tiles](assets/pc-01.png)

`#/pc`. Up to four sessions as tiles (layouts 1 / 2 / 1+2 / 2×2) on a wide
screen, keyboard-first like a tiling window manager, layout persisted per
device.

Spec: [desktop.spec.ts](../../e2e/specs/desktop.spec.ts)

### page:vault — Notes

![Notes vault with folder picker and editor](assets/vault-01.png)

`#/notizen`. Your project notes: pick any folder as the vault, edit
Markdown, open notes as their own window. Edits guard against losing your
text (revision guard).

Spec: [vault.spec.ts](../../e2e/specs/vault.spec.ts)

### page:swarms — Agent swarms

![Swarm detail with worker cards](assets/swarms-01.png)

`#/swarms`. Set a goal, configure the team and review the settings. Select a node to inspect its dependencies, model, session and deliveries. Under **Planning** choose the coordinator, the learning loop or a project workflow. Without a coordinator you set harness and model per phase, skill or task; the most specific rule wins (task, skill, phase, workflow — ADR-0182). The preview shows which rule applies. Only humans bind skills; a worker whose skill is missing in the project does not start. Tasks with a phase appear in lanes Plan → Work → Review → Delivery; running, waiting, done and failed nodes are animated unless reduced motion is set.
Only humans start, stop and answer questions. Answer one from the list or open the swarm for several.
Old `#/runs` and `#/teams` links redirect here (ADR-0123). **Beta** (owner's decision, 2026-12-23):
not ready for real work — that day the same model alone was more reliable and used fewer tokens.

Spec: [swarm.spec.ts](../../e2e/specs/swarm.spec.ts)

### page:fabric — Dark Fabric projects

`#/fabric`. Dark Fabric projects (EPIC-P96, ADR-0143): list with
phase/topology/blockers; detail shows DAG, budget/reserve, evidence,
capture/sync, soft-stop/resume/cancel. LoopPanel unchanged.

Spec: [fabric.spec.ts](../../e2e/specs/fabric.spec.ts)

### page:automationen — Automations

![Automations list with a weekly audit plan](assets/automationen-01.png)

`#/automationen`. Choose a task, preview its schedule and save. Activate separately. Use the global plus button for a one-off session.
The timeline shows upcoming starts reported by the hub within 24 hours. Open a plan for prechecks, run history and recovery.

Spec: [automations.spec.ts](../../e2e/specs/automations.spec.ts)

### page:statistics — Analyse: Statistiken, Metriken, Inferenz

`#/statistik` (BUG-0257: one page, three tabs — deep links `#/statistik/metriken`
and `#/statistik/inferenz`; the old page links redirect permanently).

![AI server metrics page](assets/aimetrics-01.png)

**Tab Statistik** (EPIC-P56/P66): the one metrics hub — system and AI server
sections from the unchanged aimetrics report, consolidated session,
turn/token, gate, tool and swarm numbers from the rollup cache — p50/p90/p95
with n, small-sample marks, end-reason distribution, sliced by period,
project, host and harness. Sections collapse; the state and the slice
survive reloads. Describing, not ranking.

**Tab Metriken** (EPIC-P59): direct samples from your local AI server:
CPU/GPU, tokens/s, prefill/decode, KV cache.
Spec: [ki-server-metriken.spec.ts](../../e2e/specs/ki-server-metriken.spec.ts)

**Tab Inferenz** (EPIC-P79): per engine decode/prefill tokens/s, time to
first token, KV reuse and the request distribution (p10/median/p90/peak,
outliers called out). Counter-only engines (llama.cpp, Halogen) refuse a
distribution and say why; a failed probe stays visible.
Setup: [Inference engines and their metrics](../inference-token-tempo.md) (German).
Spec: [inference-tempo.spec.ts](../../e2e/specs/inference-tempo.spec.ts)

Spec: [statistik.spec.ts](../../e2e/specs/statistik.spec.ts)


### page:terminal — Terminal

`#/terminal`. Connect to allowlisted hosts (`terminals[]` in hub config):
OpenSSH targets or a local shell on the hub. For operators who need a
manual shell without leaving AncientVoid (ADR-0087).

Spec: [terminal.spec.ts](../../e2e/specs/terminal.spec.ts)

### page:releasenotes — Release notes

`#/releasenotes`. Merged pull requests of a project, straight from the local
git history (no network, ADR-0093): each PR as one line — risk, intent,
area and summary from the commit notation, PR number, date, files and
±lines. Expand for the why (PR description) and the what (branch commits
with their own notation and reasoning, changed files). Subjects without
notation stay visible, raw and marked.

Spec: [release-notes.spec.ts](../../e2e/specs/release-notes.spec.ts)

### page:pentest — Pentest

`#/pentest`. Scan allowlisted targets through the attached pentest backend
(EPIC-P80, ADR-0118): the hub proxies jobs and parses results
deterministically — backend text is data, never an instruction. Allowlist
and approval gate are the security boundary, not the UI; without a backend
configured the page explains why (K10). How-to: [pentest-seite.md](../pentest-seite.md).

Spec: [pentest-seite.spec.ts](../../e2e/specs/pentest-seite.spec.ts)

### page:mockups — Mockups

`#/entwuerfe`. Wireframes and mockups of a project (`docs/mockups/<id>/`, EPIC-P99, ADR-0144) at
real phone, tablet and desktop width: the frame is the device's CSS width, only the display is scaled,
so the mockup's media queries fire as on the device. "Real" mode drops the frame and fills the screen
to view the mockup on the device itself. Variants can be compared and one picked (written to
`design-plan.json`; people only). Mockup HTML is untrusted: sandboxed, no network, no scripts unless
the plan is marked interactive.

Spec: [mockups-seite.spec.ts](../../e2e/specs/mockups-seite.spec.ts)

### page:netz — Netz

`#/netz`. The network cockpit (EPIC-P110, ADR-0154; setup: [netz-cockpit.md](../netz-cockpit.md), German): a card per host — traffic light, highest disk
usage, swap, backups, every alarm with "since when" — and the sources the report could not read
(incomplete is not reassuring). Tabs in the address (ADR-0147): `/hardware` (disks per mount with the
hub's thresholds, RAID), `/dienste` (units and containers with state, "since when", RAM, CPU and the
expected name; filters by state, kind and word), `/backups` (last success, age, state), `/datenorte`
(target × actual; people only — an agent token gets 403 and the page says so), `/traeume` (current
findings and actions of the nightly runs; people only, decided under approvals). The host filter stays
across tabs and reloads; "Warum" opens the vault note of the host wherever the target file names one.

Spec: [netz-cockpit.spec.ts](../../e2e/specs/netz-cockpit.spec.ts)

## Views

### view:list — The list shell

Every page renders in the list column; on the PC the dock lives here, tool
pages fill the detail column. Deep links (`#/…`) work everywhere and browser
back goes back.

Spec: [navigation.spec.ts](../../e2e/specs/navigation.spec.ts)

### view:tail — A session

![Session detail with chat, turn fold and tabs](assets/session-01.png)

Chat in turns: each turn folds its steps, the status line shows only what was measured, tabs expose **Changes** (diff),
**Report**, files and graph. A message stays one message when the adapter reports it in parts (omp sends one every
1.5 s): one text, one fold, one copy button; a new prompt, a tool call, an error or fresh thinking starts the next. A message between steps stays a row too unless it is a lead-in (one paragraph, up to 100 characters).
Steer with the composer — answers, stops and resumes reach the agent; a double-tap never starts two turns.

Specs: [session.spec.ts](../../e2e/specs/session.spec.ts), [nachricht-aus-abschnitten.spec.ts](../../e2e/specs/nachricht-aus-abschnitten.spec.ts)

### view:devices — Devices

`#/geraete`. Pair a phone or tablet, rotate and revoke device tokens. A
device token is shown exactly once at pairing (prefix `avt_`).

Spec: [auth.spec.ts](../../e2e/specs/auth.spec.ts)

### view:filetree — File tree

`#/dateibaum`. The project explorer: full file tree, viewers for text,
Markdown, JSON, CSV, notebooks, archives; language diagnostics mark broken
files.

Spec: [dateibaum-epic-status.spec.ts](../../e2e/specs/dateibaum-epic-status.spec.ts)

## Layers (session panel)

### layer:files — Files

Quick access to the project's files from within a session, with the same
viewers as the file tree.

Spec: [file-viewers.spec.ts](../../e2e/specs/file-viewers.spec.ts)

### layer:browser — Browser

A hosted Chromium for browser testing: navigate, run test assertions,
measure latency, pick designs.

Spec: [browser-workspace.spec.ts](../../e2e/specs/browser-workspace.spec.ts)

### layer:devices — Devices

Connected devices hub-side: which phones are linked, tokens and their last
use.

Spec: [auth.spec.ts](../../e2e/specs/auth.spec.ts)

## Features


### feature:access

Settings → Accesses (`#/einstellungen/zugaenge`): entry file, stored names, broker rules, open notices and what the machine watch found — never a value. Input carrying a password or key is held before it is stored; the draft stays, “send anyway” delivers it. A session that lacks an API access shows a card in its chat; it opens a dialog that opens the entry origin's form in its own window, prefilled — only the key is typed, and the probe's result ends the card. Specs: [zugaenge-hinweis.spec.ts](../../e2e/specs/zugaenge-hinweis.spec.ts), [zugaenge-eingabe.spec.ts](../../e2e/specs/zugaenge-eingabe.spec.ts), [zugaenge-editor-hinweis.spec.ts](../../e2e/specs/zugaenge-editor-hinweis.spec.ts)

### feature:approvals

Approve, reject or answer requests — see [page:approvals](#pageapprovals--approvals). Spec: [quick-confirm.spec.ts](../../e2e/specs/quick-confirm.spec.ts)

### feature:attachments

Attach files to prompts; the hub extracts content where it can and says so when it cannot. Spec: [attachments.spec.ts](../../e2e/specs/attachments.spec.ts)

### feature:automations

Scheduled work — see [page:automationen](#pageautomationen--automations). Spec: [automations.spec.ts](../../e2e/specs/automations.spec.ts)

### feature:browser

The hosted browser test workspace — see [layer:browser](#layerbrowser--browser). Spec: [browser-workspace.spec.ts](../../e2e/specs/browser-workspace.spec.ts)

### feature:chat

Chat surface inside the same PWA (`#/chat`, `#/chat/<session>`). The switch appears in the classic top bar
only when the hub reports an enabled chat profile; without one the surface says so. It shows the hub
brand, three starters, one large input card, answer length, device-local draft and style, and the way
back; questions reach the hub and the thread shows only question, plain-language status, answers, sources,
follow-ups, provenance, history, new chat, file/photo/audio upload (including drag/drop), speech/read-aloud,
copy and approval cards. Appearance and theme are shared; chat sessions remain visible there. Spec: [chat-oberflaeche.spec.ts](../../e2e/specs/chat-oberflaeche.spec.ts)

### feature:clipboard

Multi-level clipboard shelf in the browser: up to six pasteable stages (dictation, selection, command, entry, id). Tokens stay out of the shelf. Opens from the composer shelf button. Spec: [clipboard-shelf.spec.ts](../../e2e/specs/clipboard-shelf.spec.ts)

### feature:code

Search code, run registered actions in the worktree, open files with line anchors — also from chat mentions. Spec: [code.spec.ts](../../e2e/specs/code.spec.ts)

### feature:commands

Slash commands (`/compact`, …) with scope-filtered autocomplete; what the adapter does not support is said, not silently dropped. Spec: [befehle.spec.ts](../../e2e/specs/befehle.spec.ts) **Run a shell command from the chat:** start the message with `!` and a space (`! npm test`) and send. It runs with `sh -lc` in the session's working directory; the chat shows a card with state, the end of the output and “Stop”, and the whole run is listed under “Befehle”. Shell code blocks in an answer get “Übernehmen”, which only fills the field — nothing runs before you send. Limits: only a person may do this (agents get 403), 2000 characters, 10 minutes, no input (stdin is closed), one command per session at a time, and the session must be open. For a session on another, paired machine it is refused; open the app on that machine instead. No setup is needed. `!important` (no space) is an ordinary prompt. Decision: [ADR-0168](../adr/0168-befehle-aus-dem-chat.md). Spec: [befehle-aus-dem-chat.spec.ts](../../e2e/specs/befehle-aus-dem-chat.spec.ts)

### feature:composer

The prompt composer: enhance, recommendation, skills and agents, source chips, presets — one field, honest suggestions. Spec: [workspace.spec.ts](../../e2e/specs/workspace.spec.ts)

### feature:demo

The real app as a public demo without a hub (EPIC-P109): `npm -w @ancientvoid/pwa run build:demo` builds `apps/pwa/dist-demo/`. A demo hub inside the browser answers every request from a recording of the demo seed. Approvals can be decided, but nothing is executed. Every page carries the banner "Demo · Simulation". Spec: [demo-build.spec.ts](../../e2e/specs/demo-build.spec.ts)

### feature:desks

Further screens: "Another screen" at the bottom of the sidebar opens the whole app in another browser window (from 1280 px). Each screen has its own layout. Clicking a session that is open on another screen swaps the two. "To screen …" in a tile's bar moves it. A closed screen can be reopened with its content. Spec: [bildschirme.spec.ts](../../e2e/specs/bildschirme.spec.ts)

### feature:desktop

Desktop workspace and companion — see [page:pc](#pagepc--pc-workspace). Spec: [desktop.spec.ts](../../e2e/specs/desktop.spec.ts)

### feature:devices

Device pairing and token management — see [view:devices](#viewdevices--devices). Spec: [auth.spec.ts](../../e2e/specs/auth.spec.ts)

### feature:discovery

Sessions found on disk (claude, codex, opencode, pi, …): preview, take over without a prompt or as a copy; "runs elsewhere" is shown. Spec: [discovery.spec.ts](../../e2e/specs/discovery.spec.ts)

### feature:evaluation

Evaluation series on the Statistics page (`#/statistik/evaluation`), same table as the Markdown report. Spec: [evaluation.spec.ts](../../e2e/specs/evaluation.spec.ts)

### feature:fabric

Dark Fabric project pane — see [page:fabric](#pagefabric--dark-fabric-projects). Spec: [fabric.spec.ts](../../e2e/specs/fabric.spec.ts)

### feature:files

File viewers and diagnostics — see [layer:files](#layerfiles--files). Spec: [file-viewers.spec.ts](../../e2e/specs/file-viewers.spec.ts)

### feature:fleet

Multiple hosts in one surface: host chips, steering across hosts, handoff
between devices. Spec: [fleet.spec.ts](../../e2e/specs/fleet.spec.ts)

### feature:forge

Forge context (GitLab/GitHub): issues, reviews, CI results and feeding
review feedback back. Spec: [forge-review.spec.ts](../../e2e/specs/forge-review.spec.ts)

### feature:git-graph

The git history as a graph, in the session tab „Git“ (the former global
Git-Struktur layer is removed). Spec: [git-graph.spec.ts](../../e2e/specs/git-graph.spec.ts)

### feature:graph

The repository graph: a pulsing network of files and references, with the
galaxy view for orientation. Spec: [repo-graph.spec.ts](../../e2e/specs/repo-graph.spec.ts)

### feature:knowledge

Knowledge sources (Settings → Wissensquellen): connect an MCP knowledge server such as the HiveMind Librarian with URL and token (bearer, custom header or none; the token is write-only). "Prüfen" shows a status per source — reachable, unreachable, access denied, protocol error, source error. Search results and documents are shown as plain text, never as instructions. Spec: [knowledge-sources.spec.ts](../../e2e/specs/knowledge-sources.spec.ts)

### feature:loops

Loop connectors (factory, orchestrators) as steer-able sessions. Spec: [loops.spec.ts](../../e2e/specs/loops.spec.ts)

### feature:media

Media hub (tabs from the contracts registry) plus video analysis — see
[page:media](#pagemedia--media-hub) and
[page:analyse](#pageanalyse--analyse). Spec: [media.spec.ts](../../e2e/specs/media.spec.ts)

### feature:new-session

The new-session form — see [page:new](#pagenew--new-session). Spec: [session.spec.ts](../../e2e/specs/session.spec.ts)

### feature:netz

The network cockpit's own feature folder — see [page:netz](#pagenetz--netz).
Spec: [netz-cockpit.spec.ts](../../e2e/specs/netz-cockpit.spec.ts)

### feature:notifications

The notification bell (corner of the window on the PC) and the
notification center; background pushes reach a locked phone. Spec: [notifications.spec.ts](../../e2e/specs/notifications.spec.ts)

### feature:nyx

Nyx, the in-app assistant: the sheet holds the conversation, the FAB opens
it from anywhere. Spec: [nyx-blatt.spec.ts](../../e2e/specs/nyx-blatt.spec.ts)

### feature:project-memory

A line on the project card shows where the project keeps its learning places; it opens a read-only page listing them. Spec: [project-memory.spec.ts](../../e2e/specs/project-memory.spec.ts)

### feature:pentest

The pentest page's own feature folder: status card, scan form, findings list and hub job history — see [page:pentest](#pagepentest--pentest). Spec: [pentest-seite.spec.ts](../../e2e/specs/pentest-seite.spec.ts)

### feature:mockups

The mockups page's own feature folder: set list, device stage with real widths, variant and fidelity pickers and the decision button — see [page:mockups](#pagemockups--mockups). Spec: [mockups-seite.spec.ts](../../e2e/specs/mockups-seite.spec.ts)

### feature:overview

Overview lists and the view switch — see [page:dashboard](#pagedashboard--overview). Each session card carries a stand label that the hub derives from execution, git and forge (approval needed, workdir missing, error, working, done, CI red, no PR, PR open, uncommitted, merged, unknown, ready) with a facts line of measured values only; the projects view counts and sorts by group and lists blocked titles first; background runs show with name, duration and origin on every card. “Done” is set by a person only. Specs: [overview-shell.spec.ts](../../e2e/specs/overview-shell.spec.ts), [session-stand.spec.ts](../../e2e/specs/session-stand.spec.ts), [session-side-status.spec.ts](../../e2e/specs/session-side-status.spec.ts)

### feature:release-notes

Release notes list with per-PR collapsible details — see [page:releasenotes](#pagereleasenotes--release-notes). Spec: [release-notes.spec.ts](../../e2e/specs/release-notes.spec.ts)

### feature:search

Quick search across inventory and files — `Strg+K` from anywhere. Spec: [schnellsuche.spec.ts](../../e2e/specs/schnellsuche.spec.ts)

### feature:session

Chat, steering, turns and tabs — see [view:tail](#viewtail--a-session). Spec: [session.spec.ts](../../e2e/specs/session.spec.ts)

### feature:settings

Settings views — see [page:settings](#pagesettings--settings). Spec: [settings-layout.spec.ts](../../e2e/specs/settings-layout.spec.ts)

### feature:shell

App shell: dock, layout, frame — the parts every page shares. Spec: [layout.spec.ts](../../e2e/specs/layout.spec.ts)

### feature:skill-suggestions

Skill suggestion card per project in the overview's Projects tab: a recurring command
sequence and how often it ran. Anlegen opens New Session with a prepared order; the hub writes no skills. At most one new card per project and day. Spec: [skill-suggestions.spec.ts](../../e2e/specs/skill-suggestions.spec.ts)

### feature:status

The status line shows only measured values; the unknown moves to the report. Spec: [zustandssprache.spec.ts](../../e2e/specs/zustandssprache.spec.ts)

### feature:statistics

Session, turn, gate, tool and swarm statistics with time/project/host/harness slices — see [page:statistics](#pagestatistics--statistiken). Spec: [statistik.spec.ts](../../e2e/specs/statistik.spec.ts)

### feature:stt

Dictation: local speech-to-text fills the composer (Nyx FAB). Spec: [voice-local.spec.ts](../../e2e/specs/voice-local.spec.ts)

### feature:swarm

Swarms — see [page:swarms](#pageswarms--agent-swarms). Spec: [swarm.spec.ts](../../e2e/specs/swarm.spec.ts)

### feature:team

Team pairing across hubs (invite, codes, pins; Settings; needs `team.listen`). Spec: [team-pairing.spec.ts](../../e2e/specs/team-pairing.spec.ts)

### feature:terminal

Allowlisted SSH/local shell — see [page:terminal](#pageterminal--terminal). Spec: [terminal.spec.ts](../../e2e/specs/terminal.spec.ts)

### feature:vault

Notes — see [page:vault](#pagevault--notes). Spec: [vault.spec.ts](../../e2e/specs/vault.spec.ts)
### feature:vcs

VCS chips on session cards (`git`/`gl`/`gh`/`et`). Spec: [session.spec.ts](../../e2e/specs/session.spec.ts)

### feature:windows

Popout windows: session, graph, file or vault as their own window; targets survive reloads. Spec: [windows.spec.ts](../../e2e/specs/windows.spec.ts)

### feature:workspace

Archive, approvals, budget, composer flows. Spec: [workspace.spec.ts](../../e2e/specs/workspace.spec.ts)

### feature:apps

Apps as pages and own windows: a device-local list of entries (external link, embedded, Obsidian, launcher entry) with its settings under Settings → Apps, and each entry as a page under `#/apps/<uuid>` (external links open only on click; embedding needs a build-time grant); an embedding also opens in its own window, and the source stays until you decide. An Obsidian entry opens the vault from its menu entry; linked to the notes folder, every note gets "Open in Obsidian" on this device. Entries taken over from the launcher (Settings → Apps → "Take over from launcher", EPIC-P125, ADR-0167) open on the hub's computer with the launcher's own call: their page starts once per visit and reports the outcome. Specs: [apps-settings.spec.ts](../../e2e/specs/apps-settings.spec.ts), [apps-embed.spec.ts](../../e2e/specs/apps-embed.spec.ts), [apps-window.spec.ts](../../e2e/specs/apps-window.spec.ts), [apps-obsidian.spec.ts](../../e2e/specs/apps-obsidian.spec.ts), [apps-starter.spec.ts](../../e2e/specs/apps-starter.spec.ts)
