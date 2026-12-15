import { it } from "vitest";
import { isQmdAvailable } from "../src/features/search/index.ts";

// T3.8: real HTTP routes, real `qmd`, gated the same way as
// apps/hub/test/search.test.ts's own tests — see that file's doc
// comment for why (an unusual, not-guaranteed-installed dependency).
export const hasQmd = await isQmdAvailable();

export const itQmd = (hasQmd ? it : it.skip) as typeof it;
