const installedDocuments = new WeakSet<Document>();

/** Adds visual-only post-click feedback to native and ARIA button controls. */
export function installGlassButtonFeedback(doc: Document): void {
  if (installedDocuments.has(doc)) return;
  installedDocuments.add(doc);

  const timers = new WeakMap<HTMLElement, ReturnType<typeof setTimeout>>();
  doc.addEventListener('click', (event: MouseEvent) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const control = target.closest<HTMLElement>('button, [role="button"]');
    if (!control || control.matches(':disabled, [aria-disabled="true"]')) return;

    const previousTimer = timers.get(control);
    if (previousTimer) clearTimeout(previousTimer);
    control.classList.add('gl-tap');
    const timer = setTimeout(() => {
      control.classList.remove('gl-tap');
      timers.delete(control);
    }, 350);
    timers.set(control, timer);
  }, true);
}
