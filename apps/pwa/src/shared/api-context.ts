import { hubApi, type HubApi } from "./api.ts";
import { createApiContext } from "../_p101_extract/session/context.ts";

/** EPIC-P6: bound here so shared/session/context stays free of api.ts. */
export const { ApiContext, useApi } = createApiContext<HubApi>(hubApi);
