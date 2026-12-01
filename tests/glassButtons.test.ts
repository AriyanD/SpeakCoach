import { afterEach, describe, expect, it, vi } from 'vitest';
import { installGlassButtonFeedback } from '../src/ui/glassButtons';

describe('glass button feedback', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    vi.useRealTimers();
  });

  it('adds temporary feedback to native and ARIA button controls', () => {
    vi.useFakeTimers();
    installGlassButtonFeedback(document);
    document.body.innerHTML = '<button id="native"><svg></svg></button><div id="custom" role="button" tabindex="0"><svg></svg></div>';

    document.querySelector<HTMLButtonElement>('#native')!.querySelector('svg')!.dispatchEvent(
      new MouseEvent('click', { bubbles: true })
    );
    const native = document.querySelector<HTMLElement>('#native')!;
    expect(native.classList.contains('gl-tap')).toBe(true);

    const custom = document.querySelector<HTMLElement>('#custom')!;
    custom.click();
    expect(custom.classList.contains('gl-tap')).toBe(true);

    vi.advanceTimersByTime(351);
    expect(native.classList.contains('gl-tap')).toBe(false);
    expect(custom.classList.contains('gl-tap')).toBe(false);
  });

  it('does not animate controls marked disabled', () => {
    vi.useFakeTimers();
    installGlassButtonFeedback(document);
    document.body.innerHTML = '<div id="disabled" role="button" aria-disabled="true">Unavailable</div>';
    const disabled = document.querySelector<HTMLElement>('#disabled')!;
    disabled.click();
    expect(disabled.classList.contains('gl-tap')).toBe(false);
  });
});
