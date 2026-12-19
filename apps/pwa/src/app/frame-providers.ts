/** P112 T112.126 — Die Frames der Features gelten je App-Instanz: jedes Feature liefert einen Provider,
 * die Wurzel (`main.tsx`) legt sie um beide Hüllen (Hauptfenster und Popout). */
import { h, type ComponentChildren, type VNode } from "preact";

export type FrameProvider = (props: { children?: ComponentChildren }) => VNode;

function composeProviders(list: readonly FrameProvider[]): FrameProvider {
  return ({ children }) => list.reduceRight<VNode | ComponentChildren>((inner, Provider) => h(Provider, null, inner), children) as VNode;
}

export type FrameUse = <T extends { Provider: FrameProvider }>(feature: T) => T;

/** Sammelt die Provider der Features beim Verdrahten: `use(wireXFeature(...))` reicht das Ergebnis durch. */
export function providerCollector() {
  const list: FrameProvider[] = [];
  return {
    use<T extends { Provider: FrameProvider }>(feature: T): T {
      list.push(feature.Provider);
      return feature;
    },
    compose: () => composeProviders(list),
  };
}
