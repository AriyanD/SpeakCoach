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

  it('preserves the widened navigation tray and aligns enlarged buttons to its edges', () => {
    const mainCss = readFileSync('src/styles/main.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const glassCss = readFileSync('src/styles/glass-buttons.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(mainCss).toContain('#app {\n  max-width: 620px;');
    expect(mainCss).toContain('.view-container {\n  padding: 22px 18px 30px;');
    expect(mainCss).toContain('@media (min-width: 520px) {\n  .view-container { padding: 28px 22px 36px;');
    expect(mainCss).toContain('@media (max-width: 390px) {\n  .view-container { padding: 16px 13px 25px;');
    expect(mainCss).toContain('@media (max-width: 360px) {\n  .view-container { padding-inline: 12px;');

    const trayRule = glassCss.match(/\.bottom-nav\s*\{[^}]*width:\s*calc\(100vw\s*-\s*20px\)\s*!important;[^}]*\}/);
    expect(trayRule?.[0]).toMatch(/width:\s*calc\(100vw\s*-\s*20px\)\s*!important/i);
    expect(trayRule?.[0]).toMatch(/max-width:\s*min\(640px,\s*calc\(100vw\s*-\s*20px\)\)/i);
    expect(trayRule?.[0]).toMatch(/padding:\s*5px 8px 0/i);
    expect(glassCss).toMatch(/\.bottom-nav \.nav-btn:first-child\s*\{[^}]*margin-left:\s*-8px/i);
    expect(glassCss).toMatch(/\.bottom-nav \.nav-btn:last-child\s*\{[^}]*margin-right:\s*-8px/i);
    expect(glassCss).toMatch(/\.bottom-nav \.nav-btn\s*\{[^}]*min-height:\s*64px/i);
    expect(glassCss).toMatch(/\.bottom-nav \.nav-btn svg\s*\{[^}]*transform:\s*translateY\(-4px\)/i);
    expect(glassCss).not.toContain('--nav-content-inset');
    expect(glassCss).not.toMatch(/\.view-container\s*\{/);
  });
});
