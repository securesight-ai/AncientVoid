import { useEffect, useState } from "preact/hooks";
import type { TreeListing } from "@ancientvoid/contracts";
import { rootTarget, type FilesRoot } from "../domain/files-model.ts";
import { useFilesFrame } from "./frame-context.ts";

/** Branch/Checkout der gewählten Root (Kopf der Seitenleiste); ohne Root oder bei Fehler `null`. Neu geladen, wenn sich `rKey` ändert. */
export function useTreeIdentity(root: FilesRoot | null | undefined, rKey: string): TreeListing["identity"] | null {
  const filesFrame = useFilesFrame();
  const [identity, setIdentity] = useState<TreeListing["identity"] | null>(null);
  useEffect(() => {
    if (!root) return setIdentity(null);
    let alive = true;
    filesFrame.apiFor(root.hostId).codeTree(rootTarget(root), "", 0, false).then((l) => alive && setIdentity(l.identity)).catch(() => alive && setIdentity(null));
    return () => {
      alive = false;
    };
  }, [rKey]);
  return identity;
}
