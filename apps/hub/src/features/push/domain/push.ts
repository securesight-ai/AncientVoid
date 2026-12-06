/** EPIC-P106 T106.10: die reine Domain-Regel von push — was einen erneuten Versuch lohnt. */

export type Delivery = "ok" | "transient" | "failed";

/** Worth another try: rate limit and server-side trouble, not "gone" or "rejected". */
export function transient(status: number): boolean {
  return status === 429 || status >= 500;
}
