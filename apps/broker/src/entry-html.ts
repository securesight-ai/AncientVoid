const SIGNS: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
/** Text as text, in content and in quoted attributes of the entry pages. */
export const escape = (text: string): string => text.replace(/[&<>"']/g, (sign) => SIGNS[sign]!);
