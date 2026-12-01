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

  it('aligns the outer bottom navigation buttons with the responsive content edges', () => {
    const css = readFileSync('src/styles/main.css', 'utf8');
    expect(css).toContain('.bottom-nav {\n  padding-inline: calc(18px - 1px);');
    expect(css).toContain('@media (min-width: 520px) {\n  .bottom-nav { padding-inline: calc(22px - 1px); }');
    expect(css).toContain('@media (max-width: 390px) {\n  .bottom-nav { padding-inline: calc(13px - 1px); }');
    expect(css).toContain('@media (max-width: 360px) {\n  .bottom-nav { padding-inline: calc(12px - 1px); }');
  });
});
