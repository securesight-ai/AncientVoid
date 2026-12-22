/**
 * EPIC-P112 T112.143 — der Prompt-Eingang als reine Regel: was vom Auftrag im Journal steht und wann
 * Anhänge in den Text fallen. Titel und Ursprung der Session kommen aus dem Text oder dem Journal (session-state.ts).
 */
import { promptWithAttachments, type EmittedEvent, type HarnessFeatures, type PromptAttachment } from "@ancientvoid/contracts";

/**
 * Der Auftrag im Journal: Text und Akteur, die Anhänge nur als Verweis — Pfad und ausgelesener Text
 * bleiben draußen (K5); der Adapter bekommt sie auf eigenem Weg.
 */
export function promptEvent(text: string, actor: string | undefined, attachments: readonly PromptAttachment[] | undefined): EmittedEvent {
  const refs = attachments?.map((a) => ({ id: a.id, name: a.name, mimeType: a.mimeType, kind: a.kind, bytes: a.bytes, method: a.method }));
  return {
    type: "user",
    summary: text.slice(0, 200) || `${refs?.length ?? 0} Anhang/Anhänge`,
    payload: { kind: "session.prompt", text, actor: actor ?? null, ...(refs && refs.length > 0 ? { attachments: refs } : {}) },
  };
}

/** Ein Adapter ohne Bild- und Datei-Fähigkeit bekommt die Anhänge als Text im Prompt; sonst bleibt der Eingang. */
export function promptForAdapter<T extends { text: string; attachments?: PromptAttachment[] | undefined }>(input: T, features: HarnessFeatures | undefined): T {
  if (!input.attachments || input.attachments.length === 0) return input;
  if (features?.images || features?.files) return input;
  const { attachments, ...rest } = input;
  return { ...rest, text: promptWithAttachments(input.text, attachments) } as T;
}
