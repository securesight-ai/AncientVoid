/**
 * P112 T112.98 — Graph: eine Instanz für Session-Fläche und Popout.
 */
import { createGraphFeature } from "../features/graph/index.ts";
import { graphApiFor } from "../features/graph/infrastructure/api.ts";
import { ctxMotionOn } from "./ui-scale.ts";

export const graphFeature = createGraphFeature({ apiFor: graphApiFor, motionAllowed: ctxMotionOn });
