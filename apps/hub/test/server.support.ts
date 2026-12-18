import { it } from "vitest";
import { defaultSearchIo, isQmdAvailable } from "../src/features/search/index.ts";

// T3.8: real HTTP routes, real `qmd`, gated the same way as
// apps/hub/test/search.test.ts's own tests — see that file's doc
// comment for why (an unusual, not-guaranteed-installed dependency).
const hasQmd = await isQmdAvailable(defaultSearchIo());

export const itQmd = (hasQmd ? it : it.skip) as typeof it;
