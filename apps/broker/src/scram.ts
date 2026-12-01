/** SCRAM-SHA-256 (RFC 7677) as PostgreSQL speaks it, client side, without channel binding. */
import { createHash, createHmac, pbkdf2, randomBytes, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const derive = promisify(pbkdf2);
const MAX_ITERATIONS = 1_000_000;
const hmac = (key: Buffer, text: string) => createHmac("sha256", key).update(text).digest();

export interface Scram {
  first: string;
  /** Answers the server's first message; keeps what the final one must prove. */
  final(serverFirst: string): Promise<string>;
  /** Whether the server showed that it knows the password too. */
  verify(serverFinal: string): boolean;
}

export function scram(password: string, nonce = randomBytes(18).toString("base64")): Scram {
  const bare = `n=,r=${nonce}`;
  let expected: Buffer | undefined;
  return {
    first: `n,,${bare}`,
    async final(serverFirst) {
      const match = /^r=([^,]+),s=([A-Za-z0-9+/=]+),i=(\d+)$/.exec(serverFirst);
      if (!match) throw new Error("unexpected SCRAM message");
      const [, serverNonce, salt, count] = match as unknown as [string, string, string, string];
      const iterations = Number(count);
      if (!serverNonce.startsWith(nonce) || serverNonce.length <= nonce.length) throw new Error("the server answered with a foreign nonce");
      if (iterations < 1 || iterations > MAX_ITERATIONS) throw new Error("unreasonable iteration count");
      const salted = await derive(password.normalize("NFKC"), Buffer.from(salt, "base64"), iterations, 32, "sha256");
      const clientKey = hmac(salted, "Client Key");
      const stored = createHash("sha256").update(clientKey).digest();
      const withoutProof = `c=biws,r=${serverNonce}`;
      const message = `${bare},${serverFirst},${withoutProof}`;
      const signature = hmac(stored, message);
      const proof = Buffer.from(clientKey.map((byte, index) => byte ^ signature[index]!));
      expected = hmac(hmac(salted, "Server Key"), message);
      return `${withoutProof},p=${proof.toString("base64")}`;
    },
    verify(serverFinal) {
      const match = /^v=([A-Za-z0-9+/=]+)/.exec(serverFinal);
      const got = match ? Buffer.from(match[1]!, "base64") : null;
      return expected !== undefined && got !== null && got.length === expected.length && timingSafeEqual(got, expected);
    },
  };
}
