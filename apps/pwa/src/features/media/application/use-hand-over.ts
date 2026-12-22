import { useMediaFrame } from "./frame-context.ts";
import { NEW_SESSION_HASH, sessionHash } from "../domain/hand-over-target.ts";

/** Ergebnis einer Analyse als Anhang an eine Session geben (`target` = "new" oder Session-ID) und dorthin wechseln. */
export function useHandOver(attachmentId: string | null | undefined) {
  const { media, handOver } = useMediaFrame();
  return async (target: string) => {
    if (!attachmentId) return;
    const record = await media.attachment(attachmentId);
    handOver(target, record);
    location.hash = target === "new" ? NEW_SESSION_HASH : sessionHash(target);
  };
}
