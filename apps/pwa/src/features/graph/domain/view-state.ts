import type { GraphGroup } from "@ancientvoid/contracts";
import type { Camera } from "./galaxy-view.ts";

export interface GalaxyViewState {
  camera: Camera;
  selected: string | null;
  system: string | null;
  twoHop: boolean;
  groups: GraphGroup[];
  /** BUG-0232: aktive Kategorie-Filter (Anzeigenamen, siehe categoriesOf). */
  cats: string[];
  deadOnly: boolean;
  errorOnly: boolean;
}
