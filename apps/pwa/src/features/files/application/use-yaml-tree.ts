import { useEffect, useState } from "preact/hooks";
import { jsonNodes, type JsonNode } from "../domain/render-model.ts";

export type YamlTreeState = { node: JsonNode } | { error: string } | null;

/** YAML-Struktur: js-yaml lazy, Standard-Schema (keine Konstruktoren/Tags); Fehler werden benannt, nie geraten. `null` = lädt. */
export function useYamlTree(text: string): YamlTreeState {
  const [state, setState] = useState<YamlTreeState>(null);
  useEffect(() => {
    let alive = true;
    import("js-yaml")
      .then((y) => {
        const docs: unknown[] = [];
        y.loadAll(text, (d: unknown) => docs.push(d));
        if (alive) setState({ node: jsonNodes(docs.length === 1 ? docs[0] : docs, docs.length === 1 ? "$" : `$ (${docs.length} Dokumente)`) });
      })
      .catch((err) => alive && setState({ error: err instanceof Error ? err.message.split("\n")[0]! : "YAML-Syntaxfehler" }));
    return () => { alive = false; };
  }, [text]);
  return state;
}
