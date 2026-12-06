import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const stylesDirectory = resolve(process.cwd(), 'src/styles');
const cssFiles = readdirSync(stylesDirectory).filter(name => name.endsWith('.css'));
const styles = cssFiles.map(name => readFileSync(resolve(stylesDirectory, name), 'utf8')).join('\n');
const withoutComments = styles.replace(/\/\*[\s\S]*?\*\//g, '');

describe('stylesheet integrity', () => {
  it('does not reference undefined custom properties without a fallback', () => {
    const defined = new Set([...withoutComments.matchAll(/(--[\w-]+)\s*:/g)].map(match => match[1]));
    const missing = [...withoutComments.matchAll(/var\(\s*(--[\w-]+)\s*([,)])/g)]
      .filter(match => match[2] === ')' && !defined.has(match[1]))
      .map(match => match[1]);
    expect([...new Set(missing)]).toEqual([]);
  });
  it('does not leave legacy unscoped grammar and translation rules in the cascade', () => {
    const legacy = new RegExp('^\\s*\\.(?:sh-grammar-(?:scroll|chat|result)|sh-translation-actions|sh-translate-btn)(?=[\\s.#:[>+~,{])', 'm');
    expect(withoutComments.match(legacy)).toBeNull();
  });

  it('does not force left-to-right direction on the translated chat container', () => {
    const chatRule = withoutComments.match(/#sh-translation-card \.sh-grammar-chat-messages\s*\{[^}]*\}/);
    expect(chatRule?.[0]).not.toMatch(/direction\s*:\s*ltr/i);
  });

  it('pins the Lightweight generation label left and its switch right, independent of RTL direction', () => {
    const rowRule = withoutComments.match(/html \.stitch-scope \.lightweight-generation-toggle-row\s*\{[^}]*\}/);
    const labelRule = withoutComments.match(/html \.stitch-scope \.lightweight-generation-toggle-row \.settings-toggle-label\s*\{[^}]*\}/);
    const toggleRule = withoutComments.match(/html \.stitch-scope \.lightweight-generation-toggle-row input\[type="checkbox"\]\s*\{[^}]*\}/);
    expect(rowRule?.[0]).toMatch(/display\s*:\s*grid/i);
    expect(rowRule?.[0]).toMatch(/grid-template-columns\s*:\s*minmax\(0,\s*1fr\)\s+44px/i);
    expect(rowRule?.[0]).toMatch(/direction\s*:\s*ltr/i);
    expect(labelRule?.[0]).toMatch(/text-align\s*:\s*left/i);
    expect(toggleRule?.[0]).toMatch(/grid-column\s*:\s*2/i);
    expect(toggleRule?.[0]).toMatch(/justify-self\s*:\s*end/i);
  });

  it('aligns the grammar-language toggle outer edge and divider in Persian RTL', () => {
    const rtlToggle = withoutComments.match(/html\[dir="rtl"\] #sh-translation-card\.sc-ui\.sc-shadowing \.sh-grammar-language-toggle\s*\{[^}]*\}/);
    const rtlActiveToggle = withoutComments.match(/html\[dir="rtl"\] #sh-translation-card\.sc-ui\.sc-shadowing \.sh-grammar-language-toggle\.is-on\s*\{[^}]*\}/);
    expect(rtlToggle?.[0]).toMatch(/border-radius\s*:\s*12px 0 0 12px/i);
    expect(rtlActiveToggle?.[0]).toMatch(/border-width\s*:\s*0 1px 0 0/i);
    expect(rtlActiveToggle?.[0]).toMatch(/border-right-color\s*:/i);
    expect(rtlActiveToggle?.[0]).toMatch(/border-left\s*:\s*0/i);
  });

  it('loads the global glass button layer after all component styles', () => {
    const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8');
    expect(html.indexOf('/src/styles/glass-buttons.css')).toBeGreaterThan(html.indexOf('/src/styles/ielts-result.css'));
    expect(withoutComments).toContain('--gl-neutral-bg');
    expect(withoutComments).toContain('--gl-color-sheen');
    expect(withoutComments).toContain('.gl-tap');
    expect(withoutComments).toContain('[aria-pressed="true"]');
  });

  it('keeps API health SVGs out of generic white-icon styling and preserves compact navigation geometry', () => {
    const glassCss = readFileSync(resolve(stylesDirectory, 'glass-buttons.css'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '');
    const neutralIconRule = glassCss.match(/:where\(button, \[role="button"\]\):not\([\s\S]*?\) svg\s*\{[^}]*\}/);
    const sharedLampCss = readFileSync(resolve(stylesDirectory, 'main.css'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '');
    expect(glassCss).toContain(':not(.api-health-lamp)');
    expect(neutralIconRule?.[0]).toContain('.api-health-lamp');
    expect(neutralIconRule?.[0]).toMatch(/color:\s*#fff/i);
    expect(glassCss).not.toMatch(/\.sc-ui \.api-health-lamp > span\s*\{/);
    expect(sharedLampCss).toMatch(/\.api-health-title-icon\.is-connected\s*\{[^}]*color:\s*var\(--accent\)\s*!important/i);
    expect(sharedLampCss).toMatch(/\.api-health-title-icon\s*>\s*svg\s*\{[^}]*color:\s*inherit\s*!important/i);
    expect(glassCss).toMatch(/\.bottom-nav \.nav-btn\s*\{[^}]*border-bottom:\s*0/i);
    expect(glassCss).toMatch(/\.bottom-nav\s*\{[^}]*width:\s*calc\(100vw\s*-\s*20px\)\s*!important/i);
    expect(glassCss).toMatch(/html\[data-theme="light"\].*?svg\s*\{/s);
  });


  it('keeps the wider tray and equally sized glass tabs aligned to its edges', () => {
    const glassCss = readFileSync(resolve(stylesDirectory, 'glass-buttons.css'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '');
    const trayRule = glassCss.match(/\.bottom-nav\s*\{[^}]*width:\s*calc\(100vw\s*-\s*20px\)\s*!important;[^}]*\}/);
    expect(trayRule?.[0]).toMatch(/width:\s*calc\(100vw\s*-\s*20px\)\s*!important/i);
    expect(trayRule?.[0]).toMatch(/max-width:\s*min\(640px,\s*calc\(100vw\s*-\s*20px\)\)/i);
    expect(trayRule?.[0]).toMatch(/padding:\s*5px 8px 0/i);
    const buttonRule = glassCss.match(/\.bottom-nav \.nav-btn\s*\{[^}]*\}/)?.[0];
    expect(buttonRule).toMatch(/flex:\s*1 1 0/i);
    expect(buttonRule).toMatch(/min-height:\s*64px/i);
    expect(glassCss).toMatch(/\.bottom-nav \.nav-btn\s*\{[^}]*margin-top:\s*-5px/i);
    expect(glassCss).toMatch(/\.bottom-nav \.nav-btn:first-child\s*\{[^}]*margin-left:\s*-8px/i);
    expect(glassCss).toMatch(/\.bottom-nav \.nav-btn:last-child\s*\{[^}]*margin-right:\s*-8px/i);
    expect(glassCss).toMatch(/\.bottom-nav \.nav-btn svg\s*\{[^}]*transform:\s*translateY\(-4px\)/i);
    expect(glassCss).not.toContain('--nav-content-inset');
    expect(glassCss).not.toMatch(/\.view-container\s*\{/);
  });


  it('restores both paired set steppers and gives both IELTS arrows the same glass treatment', () => {
    const glassCss = readFileSync(resolve(stylesDirectory, 'glass-buttons.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(glassCss).toMatch(/\.sc-ui\.sc-shadowing #sh-history-next-btn\s*\{[^}]*border-left:\s*1px solid[^}]*!important/i);
    const ieltsArrows = glassCss.match(/\.sc-ui\.sc-ielts\.sc-home \.ielts-library-actions\.ielts-generation-nav > button\.btn\s*\{[^}]*\}/);
    expect(ieltsArrows?.[0]).toMatch(/background-image:\s*var\(--gl-neutral-bg\)\s*!important/i);
    expect(ieltsArrows?.[0]).toMatch(/box-shadow:\s*var\(--gl-neutral-shadow\)\s*!important/i);
    expect(glassCss).toMatch(/#ielts-generation-next-btn\s*\{[^}]*border-left:\s*1px solid[^}]*!important/i);
  });

  it('applies glass surfaces to all bottom tabs and gives inactive tabs tap feedback', () => {
    const glassCss = readFileSync(resolve(stylesDirectory, 'glass-buttons.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const tabRule = [...glassCss.matchAll(/\.bottom-nav \.nav-btn\s*\{[^}]*\}/g)].at(-1)?.[0] ?? '';
    expect(tabRule).toMatch(/background-image:\s*var\(--gl-neutral-bg\)\s*!important/i);
    expect(tabRule).toMatch(/box-shadow:\s*var\(--gl-neutral-shadow\)\s*!important/i);
    expect(glassCss).toMatch(/\.bottom-nav \.nav-btn\.active\s*\{[^}]*var\(--gl-on-shadow\)/i);
    expect(glassCss).toMatch(/\.bottom-nav \.nav-btn\.gl-tap:not\(\.active\)\s*\{/i);
  });

  it('keeps form controls outside the glass button selector scope', () => {
    const glassCss = readFileSync(resolve(stylesDirectory, 'glass-buttons.css'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '');
    expect(glassCss).not.toMatch(/(?:^|[,\s])(?:input|select|textarea|label)(?:[,\s.#:[>+~{])/m);
    expect(glassCss).toContain(':where(button, [role="button"])');
  });


  it('matches each Shadowing translation toggle to its requested reference controls', () => {
    const glassCss = readFileSync(resolve(stylesDirectory, 'glass-buttons.css'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '');
    const grammarOn = glassCss.match(/#sh-translation-card\.sc-ui\.sc-shadowing \.sh-grammar-language-toggle\.is-on\s*\{[^}]*\}/);
    const grammarOff = glassCss.match(/#sh-translation-card\.sc-ui\.sc-shadowing \.sh-grammar-language-toggle\.is-off\s*\{[^}]*\}/);
    const grammarOnIcon = glassCss.match(/#sh-translation-card\.sc-ui\.sc-shadowing \.sh-grammar-language-toggle\.is-on svg\s*\{[^}]*\}/);
    const grammarOffIcon = glassCss.match(/#sh-translation-card\.sc-ui\.sc-shadowing \.sh-grammar-language-toggle\.is-off svg\s*\{[^}]*\}/);
    const autoOn = glassCss.match(/\.sc-ui\.sc-shadowing \.sh-translation-toggle\.is-on\s*\{[^}]*\}/);
    const autoOff = glassCss.match(/\.sc-ui\.sc-shadowing \.sh-translation-toggle\.is-off\s*\{[^}]*\}/);
    const autoOffIcon = glassCss.match(/\.sc-ui\.sc-shadowing \.sh-translation-toggle\.is-off svg\s*\{[^}]*\}/);
    expect(grammarOn?.[0]).toMatch(/background:\s*var\(--sc-accent\)\s*!important/i);
    expect(grammarOn?.[0]).toMatch(/background-image:\s*var\(--gl-color-sheen\)\s*!important/i);
    expect(grammarOn?.[0]).toMatch(/box-shadow:\s*var\(--gl-color-shadow\)\s*!important/i);
    expect(grammarOn?.[0]).toMatch(/backdrop-filter:\s*var\(--gl-blur\)\s*!important/i);
    expect(grammarOn?.[0]).toMatch(/color:\s*var\(--sc-on-accent\)\s*!important/i);
    expect(grammarOnIcon?.[0]).toMatch(/color:\s*var\(--sc-on-accent\)\s*!important/i);
    expect(grammarOff?.[0]).toMatch(/background:\s*var\(--sc-elevated\)\s*!important/i);
    expect(grammarOff?.[0]).toMatch(/color:\s*var\(--sc-text-2\)\s*!important/i);
    expect(grammarOffIcon?.[0]).toMatch(/color:\s*var\(--sc-text-2\)\s*!important/i);
    expect(autoOn?.[0]).toMatch(/background:\s*var\(--sc-accent-soft\)\s*!important/i);
    expect(autoOn?.[0]).toMatch(/border:\s*1px solid var\(--sc-accent\)/i);
    expect(autoOff?.[0]).toMatch(/background:\s*var\(--sc-elevated\)\s*!important/i);
    expect(autoOff?.[0]).toMatch(/color:\s*var\(--sc-text-2\)\s*!important/i);
    expect(autoOffIcon?.[0]).toMatch(/color:\s*var\(--sc-text-2\)\s*!important/i);
  });


  it('applies the shared glass surface to the Buy Me a Coffee anchor and matches retry/replay spacing', () => {
    const glassCss = readFileSync(resolve(stylesDirectory, 'glass-buttons.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const coffeeRule = glassCss.match(/html \.stitch-scope \.settings-about-coffee\s*\{[^}]*\}/);
    expect(coffeeRule?.[0]).toMatch(/background-image:\s*var\(--gl-neutral-bg\)\s*!important/i);
    expect(coffeeRule?.[0]).toMatch(/box-shadow:\s*var\(--gl-neutral-shadow\)\s*!important/i);
    expect(glassCss).toMatch(/\.settings-about-coffee:active\s*\{[^}]*var\(--gl-on-shadow\)/i);
    const shadowCss = readFileSync(resolve(stylesDirectory, 'stitch-shadowing.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(shadowCss).toMatch(/\.sc-ui\.sc-shadowing \.sh-retry-weak-actions\s*\{[^}]*margin-bottom:\s*-4px/i);
  });

  it('does not scope Translation & Grammar selectors beneath the Shadowing trainer', () => {
    const badScope = new RegExp('\\.shadowing-main-card\\s+[^,{]*\\.(?:sh-grammar(?:-[\\w-]+)?|sh-translation-actions|sh-translation-controls|sh-translate-btn|sh-scroll-[\\w-]+)', 'g');
    expect(withoutComments.match(badScope)).toBeNull();
    expect(withoutComments).toContain('#sh-translation-card .sh-grammar-button-group');
    expect(withoutComments).not.toContain('var(--bg-secondary)');
  });

  it('keeps the Shadowing playback warning anchored to the player row after all: unset', () => {
    const shadowCss = readFileSync(resolve(stylesDirectory, 'stitch-shadowing.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const playerRules = [...shadowCss.matchAll(/\.sc-ui\.sc-shadowing \.sh-player-controls\s*\{[^}]*\}/g)].map(match => match[0]);
    expect(playerRules.some(rule => /position\s*:\s*relative/i.test(rule))).toBe(true);
    const popupRule = shadowCss.match(/\.sc-ui\.sc-shadowing \.sh-playback-error-popup\s*\{[^}]*\}/)?.[0] ?? '';
    expect(popupRule).toMatch(/position\s*:\s*absolute/i);
    expect(popupRule).toMatch(/bottom\s*:\s*calc\(100%/i);
    expect(popupRule).toMatch(/left\s*:\s*0/i);
    expect(popupRule).toMatch(/right\s*:\s*0/i);
    expect(popupRule).toMatch(/pointer-events\s*:\s*none/i);
  });

  it('removes the bottom navigation backing panel without removing the three glass tabs', () => {
    const glassCss = readFileSync(resolve(stylesDirectory, 'glass-buttons.css'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '');
    const trayRules = [...glassCss.matchAll(/\.bottom-nav\s*\{[^}]*\}/g)].map(match => match[0]);
    const finalTrayRule = trayRules.at(-1) ?? '';
    expect(finalTrayRule).toMatch(/background:\s*transparent\s*!important/i);
    expect(finalTrayRule).toMatch(/background-image:\s*none\s*!important/i);
    expect(finalTrayRule).toMatch(/border:\s*0\s*!important/i);
    expect(finalTrayRule).toMatch(/box-shadow:\s*none\s*!important/i);
    expect(finalTrayRule).toMatch(/backdrop-filter:\s*none\s*!important/i);
    expect(finalTrayRule).toMatch(/overflow:\s*visible\s*!important/i);
    const tabRule = [...glassCss.matchAll(/\.bottom-nav \.nav-btn\s*\{[^}]*\}/g)].at(-1)?.[0] ?? '';
    expect(tabRule).toMatch(/background-image:\s*var\(--gl-neutral-bg\)\s*!important/i);
    expect(tabRule).toMatch(/box-shadow:\s*var\(--gl-neutral-shadow\)\s*!important/i);
    expect(glassCss).toMatch(/\.bottom-nav \.nav-btn\.active\s*\{/i);
  });

});
