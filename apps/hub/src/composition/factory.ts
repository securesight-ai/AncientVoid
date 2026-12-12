/**
 * EPIC-P112 T112.13 — Composition-Bindung für factory.
 */
import { createFactoryFeature, defaultFactoryDeps, type FactoryFeature } from "../features/factory/index.ts";

export function wireFactory(): FactoryFeature {
  return createFactoryFeature(defaultFactoryDeps());
}
