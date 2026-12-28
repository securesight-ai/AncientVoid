import { useState } from "preact/hooks";
import type { Companion } from "../domain/companion.ts";
import { useNyxFrame } from "./frame-context.ts";

export function useCompanionFiles(item: Companion, setItem: (next: Companion) => void) {
  const { gallery } = useNyxFrame();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  async function run(action: () => void | Promise<void>) {
    setBusy(true);
    setError(false);
    try { await action(); } catch { setError(true); } finally { setBusy(false); }
  }
  const upload = (file: File) => run(async () => setItem(await gallery.importCompanion(file)));
  const replace = (index: number, files: File[]) => run(async () => setItem({ ...item, image: await gallery.replaceFrames(item.image, index, files) }));
  return { busy, error, run, upload, replace, gallery };
}
