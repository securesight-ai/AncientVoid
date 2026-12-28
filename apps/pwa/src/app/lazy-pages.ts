/** Seiten, die erst beim Öffnen (oder im Leerlauf danach) geladen werden. Handy (`App`) und PC (`ToolPane`) teilen sie. */
import { lazyView } from "./lazy-view.tsx";

export const ListSettings = lazyView(() => import("./shell/ListSettings.tsx").then((m) => m.ListSettings));
export const DesktopPage = lazyView(() => import("../features/desktop/presentation/DesktopPage.tsx").then((m) => m.DesktopPage));
export const MediaAnalysePage = lazyView(() => import("../features/media/presentation/MediaAnalysePage.tsx").then((m) => m.MediaAnalysePage));
export const VaultTabs = lazyView(() => import("../features/vault/presentation/VaultTabs.tsx").then((m) => m.VaultTabs));
export const SwarmsPane = lazyView(() => import("../features/swarm/presentation/SwarmsPane.tsx").then((m) => m.SwarmsPane));
export const FabricPane = lazyView(() => import("../features/fabric/presentation/FabricPane.tsx").then((m) => m.FabricPane));
export const AutomationsPane = lazyView(() => import("../features/automations/presentation/AutomationsPane.tsx").then((m) => m.AutomationsPane));
export const ReleaseNotesPage = lazyView(() => import("../features/release-notes/presentation/ReleaseNotesPage.tsx").then((m) => m.ReleaseNotesPage));
export const PentestPage = lazyView(() => import("../features/pentest/presentation/PentestPage.tsx").then((m) => m.PentestPage));
export const MockupsPage = lazyView(() => import("../features/mockups/presentation/MockupsPage.tsx").then((m) => m.MockupsPage));
export const StatisticsPage = lazyView(() => import("../features/statistics/presentation/StatisticsPage.tsx").then((m) => m.StatisticsPage));
