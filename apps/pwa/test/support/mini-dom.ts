/**
 * Gerade so viel DOM, dass Preact echte Komponenten einhängt, umhängt und aushängt — für Tests, in denen es auf
 * das Neu-Einhängen ankommt. Kein Layout, keine Selektoren, kein Bubbling.
 */
export class MiniNode {
  parentNode: MiniNode | null = null;
  childNodes: MiniNode[] = [];
  attributes: Record<string, string> = {};
  style: Record<string, string> = {};
  listeners = new Map<string, (e: unknown) => void>();
  nodeType: number;
  namespaceURI = "http://www.w3.org/1999/xhtml";
  constructor(
    readonly localName: string,
    public data = "",
  ) {
    this.nodeType = localName === "#text" ? 3 : 1;
  }
  get firstChild(): MiniNode | null {
    return this.childNodes[0] ?? null;
  }
  get nextSibling(): MiniNode | null {
    const all = this.parentNode?.childNodes ?? [];
    return all[all.indexOf(this) + 1] ?? null;
  }
  get textContent(): string {
    return this.data + this.childNodes.map((c) => c.textContent).join("");
  }
  insertBefore(node: MiniNode, before: MiniNode | null): MiniNode {
    node.parentNode?.removeChild(node);
    this.childNodes.splice(before ? this.childNodes.indexOf(before) : this.childNodes.length, 0, node);
    node.parentNode = this;
    return node;
  }
  appendChild(node: MiniNode): MiniNode {
    return this.insertBefore(node, null);
  }
  removeChild(node: MiniNode): void {
    this.childNodes.splice(this.childNodes.indexOf(node), 1);
    node.parentNode = null;
  }
  remove(): void {
    this.parentNode?.removeChild(this);
  }
  contains(node: MiniNode | null): boolean {
    for (let n = node; n; n = n.parentNode) if (n === this) return true;
    return false;
  }
  setAttribute(name: string, value: string): void {
    this.attributes[name] = String(value);
  }
  removeAttribute(name: string): void {
    delete this.attributes[name];
  }
  addEventListener(type: string, fn: (e: unknown) => void): void {
    this.listeners.set(type, fn);
  }
  removeEventListener(type: string): void {
    this.listeners.delete(type);
  }
  all(test: (n: MiniNode) => boolean): MiniNode[] {
    return this.childNodes.flatMap((c) => [...(test(c) ? [c] : []), ...c.all(test)]);
  }
  fire(type: string, extra: object = {}): void {
    this.listeners.get(type)?.call(this, { type, target: this, currentTarget: this, preventDefault() {}, stopPropagation() {}, ...extra });
  }
}

export const miniDocument = () => ({
  createElement: (name: string) => new MiniNode(name),
  createElementNS: (_ns: string, name: string) => new MiniNode(name),
  createTextNode: (data: string) => new MiniNode("#text", String(data)),
  querySelector: () => null,
  querySelectorAll: () => [],
  addEventListener: () => undefined,
  removeEventListener: () => undefined,
  visibilityState: "visible",
  activeElement: null,
  body: new MiniNode("body"),
  documentElement: new MiniNode("html"),
});
