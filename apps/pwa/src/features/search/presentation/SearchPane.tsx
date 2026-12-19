import { useMemo, useState } from "preact/hooks";
import { useSearchFrame } from "../application/frame-context.ts";
import { useSearch } from "../application/use-search.ts";
import { DocOverview } from "./DocOverview.tsx";
import { DocViewer } from "./DocViewer.tsx";
import { SearchControls } from "./SearchControls.tsx";
import { SearchResults, type DocTarget } from "./SearchResults.tsx";

export function SearchPane({
  project,
  sessionId,
  hostId,
  onJumpToSeq,
}: {
  project: string;
  sessionId: string;
  hostId: string | null;
  onJumpToSeq?: (seq: number) => void;
}) {
  const searchFrame = useSearchFrame();
  const api = useMemo(() => searchFrame.api.forHost(hostId), [hostId]);
  const search = useSearch(api, project);
  const [viewing, setViewing] = useState<DocTarget | null>(null);
  return (
    <div class="search-pane">
      <SearchControls search={search} />
      <SearchResults search={search} sessionId={sessionId} onJumpToSeq={onJumpToSeq} onView={setViewing} />
      {!search.res && <DocOverview docs={search.docs} onView={setViewing} />}
      {viewing && <DocViewer api={api} project={viewing.project ?? project} path={viewing.path} snippet={viewing.snippet} onClose={() => setViewing(null)} />}
    </div>
  );
}
