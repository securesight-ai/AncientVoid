/** Byte frames on the control socket after the request line: type, length, payload. */
export const Frame = { stdin: 0, stdinEnd: 1, stdout: 2, stderr: 3, exit: 4 } as const;
export type FrameType = (typeof Frame)[keyof typeof Frame];

const MAX_PAYLOAD = 1024 * 1024;

export function frame(type: FrameType, payload: Buffer = Buffer.alloc(0)): Buffer {
  const parts: Buffer[] = [];
  let at = 0;
  do {
    const piece = payload.subarray(at, at + MAX_PAYLOAD);
    const head = Buffer.alloc(5);
    head.writeUInt8(type, 0);
    head.writeUInt32BE(piece.length, 1);
    parts.push(head, piece);
    at += piece.length;
  } while (at < payload.length);
  return Buffer.concat(parts);
}

/** Feeds chunks in, calls back once per complete frame. Throws on an oversized one. */
export function frameReader(onFrame: (type: number, payload: Buffer) => void): (chunk: Buffer) => void {
  let pending: Buffer = Buffer.alloc(0);
  return (chunk) => {
    pending = pending.length ? Buffer.concat([pending, chunk]) : chunk;
    while (pending.length >= 5) {
      const length = pending.readUInt32BE(1);
      if (length > MAX_PAYLOAD) throw new Error("frame too large");
      if (pending.length < 5 + length) return;
      onFrame(pending.readUInt8(0), pending.subarray(5, 5 + length));
      pending = pending.subarray(5 + length);
    }
  };
}
