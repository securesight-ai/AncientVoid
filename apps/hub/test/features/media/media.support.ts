import { spawnSync } from "node:child_process";
import { join } from "node:path";

export const FIXTURE = join(import.meta.dirname, "../../../../../apps/hub/test/fixtures/media/slides.mp4");

// ADR-0002-Muster: die Job-Tests fahren echte ffmpeg/ffprobe/tesseract — fehlen sie, sichtbarer Skip.
export const has = (cmd: string) => spawnSync("sh", ["-c", `command -v ${cmd}`]).status === 0;

export const hasMediaTools = has("ffmpeg") && has("ffprobe") && has("tesseract");

/** whisper-server stand-in: verbose_json with segments for the fixture's three sentences. */
export function whisperFake(calls: string[], opts: { block?: boolean } = {}): typeof fetch {
  return (async (_url: string, init?: RequestInit) => {
    calls.push(Buffer.from(init?.body as Buffer).toString("latin1").match(/name="language"\r\n\r\n(\w+)/)?.[1] ?? "?");
    if (opts.block) {
      if (init?.signal?.aborted) throw new Error("abgebrochen");
      await new Promise((_, reject) => init?.signal?.addEventListener("abort", () => reject(new Error("abgebrochen")), { once: true }));
    }
    return new Response(
      JSON.stringify({
        detected_language: "de",
        segments: [
          { start: 0.1, end: 3, text: " Starte eine neue Session mit Codex." },
          { start: 6.1, end: 9.8, text: " Führe bitte die Tests mit npm test aus." },
          { start: 12.1, end: 15.5, text: " Der Worktree liegt unter data worktrees." },
          { start: 16, end: 16.5, text: " [Musik]" },
        ],
      }),
      { status: 200 },
    );
  }) as unknown as typeof fetch;
}

export function modelFake(calls: string[]): typeof fetch {
  return (async (_url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as { messages: { content: string }[] };
    calls.push(body.messages[1]!.content);
    const content = JSON.stringify({
      summary: "Ein Video über Sessions, Tests und Worktrees.",
      keyPoints: ["Session mit Codex starten", "Tests mit npm test", "Worktree prüfen"],
      chapters: [
        { start: "0:00", title: "Installation", summary: "Eine Session wird gestartet." },
        { start: "0:06", title: "Tests", summary: "npm test läuft." },
        { start: "0:12", title: "Worktree", summary: "Der Worktree wird geprüft." },
      ],
    });
    return new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });
  }) as unknown as typeof fetch;
}
