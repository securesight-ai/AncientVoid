import type { LastSession } from "../../../shared/session/current.ts";
import type { OverviewApproval, OverviewHost, OverviewSession } from "../application/ports.ts";
import { useOverview } from "../application/useOverview.ts";
import { DashboardView } from "./DashboardView.tsx";

export interface DashboardProps {
  sessions: OverviewSession[];
  hosts?: OverviewHost[];
  onOpen: (session: OverviewSession, opts?: { newTile?: boolean; seq?: number }) => void;
  pendingApprovals?: number;
  approvals?: OverviewApproval[];
  onOpenApprovals?: () => void;
  lastSession?: LastSession | null;
  probeAvailable?: boolean;
  tileNos?: Map<string, number>;
}

/**
 * T1.5 Monitor-Dashboard — Composition (T101.26).
 * Hooks in application/, Karten in presentation/.
 */
export function Dashboard(props: DashboardProps) {
  const model = useOverview(props);
  return <DashboardView {...model} />;
}
