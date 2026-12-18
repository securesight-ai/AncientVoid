/**
 * P112 T112.98 — Graph: eine Instanz für Session-Fläche und Popout.
 */
import { createGraphFeature } from "../features/graph/index.ts";
import { createGraphApiFor } from "../features/graph/infrastructure/api.ts";
import { appHttp } from "../shared/session/http.ts";
import { ctxMotionOn } from "./ui-scale.ts";

export const graphFeature = createGraphFeature({ apiFor: createGraphApiFor(appHttp), motionAllowed: ctxMotionOn });
