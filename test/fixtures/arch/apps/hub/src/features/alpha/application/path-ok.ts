import { join } from "node:path";
import type { InspectOptions } from "node:util";

export const ok = (a: string, b: string, _opts?: InspectOptions) => join(a, b);
