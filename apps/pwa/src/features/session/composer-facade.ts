/** Local facade — Composer kommt über den Session-Frame (T112.67), kein Feature→Feature-Import. */
import { sessionComposer } from "./frame.ts";

export type SlashCommand = {
  name: string;
  description: string;
  scope: "start" | "steer" | "both";
};

export function Composer(props: Record<string, unknown>) {
  return sessionComposer().Composer(props);
}

export function leseVerlauf(sessionId: string): string[] {
  return sessionComposer().leseVerlauf(sessionId);
}

export function verlaufAuffrischen(sessionId: string, ereignisse: readonly unknown[]): string[] {
  return sessionComposer().verlaufAuffrischen(sessionId, ereignisse);
}

export function verlaufErweitern(sessionId: string, text: string): string[] {
  return sessionComposer().verlaufErweitern(sessionId, text);
}
