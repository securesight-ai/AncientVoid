# Referenz: Hub-Config-Felder

**Art:** referenz

> Generiert von `scripts/gen-reference.mjs` (`npm run docs:reference`) aus dem zod-Schema `HubConfig` in `apps/hub/src/composition/config.ts`.
> Nicht von Hand bearbeiten — `npm run check:context` scheitert bei veraltetem Stand.

Felder von `hub.config.json`; Erklärung und Beispiele: [`configuration.md`](configuration.md). Typ und Default stammen aus dem Schema, **nicht** aus der Doku.

| Feld | Typ | Default |
|---|---|---|
| `dataDir` | string | "./data" |
| `hostId` | string | — |
| `hostLabel` | string | — |
| `server.host` | string | "127.0.0.1" |
| `server.port` | integer | 7373 |
| `server.enforceTailnetIdentity` | boolean | false |
| `server.pwaDir` | string | — |
| `server.accessPaths` | array<object> | [] |
| `adapters` | array<object> | [] |
| `reportServices` | array<object> | [] |
| `loops` | array<object> | [] |
| `secretsFile` | string | — |
| `broker.configDir` | string | "/etc/ancientvoid-broker" |
| `broker.socket` | string | "/run/ancientvoid-broker/control.sock" |
| `accessWatch.enabled` | boolean | true |
| `accessWatch.home` | string | — |
| `accessWatch.roots` | array<string> | [] |
| `accessWatch.intervalMinutes` | integer | 15 |
| `darkFactory.enabled` | boolean | false |
| `darkFactory.projects` | array<string> | [] |
| `darkFactory.maxRunsPerDay` | integer | 3 |
| `darkFactory.maxMergesPerDay` | integer | 3 |
| `darkFactory.maxDiffLines` | integer | 800 |
| `darkFactory.maxRepairAttempts` | integer | 3 |
| `darkFactory.requiredChecks` | array<string> | ["verify"] |
| `darkFactory.baseBranch` | string | "main" |
| `darkFactory.ciTimeoutMinutes` | integer | 60 |
| `darkFactory.reviewTimeoutMinutes` | integer | 120 |
| `darkFactory.triggerPollSeconds` | integer | 60 |
| `darkFactory.promotion` | "auto" \\| "shadowed" \\| "ask" | — |
| `darkFactory.merge` | boolean | — |
| `darkFactory.agentCommand` | string | — |
| `workerRunner` | "tmux" \\| "process" | "tmux" |
| `projectRoots` | array<string> | [] |
| `artifactImportRoots` | array<string> | [] |
| `projectIgnore` | array<string> | [] |
| `requireStepApprovals` | boolean | false |
| `defaultPermissionMode` | string | "auto" |
| `toolApprovalTimeoutMs` | integer | 600000 |
| `toolApprovals` | "ask" \\| "auto" | "ask" |
| `autoResumeInterrupted` | boolean | true |
| `sessionRules.enabled` | boolean | false |
| `secondOpinionTimeoutMinutes` | integer | 10 |
| `steerWaitMs` | integer | 30000 |
| `browserOrigins` | array<string> | [] |
| `browserHeadless` | boolean | true |
| `devices.sdkRoot` | string | — |
| `devices.avdHome` | string | — |
| `devices.avdAllowlist` | array<string> | [] |
| `devices.maxEmulators` | integer | 1 |
| `devices.kvmPath` | string | — |
| `devices.setup.jdkUrl` | string | — |
| `devices.setup.toolsUrl` | string | — |
| `devices.setup.packages` | array<string> | — |
| `ocr.tessdataDir` | string | — |
| `actions` | array<object> | [] |
| `forge.gitlab.command` | string | "glab" |
| `forge.gitlab.host` | string | — |
| `forge.gitlab.tokenFile` | string | — |
| `forge.github.tokenFile` | string | — |
| `issues.repo` | string | — |
| `issues.tokenFile` | string | — |
| `issues.triggerLabel` | string | "session" |
| `issues.adapter` | string | — |
| `issues.project` | string | — |
| `issues.model` | string | — |
| `issues.pollIntervalMs` | integer | 60000 |
| `assistant.model.url` | string | — |
| `assistant.model.model` | string | "qwen3-coder" |
| `assistant.model.apiKeyFile` | string | — |
| `stt.url` | string | — |
| `stt.engine` | string | "whisper.cpp large-v3-turbo" |
| `stt.language` | string | "de" |
| `stt.vocabulary` | string | "AncientVoid, Session, Codex, Claude, opencode, TypeScrip… |
| `stt.timeoutMs` | integer | 30000 |
| `stt.streaming.url` | string | — |
| `stt.streaming.apiKeyFile` | string | — |
| `stt.streaming.endpointingMs` | integer | 800 |
| `stt.streaming.engine` | string | — |
| `media.enabled` | boolean | true |
| `media.ytDlp` | string | "yt-dlp" |
| `media.keepSource` | boolean | false |
| `media.maxDurationSec` | integer | 1800 |
| `media.maxBytes` | integer | 524288000 |
| `media.maxFrames` | integer | 24 |
| `media.vision.url` | string | — |
| `media.vision.model` | string | — |
| `media.vision.apiKeyFile` | string | — |
| `player.enabled` | boolean | true |
| `player.command` | string | "cliamp" |
| `player.startDaemon` | boolean | true |
| `push.subject` | string | "https://github.com/securesight-ai/AncientVoid" |
| `push.preferredHosts` | array<string> | [] |
| `gatekeeper.enabled` | boolean | true |
| `gatekeeper.model.url` | string | — |
| `gatekeeper.model.model` | string | "qwen3-coder" |
| `gatekeeper.model.apiKeyFile` | string | — |
| `gatekeeper.timeoutMs` | integer | 8000 |
| `gatekeeper.minConfidence` | number | 0.8 |
| `webauthn.rpId` | string | "localhost" |
| `webauthn.rpName` | string | "AncientVoid" |
| `webauthn.origin` | string | "http://localhost:7373" |
| `dailyCapUsd` | number \\| null | null |
| `reportingSinks` | array<object> | [] |
| `discovery.claudeDir` | string | — |
| `discovery.claudeCommand` | string | "claude" |
| `discovery.cursorUserDir` | string | — |
| `discovery.opencodeDataDir` | string | — |
| `discovery.piDir` | string | — |
| `discovery.ompDir` | string | — |
| `discovery.makiDir` | string | — |
| `discovery.codexDir` | string | — |
| `discovery.hermesDir` | string | — |
| `discovery.copilotDir` | string | — |
| `hostMetrics.enabled` | boolean | true |
| `hostMetrics.intervalSec` | integer | 5 |
| `hostMetrics.mergePeers` | boolean | true |
| `hostMetrics.sshHosts` | array<object> | [] |
| `hostMetrics.externalSources` | array<object> | [] |
| `netz.enabled` | boolean | true |
| `netz.intervalSec` | integer | 60 |
| `netz.mergePeers` | boolean | true |
| `netz.peersIntervalSec` | integer | 60 |
| `netz.sshHosts` | array<object> | [] |
| `netz.restic` | array<object> | [] |
| `netz.sollDatei` | string | — |
| `netz.traum.enabled` | boolean | true |
| `netz.traum.stunde` | integer | 4 |
| `netz.traum.autofix` | boolean | false |
| `netz.traum.berichtOrdner` | string | — |
| `aiMetrics.intervalSec` | integer | 10 |
| `aiMetrics.windowSec` | integer | 900 |
| `aiMetrics.retentionSamples` | integer | 5400 |
| `aiMetrics.hostProbe` | boolean | true |
| `aiMetrics.servers` | array<object> | [] |
| `aiMetrics.mergePeers` | boolean | true |
| `aiMetrics.probeKnown` | boolean | true |
| `accountQuota` | array<object> | [] |
| `inference.intervalSec` | integer | 2 |
| `inference.windowHours` | integer | 72 |
| `inference.minReadPrefill` | integer | 4000 |
| `inference.engines` | array<object> | [] |
| `inference.gate.engines` | array<object> | [] |
| `pentest.enabled` | boolean | true |
| `pentest.backendUrl` | string | — |
| `pentest.credentialsFile` | string | — |
| `pentest.probeIntervalMs` | integer | 30000 |
| `pentest.jobTimeoutMs` | integer | 310000 |
| `pentest.windowHours` | integer | 720 |
| `pentest.targets` | array<object> | [] |
| `pentest.tools` | array<object> | [{"tool":"nmap","risky":false}] |
| `pentest.backends` | array<object> | [] |
| `terminals` | array<object> | [] |
| `team.listen` | object \\| null | null |
| `team.dialTimeoutMs` | integer | 10000 |
| `team.maxTeams` | integer | 8 |
| `chat` | object \\| null | null |
| `terminalAutodetect` | boolean | true |
