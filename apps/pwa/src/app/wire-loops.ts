/**
 * P112 T112.97 — Loops: eine Instanz für Session-Fläche und New-Session.
 */
import { appHttp } from "../shared/session/http.ts";
import { h } from "preact";
import { createLoopsFeature } from "../features/loops/index.ts";
import { hostApi } from "./api.ts";
import type { SessionLoopsKit } from "../features/session/application/frame.ts";

export const loopsFeature = createLoopsFeature({ http: appHttp, catalogFor: hostApi });

export function wireLoopsFeature(): SessionLoopsKit {
  return {
    deriveLoopView: loopsFeature.deriveLoopView,
    loopPaused: loopsFeature.loopPaused,
    LoopBadge: (props) => h(loopsFeature.LoopBadge, props),
    LoopPanel: (props) => h(loopsFeature.LoopPanel, props),
  };
}
