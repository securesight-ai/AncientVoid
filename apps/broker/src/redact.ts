/**
 * Byte-exact removal of known values from a stream. Used by `hubctl secrets run`
 * for a command's output and by the broker for what an upstream answers.
 */
/** Redaction needs something to recognise: shorter values are refused. */
export const MIN_LENGTH = 4;
const URL_PASSWORD = /^[a-z][a-z0-9+.-]*:\/\/[^/\s:@]*:([^/\s@]+)@/i;

export interface Form {
  bytes: Buffer;
  mark: Buffer;
}

/** The ways a value usually shows up in output, longest first. */
export function formsOf(entries: Iterable<[string, string]>): Form[] {
  const forms = new Map<string, string>();
  for (const [name, value] of entries) {
    const url = URL_PASSWORD.exec(value)?.[1];
    for (const secret of [value, ...(url ? [url] : [])]) {
      if (secret.length < MIN_LENGTH) continue;
      const encoded = Buffer.from(secret).toString("base64").replace(/=+$/, "");
      for (const form of [secret, JSON.stringify(secret).slice(1, -1), encodeURIComponent(secret), ...(secret.length >= 8 ? [encoded] : [])]) forms.set(form, name);
    }
  }
  return [...forms].map(([form, name]) => ({ bytes: Buffer.from(form), mark: Buffer.from(`***${name}***`) })).sort((a, b) => b.bytes.length - a.bytes.length);
}

/**
 * Byte stream filter. Output flows at once; only an ending that could still turn
 * into a known value waits for the next chunk.
 */
export function redactor(forms: Form[]): { push(chunk: Buffer): Buffer; end(): Buffer } {
  const first = new Uint8Array(256);
  for (const form of forms) first[form.bytes[0]!] = 1;
  let pending: Buffer = Buffer.alloc(0);
  const drain = (final: boolean): Buffer => {
    const out: Buffer[] = [];
    let done = 0;
    let index = 0;
    while (index < pending.length) {
      if (!first[pending[index]!]) {
        index++;
        continue;
      }
      const left = pending.length - index;
      if (!final && forms.some((form) => form.bytes.length > left && form.bytes.subarray(0, left).equals(pending.subarray(index)))) break;
      const hit = forms.find((form) => form.bytes.length <= left && pending.subarray(index, index + form.bytes.length).equals(form.bytes));
      if (!hit) {
        index++;
        continue;
      }
      out.push(pending.subarray(done, index), hit.mark);
      index += hit.bytes.length;
      done = index;
    }
    out.push(pending.subarray(done, index));
    pending = Buffer.from(pending.subarray(index));
    return Buffer.concat(out);
  };
  return {
    push(chunk) {
      pending = Buffer.concat([pending, chunk]);
      return drain(false);
    },
    end: () => drain(true),
  };
}
