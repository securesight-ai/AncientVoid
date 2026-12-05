/** Ein Hash muss als Suchmuster passen: Hostkürzel enthalten Punkte. */
export function escapeForRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
