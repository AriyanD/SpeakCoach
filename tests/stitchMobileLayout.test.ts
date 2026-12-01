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

  it('aligns only the navigation-button edges with the unchanged content column', () => {
    const mainCss = readFileSync('src/styles/main.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const glassCss = readFileSync('src/styles/glass-buttons.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(mainCss).toContain('#app {\n  max-width: 620px;');
    expect(mainCss).toContain('.view-container {\n  padding: 22px 18px 30px;');
    expect(mainCss).toContain('@media (min-width: 520px) {\n  .view-container { padding: 28px 22px 36px;');
    expect(mainCss).toContain('@media (max-width: 390px) {\n  .view-container { padding: 16px 13px 25px;');
    expect(mainCss).toContain('@media (max-width: 360px) {\n  .view-container { padding-inline: 12px;');

    const navRule = glassCss.match(/\.bottom-nav\s*\{[^}]*--nav-content-inset:\s*18px;[^}]*\}/);
    expect(navRule?.[0]).toMatch(/min\(100vw,\s*620px\)/i);
    expect(navRule?.[0]).toMatch(/-\s*var\(--nav-content-inset\)\s*-\s*var\(--nav-content-inset\)\s*\+\s*18px/i);
    expect(navRule?.[0]).toMatch(/padding:\s*7px 8px 0/i);
    expect(glassCss).toMatch(/@media\s*\(min-width:\s*520px\)\s*\{\s*\.bottom-nav\s*\{\s*--nav-content-inset:\s*22px/i);
    expect(glassCss).toMatch(/@media\s*\(max-width:\s*390px\)\s*\{\s*\.bottom-nav\s*\{\s*--nav-content-inset:\s*13px/i);
    expect(glassCss).toMatch(/@media\s*\(max-width:\s*360px\)\s*\{\s*\.bottom-nav\s*\{\s*--nav-content-inset:\s*12px/i);
    expect(glassCss).not.toMatch(/\.view-container\s*\{/);
    expect(glassCss).not.toMatch(/\.bottom-nav\s*\{[^}]*padding-inline:\s*(17|12|11)px\s*!important/i);
  });
});
