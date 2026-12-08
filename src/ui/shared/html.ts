/**
 * Encode untrusted text for safe interpolation into HTML text and quoted
 * attribute values. Keep this implementation side-effect-free so it can be
 * used in both browser rendering and tests without invoking an HTML parser.
 */
export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
