/** T7.2: die Argumente, die ein Provider ausführen will — lesbar. */
export function toolInputText(raw: string): string {
  try {
    const input = JSON.parse(raw) as Record<string, unknown>;
    if (typeof input.command === "string") return input.command;
    if (typeof input.file_path === "string") return input.file_path;
    return JSON.stringify(input, null, 2);
  } catch {
    return raw;
  }
}
