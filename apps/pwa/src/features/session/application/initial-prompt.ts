import type { SessionClient } from "./ports.ts";

/** Der Live-Ausschnitt kann den ersten Zug längst verloren haben. */
export async function initialPrompt(api: Pick<SessionClient, "events" | "eventBlob">, id: string, lastSeq: number): Promise<string | null> {
  let after = 0;
  do {
    const page = await api.events(id, after, 100);
    const first = page.find((event) => event.type === "user");
    if (first) {
      let payload = first.payload;
      if (first.blobRef && (payload as { truncated?: boolean })?.truncated) {
        payload = JSON.parse(await api.eventBlob(id, first.blobRef));
      }
      const text = (payload as { text?: unknown })?.text;
      return typeof text === "string" && text.length > 0 ? text : null;
    }
    const next = page.at(-1)?.seq;
    if (!next || next <= after) break;
    after = next;
  } while (after < lastSeq);
  return null;
}
