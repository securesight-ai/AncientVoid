import type { ReadMarksPort } from "../application/ports.ts";

const READ_KEY = "ancientvoid.notifications.readUpTo";
/** EPIC-P6: read marks of other hosts, { hostId: lastReadId }. */
const PEER_READ_KEY = "ancientvoid.notifications.readByHost";

export function createReadMarks(): ReadMarksPort {
  return {
    read() {
      let peers: Record<string, number> = {};
      try {
        peers = JSON.parse(localStorage.getItem(PEER_READ_KEY) ?? "{}") as Record<string, number>;
      } catch {
        peers = {};
      }
      return { ...peers, "": Number(localStorage.getItem(READ_KEY) ?? 0) || 0 };
    },
    save(marks) {
      const { "": local = 0, ...peers } = marks;
      localStorage.setItem(READ_KEY, String(local));
      localStorage.setItem(PEER_READ_KEY, JSON.stringify(peers));
    },
  };
}
