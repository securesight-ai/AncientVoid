/** EPIC-P112 T112.18 / M1: Digests ohne node:crypto in application. */
export interface Hasher {
  sha256Hex(data: string): string;
  hmacSha256Hex(key: string, data: string): string;
}
