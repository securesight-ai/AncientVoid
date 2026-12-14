/**
 * P112 T112.97 — Loops: eine Instanz für Session-Fläche und New-Session.
 */
import { h } from "preact";
import { createLoopsFeature } from "../features/loops/index.ts";
import { hostApi } from "../features/session/session-deps.ts";
import type { SessionLoopsKit } from "../features/session/application/frame.ts";

export const loopsFeature = createLoopsFeature({ catalogFor: hostApi });

type PanelProps = Parameters<typeof loopsFeature.LoopPanel>[0];
type LoopView = PanelProps["view"];

/** Die Session kennt nur den Ausschnitt der Loop-Sicht, den sie selbst liest; hier ist die volle wieder da. */
export function wireLoopsFeature(): SessionLoopsKit {
  return {
    deriveLoopView: loopsFeature.deriveLoopView,
    loopPaused: (view, status) => loopsFeature.loopPaused(view as LoopView, status),
    LoopBadge: (props) => h(loopsFeature.LoopBadge, { ...props, view: props.view as LoopView }),
    LoopPanel: (props) => h(loopsFeature.LoopPanel, props as PanelProps),
  };
}
