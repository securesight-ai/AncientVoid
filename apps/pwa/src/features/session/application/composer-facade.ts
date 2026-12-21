/** Slash-Befehl, wie der Composer ihn anbietet — Composer selbst kommt über den Session-Frame (T112.67). */
export type SlashCommand = {
  name: string;
  description: string;
  scope: "start" | "steer" | "both";
};

/** Ereignis, aus dem der Composer den Prompt-Verlauf füllt: er liest nur Typ und Payload. */
export type PromptEreignis = { type: string; payload?: unknown };
