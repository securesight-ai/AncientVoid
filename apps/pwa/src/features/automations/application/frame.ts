/** P112 T112.90 — injizierte Ports für automations. */
import type { AutomationCachePort, AutomationsApiPort, AutomationsShell } from "./ports.ts";

export type AutomationsFrame = { api: AutomationsApiPort; cache: AutomationCachePort; shell: AutomationsShell };
