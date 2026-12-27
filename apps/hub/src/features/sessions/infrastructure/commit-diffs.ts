import { commitFiles } from "./git-diff.ts";

type CommitPart = Awaited<ReturnType<typeof commitFiles>>;

/** So viele Commits werden gleichzeitig gelesen — je Commit laufen drei git-Aufrufe. */
const PARALLEL = 6;
/** Obergrenze für gemerkte Patches; die am längsten ungenutzten gehen zuerst. */
const MAX_CACHED_CHARS = 32 * 1024 * 1024;

const cache = new Map<string, CommitPart>();
let cachedChars = 0;

/**
 * Die Diffs mehrerer Commits, in der Reihenfolge der Anfrage. Ein Commit ändert sich
 * nie, sein Diff wird deshalb gemerkt: Eine Session mit 200 Commits kostete vorher bei
 * jedem Öffnen von „Änderungen“ rund 600 git-Aufrufe nacheinander.
 */
export async function commitDiffs(projectPath: string, shas: readonly string[]): Promise<CommitPart[]> {
  const out = new Array<CommitPart>(shas.length);
  let next = 0;
  const work = async (): Promise<void> => {
    while (next < shas.length) {
      const i = next++;
      out[i] = await commitDiff(projectPath, shas[i]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(PARALLEL, shas.length) }, work));
  return out;
}

async function commitDiff(projectPath: string, sha: string): Promise<CommitPart> {
  const key = `${projectPath}\0${sha}`;
  const hit = cache.get(key);
  if (hit) {
    cache.delete(key);
    cache.set(key, hit);
    return hit;
  }
  const part = await commitFiles(projectPath, sha);
  // `files: null` heißt: git gab keine Auskunft (Zeitlimit, Fehler). Beim nächsten Mal neu fragen.
  if (part.oversize?.files === null || cache.has(key)) return part;
  cache.set(key, part);
  cachedChars += part.patch.length;
  for (const [oldest, old] of cache) {
    if (cachedChars <= MAX_CACHED_CHARS) break;
    cache.delete(oldest);
    cachedChars -= old.patch.length;
  }
  return part;
}
