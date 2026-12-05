import { useSessionTailModel } from "../application/session-tail-model.ts";
import { useSessionTailDerived } from "./session-tail-derived.ts";

/** Shared destructure of SessionTail model + derived fields for presentation. */
export function useViewModel() {
  const m = useSessionTailModel();
  const d = useSessionTailDerived(m);
  return { m, d, ...m, ...d };
}
