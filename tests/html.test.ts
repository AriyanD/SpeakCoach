import { describe, expect, it } from 'vitest';
import { escapeHtml } from '../src/ui/shared/html';

describe('escapeHtml', () => {
  it('encodes markup and both quote types for text and quoted attributes', () => {
    const input = `<img src=x onerror="alert(1)" data-note='unsafe'>&`;
    const encoded = escapeHtml(input);
    expect(encoded).toBe('&lt;img src=x onerror=&quot;alert(1)&quot; data-note=&#39;unsafe&#39;&gt;&amp;');

    const host = document.createElement('div');
    host.innerHTML = '<span title="' + encoded + '">' + encoded + '</span>';
    expect(host.querySelector('img')).toBeNull();
    expect(host.querySelector('span')?.textContent).toBe(input);
    expect(host.querySelector('span')?.getAttribute('title')).toBe(input);
  });

  it('preserves ordinary Unicode and line breaks as text', () => {
    expect(escapeHtml('سلام 🌍\nHello')).toBe('سلام 🌍\nHello');
  });
});
