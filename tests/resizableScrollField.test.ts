import { beforeEach, describe, expect, it } from 'vitest';
import { bindResizableScrollField } from '../src/ui/shadowing/resizableScrollField';

describe('resizable Shadowing scroll fields', () => {
  beforeEach(() => localStorage.clear());

  function createField(key = 'grammar'): HTMLElement {
    const field = document.createElement('div');
    field.dataset.resizeKey = key;
    field.dataset.defaultHeight = '112';
    field.innerHTML = '<button type="button" data-resize-handle aria-valuenow="112"></button><div class="sh-scroll-body"></div>';
    document.body.appendChild(field);
    return field;
  }

  it('supports keyboard resizing, clamps the minimum, and persists each panel independently', () => {
    const field = createField();
    const cleanup = bindResizableScrollField(field);
    const handle = field.querySelector<HTMLButtonElement>('[data-resize-handle]')!;
    expect(field.style.height).toBe('112px');
    handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(field.style.height).toBe('128px');
    expect(localStorage.getItem('speakcoach_shadowing_resizable_panel_v1:grammar')).toBe('128');
    handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    expect(field.style.height).toBe('96px');
    cleanup();

    const restored = createField();
    const cleanupRestored = bindResizableScrollField(restored);
    expect(restored.style.height).toBe('96px');
    cleanupRestored();
  });

  it('supports touch and mouse pointer dragging to change the panel height', () => {
    const field = createField();
    const cleanup = bindResizableScrollField(field);
    const handle = field.querySelector<HTMLButtonElement>('[data-resize-handle]')!;
    handle.dispatchEvent(new MouseEvent('pointerdown', { clientY: 100, button: 0, bubbles: true, cancelable: true }));
    window.dispatchEvent(new MouseEvent('pointermove', { clientY: 148, bubbles: true, cancelable: true }));
    expect(field.style.height).toBe('160px');
    window.dispatchEvent(new Event('pointerup'));
    expect(localStorage.getItem('speakcoach_shadowing_resizable_panel_v1:grammar')).toBe('160');
    cleanup();
  });

  it('restores a different saved height for the conversation panel', () => {
    localStorage.setItem('speakcoach_shadowing_resizable_panel_v1:chat', '240');
    const field = createField('chat');
    const cleanup = bindResizableScrollField(field);
    expect(field.style.height).toBe('240px');
    cleanup();
  });

  it('does nothing when a field has no resize handle or key', () => {
    const field = document.createElement('div');
    expect(() => bindResizableScrollField(field)).not.toThrow();
  });
});
