/** Fixture T112.5 — nicht-literaler import()-Specifier. */
export async function load(name: string): Promise<unknown> {
  return import(name);
}
