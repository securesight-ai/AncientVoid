import type { ApprovalRequest, FleetHost, SessionRecord } from "../../shared/api.ts";
import type { LastSession } from "../../shared/session/current.ts";
import { useOverview } from "./application/useOverview.ts";
import { DashboardView } from "./presentation/DashboardView.tsx";

export { formatUsd } from "./domain/format.ts";
export { formatWindow } from "./application/format-window.ts";

export interface DashboardProps {
  sessions: SessionRecord[];
  /** EPIC-P6: the fleet's hosts; more than one groups the overview by host. */
  hosts?: FleetHost[];
  onOpen: (session: SessionRecord, opts?: { newTile?: boolean; seq?: number }) => void;
  /** T2.6: pending approval-queue count. */
  pendingApprovals?: number;
  /** EPIC-P43 T43.3: die offenen Anfragen dieses Hubs. */
  approvals?: ApprovalRequest[];
  onOpenApprovals?: () => void;
  /** EPIC-P23 T23.1: last session on this device. */
  lastSession?: LastSession | null;
  /** EPIC-P57 T57.9: Testadapter „dummy“ registriert. */
  probeAvailable?: boolean;
  /** EPIC-P86 T86.7: Session-Id → Kachelnummer. */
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
