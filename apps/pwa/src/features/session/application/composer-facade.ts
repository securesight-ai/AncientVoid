/** Slash-Befehl, wie der Composer ihn anbietet — Composer selbst kommt über den Session-Frame (T112.67). */
export type SlashCommand = {
  name: string;
  description: string;
  scope: "start" | "steer" | "both";
};
