/** Fachfehler mit HTTP-Status — ohne I/O. */
export class VaultError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}
