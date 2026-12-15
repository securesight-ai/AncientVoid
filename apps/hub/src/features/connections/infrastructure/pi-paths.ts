import { homedir } from "node:os";
import { join } from "node:path";

/** models.json von pi: PI_CODING_AGENT_DIR gewinnt, sonst ~/.pi/agent. */
export const piModelsFile = (): string => join(process.env.PI_CODING_AGENT_DIR ?? join(homedir(), ".pi", "agent"), "models.json");
