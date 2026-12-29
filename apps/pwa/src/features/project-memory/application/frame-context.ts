import { createContext } from "preact";
import { useContext } from "preact/hooks";
import type { ProjectMemoryFrame } from "./frame.ts";

/** Die Verdrahtung dieser App-Instanz; gesetzt vom Provider, den `createProjectMemoryFeature` liefert. */
export const ProjectMemoryFrameContext = createContext<ProjectMemoryFrame | null>(null);

export function useProjectMemoryFrame(): ProjectMemoryFrame {
  const frame = useContext(ProjectMemoryFrameContext);
  if (!frame) throw new Error("project-memory not wired");
  return frame;
}
