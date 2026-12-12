/**
 * EPIC-P112 T112.13 — Composition-Bindung für factory.
 */
import { createFactoryFeature, type FactoryDeps, type FactoryFeature } from "../features/factory/index.ts";

export function wireFactory(): FactoryFeature {
  return createFactoryFeature({} satisfies FactoryDeps);
}
