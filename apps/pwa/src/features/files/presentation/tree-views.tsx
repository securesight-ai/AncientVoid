import { t } from "../../../shared/i18n/index.ts";
import { useState } from "preact/hooks";
import { EmptyState } from "../../../shared/ui/index.ts";
import type { JsonNode } from "../domain/render-model.ts";
import { useYamlTree } from "../application/use-yaml-tree.ts";
import { tFiles } from "../i18n.ts";

export function JsonTree({ node, open }: { node: JsonNode; open: boolean }) {
  const [expanded, setExpanded] = useState(open);
  if (!node.children) return <div class="json-leaf"><span class="json-key">{node.key}</span>: <span class={`json-${node.kind}`}>{node.preview}</span></div>;
  return (
    <div class="json-branch">
      <button type="button" class="json-toggle" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        {expanded ? "▾" : "▸"} <span class="json-key">{node.key}</span> <span class="dim">{node.preview}</span>
      </button>
      {expanded && <div class="json-children">{node.children.map((c, k) => <JsonTree key={k} node={c} open={false} />)}</div>}
    </div>
  );
}

/** YAML-Struktur: js-yaml lazy, Standard-Schema (keine Konstruktoren/Tags); Fehler werden benannt, nie geraten. */
export function YamlTree({ text }: { text: string }) {
  const state = useYamlTree(text);
  if (!state) return <EmptyState text={t("common.loading")} />;
  if ("error" in state) return <div class="files-error" role="status">{tFiles("files.no_valid_yaml")} {state.error}{tFiles("files.text_unchanged")}</div>;
  return <div class="json-view" data-testid="yaml-view"><JsonTree node={state.node} open /></div>;
}
