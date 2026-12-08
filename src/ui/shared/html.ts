/**
 * Encode untrusted text for safe interpolation into HTML text and attribute values.
 * The browser serializer encodes markup characters; quotes are encoded as well
 * because callers also use this helper inside quoted attributes.
 */
export function escapeHtml(text: string): string {
  const textNode = document.createElement('span');
  textNode.textContent = text;
  return textNode.innerHTML
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
