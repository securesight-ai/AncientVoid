/**
 * EPIC-P106 T106.65 — Config-Felder von `voice` (vorher `core/platform/config.ts`); Teilschema der Hub-Config.
 * `composition/config.ts` setzt sie zu `HubConfig` zusammen, in unveränderter Feldreihenfolge.
 */
import { z } from "zod";

export const voiceConfig = {
  /** T10.2 (ADR-0028): local speech-to-text (whisper.cpp server on own
   * hardware). Absent → the PWA falls back to the browser's recognizer and
   * says that it is a cloud service. */
  stt: z
    .object({
      url: z.string().url(),
      engine: z.string().default("whisper.cpp large-v3-turbo"),
      language: z.string().default("de"),
      vocabulary: z
        .string()
        .max(1000)
        .default(
          "AncientVoid, Session, Codex, Claude, opencode, TypeScript, JavaScript, Vitest, pytest, npm, pnpm, Pull Request, Branch, main, Rebase, Merge, Commit, Push, Worktree, Git Status, Diff, Build, Deploy, Logs, Cache, Cloud, Adapter, Hub, Tailnet, PWA, API, WebSocket, Service Worker, Docker, Container, llama.cpp, Gatekeeper, Readme, Doku, Kontingent, Unit-Test, Bug, Refactoring.",
        ),
      timeoutMs: z.number().int().min(1000).max(120_000).default(30_000),
      /** T12.10 (ADR-0032): optional local PCM16 streaming endpoint. */
      streaming: z.object({
        url: z.string().url(),
        apiKeyFile: z.string().optional(),
        endpointingMs: z.number().int().min(100).max(5_000).default(800),
        /** Name der Streaming-Erkennung, damit das Endtranskript den richtigen
         *  Erkennungsnamen traegt (Default bleibt die bisherige Bezeichnung). */
        engine: z.string().max(120).optional(),
      }).optional(),
    })
    .optional(),
};
