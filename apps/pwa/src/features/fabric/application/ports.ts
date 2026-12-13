import type { FabricProjectSummary, FabricProjectView } from "@ancientvoid/contracts";

/** Port: Fabric-HTTP ohne shared/api. */
export interface FabricClient {
  fabricList: () => Promise<FabricProjectSummary[]>;
  fabricGet: (id: string) => Promise<FabricProjectView>;
  fabricStop: (id: string) => Promise<FabricProjectView>;
  fabricResume: (id: string) => Promise<FabricProjectView>;
  fabricCancel: (id: string) => Promise<FabricProjectView>;
}
