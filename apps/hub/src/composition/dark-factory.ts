/**
 * EPIC-P112 T112.24 — Composition verdrahtet die dark-factory-Tür (D4).
 * Port `fabric` zeigt auf features/fabric (domain), Config-Schema auf
 * infrastructure, `entire` auf das Hub-Feature.
 */
import { resolve } from "node:path";
import {
  createDarkFactoryFeature,
  defaultDarkFactoryIo,
  DarkFactory as DarkFactoryService,
  DarkTriggers,
  darkTrails,
  type DarkFactoryDeps,
  type DarkFactoryIo,
} from "../features/dark-factory/index.ts";
import { DarkFactoryConfig } from "../features/dark-factory/infrastructure/config-schema.ts";
import type { DarkConfigSchema, DarkFabric } from "../features/dark-factory/application/ports.ts";
import { buildSingleFactoryPlan } from "../features/fabric/domain/single-factory.ts";
import { migrateLegacyDarkMerge, shadowAllowsMerge } from "../features/fabric/domain/shadow.ts";
import { wireEntire } from "./entire.ts";
import type { wireAutomations } from "./automations.ts";

const fabric: DarkFabric = { buildSingleFactoryPlan, migrateLegacyDarkMerge, shadowAllowsMerge };
const configSchema: DarkConfigSchema = DarkFactoryConfig;

export interface DarkFactoryWiring {
  dataDir: string;
  configPath: string;
  /** `dead`: die Session arbeitet nie mehr; wird erst zur Laufzeit gefragt (`sessions` entsteht später). */
  sessionState: DarkFactoryDeps["sessionState"];
  logger: { info(message: string): void; warn(message: string, fields?: Record<string, unknown>): void };
  /** Tests können den Port überschreiben; Production: defaultDarkFactoryIo(). */
  io?: DarkFactoryIo;
}

/** ADR-0129: Bremsen der Dark Factory; Dark-Läufe erscheinen als Entire-Trail (ADR-0132). */
export function wireDarkFactory(wiring: DarkFactoryWiring): DarkFactoryService {
  const { dataDir, configPath, sessionState, logger } = wiring;
  return createDarkFactoryFeature({
    root: resolve(dataDir, "dark"),
    configPath,
    fabric,
    configSchema,
    sessionState,
    linkTrail: darkTrails(wireEntire({ dataDir, logger })),
    log: (line) => logger.info(`dark factory: ${line}`),
    io: wiring.io ?? defaultDarkFactoryIo(),
  });
}

/** Die gebundene Klasse unter dem Namen, den core bisher exportiert hat — nur für die eingefrorenen Tests (kein Produktivcode). */
export class DarkFactory extends DarkFactoryService {
  constructor(deps: Omit<DarkFactoryDeps, "fabric" | "configSchema" | "io"> & { io?: DarkFactoryIo }) {
    super({ ...deps, fabric, configSchema, io: deps.io ?? defaultDarkFactoryIo() });
  }
}

type AutomationsPort = Pick<ReturnType<typeof wireAutomations>, "eventSubscriptions" | "fireEvent">;

/** EPIC-P91 T91.4: „Bug angelegt“ und „Pflicht-Check rot auf main“ lösen Dark-Läufe aus. */
export function wireDarkTriggers(input: {
  dataDir: string;
  darkFactory: DarkFactoryService;
  automations: AutomationsPort;
  logger: { info(message: string): void };
  io?: DarkFactoryIo;
}): DarkTriggers {
  const { dataDir, darkFactory, automations, logger } = input;
  return new DarkTriggers({
    root: resolve(dataDir, "dark"),
    subscriptions: () => automations.eventSubscriptions(),
    settings: () => darkFactory.settings(),
    allowsProject: (project) => darkFactory.allowsProject(project),
    busy: (project) => darkFactory.busy(project),
    fire: async (id, event) => void (await automations.fireEvent(id, event)),
    log: (line) => logger.info(`dark factory: ${line}`),
    io: input.io ?? defaultDarkFactoryIo(),
  });
}
