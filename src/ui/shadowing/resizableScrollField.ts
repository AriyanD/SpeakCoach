const STORAGE_PREFIX = 'speakcoach_shadowing_resizable_panel_v1:';
const DEFAULT_HEIGHT = 112;
const MIN_HEIGHT = 96;
const MAX_HEIGHT = 640;

function clampHeight(value: number): number {
  const viewportLimit = typeof window === 'undefined' ? MAX_HEIGHT : Math.max(240, Math.round(window.innerHeight * 0.72));
  return Math.round(Math.max(MIN_HEIGHT, Math.min(MAX_HEIGHT, viewportLimit, value)));
}

function readHeight(key: string): number | null {
  try {
    const value = Number(localStorage.getItem(STORAGE_PREFIX + key));
    return Number.isFinite(value) && value >= MIN_HEIGHT ? clampHeight(value) : null;
  } catch {
    return null;
  }
}

function saveHeight(key: string, value: number): void {
  try { localStorage.setItem(STORAGE_PREFIX + key, String(value)); } catch { /* Resizing remains available for this render. */ }
}

export function bindResizableScrollField(field: HTMLElement): () => void {
  const handle = field.querySelector<HTMLButtonElement>('[data-resize-handle]');
  const key = field.dataset.resizeKey;
  if (!handle || !key) return () => undefined;

  let height = readHeight(key) ?? clampHeight(Number(field.dataset.defaultHeight) || DEFAULT_HEIGHT);
  const applyHeight = (next: number): void => {
    height = clampHeight(next);
    field.style.height = String(height) + 'px';
    handle.setAttribute('aria-valuenow', String(height));
  };
  applyHeight(height);

  let pointerStartY: number | null = null;
  let pointerStartHeight = height;
  const onPointerDown = (event: PointerEvent): void => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    pointerStartY = event.clientY;
    pointerStartHeight = height;
    handle.classList.add('is-resizing');
    try { handle.setPointerCapture(event.pointerId); } catch { /* Pointer capture is optional in Android WebView. */ }
    event.preventDefault();
  };
  const onPointerMove = (event: PointerEvent): void => {
    if (pointerStartY === null) return;
    applyHeight(pointerStartHeight + event.clientY - pointerStartY);
    event.preventDefault();
  };
  const finishPointer = (): void => {
    if (pointerStartY === null) return;
    pointerStartY = null;
    handle.classList.remove('is-resizing');
    saveHeight(key, height);
  };
  const onKeyDown = (event: KeyboardEvent): void => {
    const step = event.shiftKey ? 40 : 16;
    if (event.key === 'ArrowUp') applyHeight(height - step);
    else if (event.key === 'ArrowDown') applyHeight(height + step);
    else if (event.key === 'Home') applyHeight(MIN_HEIGHT);
    else if (event.key === 'End') applyHeight(MAX_HEIGHT);
    else return;
    event.preventDefault();
    saveHeight(key, height);
  };

  handle.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove, { passive: false });
  window.addEventListener('pointerup', finishPointer);
  window.addEventListener('pointercancel', finishPointer);
  handle.addEventListener('keydown', onKeyDown);

  return () => {
    finishPointer();
    handle.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', finishPointer);
    window.removeEventListener('pointercancel', finishPointer);
    handle.removeEventListener('keydown', onKeyDown);
  };
}
