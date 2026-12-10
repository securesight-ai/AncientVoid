import {
  buildFileGraph as buildFileGraphWithIo,
  type GraphScanOptions,
} from "../application/scan.ts";
import { diagnoseGraph as diagnoseGraphWithIo, type TscProvider } from "../application/diagnose.ts";
import type { GraphReport } from "@ancientvoid/contracts";
import { createNodeGraphIo } from "./node-io.ts";

const io = createNodeGraphIo();

/**
 * Produktions-Bindung: application-Verfahren + node-GraphIo.
 * Tests und die Feature-Fabrik nutzen diese gebundenen Einstiege.
 */
export function buildFileGraph(root: string, opts: GraphScanOptions = {}): Promise<GraphReport> {
  return buildFileGraphWithIo(root, opts, io);
}

export function diagnoseGraph(
  root: string,
  paths: readonly string[],
  opts: { trusted: boolean; tsc?: TscProvider },
): ReturnType<typeof diagnoseGraphWithIo> {
  return diagnoseGraphWithIo(root, paths, opts, io);
}
