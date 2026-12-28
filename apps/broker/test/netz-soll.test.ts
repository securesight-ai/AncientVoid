/**
 * EPIC-P110 T110.6 (ADR-0139): the Netz-Cockpit's target file under the broker — what the install and
 * edit scripts promise, held here as text, since the container run (test/container/run.sh) proves the
 * behaviour only on demand. The skeleton's validity is proven on the hub's side (soll-datei.test.ts).
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const script = (name: string) => readFile(join(import.meta.dirname, "../install", name), "utf8");
const place = (text: string, needle: string): number => {
  const at = text.indexOf(needle);
  if (at === -1) throw new Error(`fehlt: ${needle}`);
  return at;
};

describe("the Netz-Cockpit's target file (EPIC-P110 T110.6)", () => {
  it("edit.sh netz checks a new version as the hub's account before it takes the place", async () => {
    const edit = await script("edit.sh");
    expect(edit).toContain("netz) file=$CONF/netz-soll.yaml");
    // Without a check: refuse before any editor opens.
    expect(place(edit, "kein Prüfer eingetragen")).toBeLessThan(place(edit, 'editor "$tmp/netz-soll.yaml"'));
    // The copy the editor changes is not the file; the check runs as the hub's account, through node.
    expect(edit).toContain('cp "$file" "$tmp/netz-soll.yaml"');
    expect(edit).toContain('runuser -u "$user" -- env -i PATH=/usr/bin:/bin /usr/bin/node "$pruefer" "$tmp/netz-soll.yaml"');
    // Only after the check: the place, with the owner and mode of the broker's files, and the access.
    const check = place(edit, 'runuser -u "$user"');
    expect(place(edit, 'install -m 0640 -o root -g "$ACCOUNT" "$tmp/netz-soll.yaml" "$file"')).toBeGreaterThan(check);
    expect(edit).toContain('setfacl -m "u:$user:r" "$file"');
    expect(edit).toContain('setfacl -m "u:$user:x" "$CONF"');
    // The copy in /run goes away on every exit.
    expect(edit).toMatch(/trap 'rm -rf "\$tmp"' EXIT INT TERM/);
    // A no is a no: the loop ends with the file unchanged, never by installing.
    expect(edit).toContain('*) die "netz-soll.yaml unverändert" ;;');
  });

  it("install.sh creates the file once, checks --checkout before changing anything, and opens it for the hub's account alone", async () => {
    const install = await script("install.sh");
    expect(install).toContain('if [ ! -e "$CONF/netz-soll.yaml" ]; then');
    expect(place(install, '[ -z "$checkout" ] || [ -f "$checkout/$PRUEFER_NAME" ] || die')).toBeLessThan(place(install, 'rm -rf "$LIB"'));
    expect(install).toContain('setfacl -m "u:$user:x" "$CONF"');
    expect(install).toContain('setfacl -m "u:$user:r" "$CONF/netz-soll.yaml"');
    // The account's own copy is taken over only when the check accepts it — the same check, as that account.
    expect(install).toContain('runuser -u "$user" -- env -i PATH=/usr/bin:/bin "$NODE" "$(cat "$CONF/netz-pruefer")" "$eigene"');
    expect(install).toContain("sudo av-zugang-edit netz");
  });
});
