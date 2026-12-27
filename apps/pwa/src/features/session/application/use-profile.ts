import { useSyncExternalStore } from "preact/compat";
import { useSessionFrame } from "./frame-context.ts";

export function useProfile() {
  const { profile } = useSessionFrame().device;
  return useSyncExternalStore(profile.subscribe, profile.read, profile.read);
}
