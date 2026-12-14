import type { DesignPlan } from "@ancientvoid/contracts";
import type { DeviceSize, MockupMode, MockupScheme } from "../domain/model.ts";

export interface StageProps {
  breakpoints: DesignPlan["breakpoints"];
  device: string;
  custom: number;
  landscape: boolean;
  mode: MockupMode;
  scheme: MockupScheme;
  fontPct: number;
  setDevice: (v: string) => void;
  setCustom: (v: number) => void;
  setLandscape: (v: boolean) => void;
  setMode: (v: MockupMode) => void;
  setScheme: (v: MockupScheme) => void;
  setFontPct: (v: number) => void;
  project: string;
  setId: string;
  single: boolean;
  variants: string[];
  variant: string;
  /** Pfad der Datei für eine Variante; null = keine Datei; "" = Einzeldatei. */
  pathFor: (variant: string) => string | null;
  interactive: boolean;
  title: string;
}

export interface PaneSpec {
  key: string;
  label: string;
  path: string;
  size: DeviceSize;
}
