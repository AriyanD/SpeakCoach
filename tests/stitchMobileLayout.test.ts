import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

describe('Stitch Shadowing mobile layout', () => {
  it('keeps content cards full-width while allowing the language pickers to share a row', () => {
    const css = readFileSync('src/styles/stitch-shadowing.css', 'utf8');
    expect(css).toContain('.shadowing-main-card > .sh-sentence-set-details');
    expect(css).toContain('.shadowing-main-card > .offline-quality-notice');
    expect(css).toContain('grid-column: 1 / -1 !important');
    expect(css).toContain('@media (max-width: 420px)');
  });

  it('keeps the difficulty controls from shrinking below their label width', () => {
    const css = readFileSync('src/styles/stitch-shadowing.css', 'utf8');
    expect(css).toContain('.pill-tabs { min-width: 0; width: 100%; }');
    expect(css).toContain('.pill-btn { min-width: 0; white-space: nowrap; }');
  });
});
