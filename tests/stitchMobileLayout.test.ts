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

  it('aligns the outer navigation buttons with the actual responsive content column', () => {
    const mainCss = readFileSync('src/styles/main.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const glassCss = readFileSync('src/styles/glass-buttons.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const navRules = [...glassCss.matchAll(/\.bottom-nav\s*\{[^}]*\}/g)];
    const effectiveNav = navRules.find(rule => /width:\s*min\(100vw,\s*640px\)\s*!important/i.test(rule[0]))?.[0];

    // glass-buttons.css loads last and its !important width/padding override wins over main.css.
    expect(effectiveNav).toMatch(/width:\s*min\(100vw,\s*640px\)\s*!important/i);
    expect(effectiveNav).toMatch(/max-width:\s*min\(100vw,\s*640px\)\s*!important/i);
    expect(effectiveNav).toMatch(/padding:\s*7px 21px 0\s*!important/i);
    expect(effectiveNav).not.toMatch(/84vw|540px/i);

    // One pixel is reserved for the tray border; the remaining inset matches the page padding.
    expect(glassCss).toMatch(/@media\s*\(max-width:\s*519px\)\s*\{\s*\.bottom-nav\s*\{\s*padding-inline:\s*17px\s*!important/i);
    expect(glassCss).toMatch(/@media\s*\(max-width:\s*390px\)\s*\{\s*\.bottom-nav\s*\{\s*padding-inline:\s*12px\s*!important/i);
    expect(glassCss).toMatch(/@media\s*\(max-width:\s*360px\)\s*\{\s*\.bottom-nav\s*\{\s*padding-inline:\s*11px\s*!important/i);

    expect(mainCss).toContain('.view-container {\n  padding: 22px 18px 30px;');
    expect(mainCss).toContain('@media (min-width: 520px) {\n  .view-container { padding: 28px 22px 36px;');
    expect(mainCss).toContain('@media (max-width: 390px) {\n  .view-container { padding: 16px 13px 25px;');
    expect(mainCss).toContain('@media (max-width: 360px) {\n  .view-container { padding-inline: 12px;');
  });
});
