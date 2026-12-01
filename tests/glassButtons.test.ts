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

  it('does not add temporary feedback to colored, selected, or toggle controls', () => {
    vi.useFakeTimers();
    installGlassButtonFeedback(document);
    document.body.innerHTML = [
      '<button id="colored" class="btn-primary"><svg></svg></button>',
      '<button id="pressed" aria-pressed="true"><svg></svg></button>',
      '<button id="selected" class="active"><svg></svg></button>',
      '<button id="quick" class="quick-setup-toggle"><svg></svg></button>'
    ].join('');

    for (const id of ['colored', 'pressed', 'selected', 'quick']) {
      const control = document.getElementById(id)!;
      control.click();
      expect(control.classList.contains('gl-tap'), id).toBe(false);
    }
    vi.advanceTimersByTime(351);
    for (const id of ['colored', 'pressed', 'selected', 'quick']) {
      expect(document.getElementById(id)!.classList.contains('gl-tap'), id).toBe(false);
    }
  });


  it('gives inactive bottom tabs temporary feedback but keeps the active tab persistent', () => {
    vi.useFakeTimers();
    installGlassButtonFeedback(document);
    document.body.innerHTML = [
      '<button id="inactive-tab" class="nav-btn">IELTS</button>',
      '<button id="active-tab" class="nav-btn active">Shadowing</button>'
    ].join('');
    const inactive = document.getElementById('inactive-tab')!;
    const active = document.getElementById('active-tab')!;
    inactive.click();
    active.click();
    expect(inactive.classList.contains('gl-tap')).toBe(true);
    expect(active.classList.contains('gl-tap')).toBe(false);
    vi.advanceTimersByTime(351);
    expect(inactive.classList.contains('gl-tap')).toBe(false);
  });

  it('installs only one delegated click listener per document', () => {
    vi.useFakeTimers();
    installGlassButtonFeedback(document);
    installGlassButtonFeedback(document);
    document.body.innerHTML = '<button id="once">Tap</button>';
    const control = document.querySelector<HTMLButtonElement>('#once')!;
    control.click();
    expect(control.classList.contains('gl-tap')).toBe(true);
    vi.advanceTimersByTime(351);
    expect(control.classList.contains('gl-tap')).toBe(false);
  });

});
