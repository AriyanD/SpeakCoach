const installedDocuments = new WeakSet<Document>();

/* Buttons that must NOT flash purple when tapped:
   - colored buttons keep their own colour (type 2)
   - toggles / selected pills show a persistent ON state instead (type 3)
   - bottom navigation */
const NO_TAP_FEEDBACK = [
  '.btn-primary', '.btn-danger', '.btn-record', '#sh-generate-ai-btn', '#sh-play-normal-btn',
  '#ielts-skip-question-btn', '.sh-play-main-btn', '#sh-record-btn', '.sh-translate-btn',
  '.sh-grammar-btn', '.settings-save-button', '.ielts-set-start', '.ielts-refresh-btn',
  '.sh-grammar-chat-send', '.sh-result-chip', '.sh-api-notice-toggle',
  '[data-variant="primary"]', '[data-tone="danger"]',
  '[aria-pressed]', '[aria-selected]', '[aria-checked]', '[aria-expanded]', '[aria-current]',
  '.is-on', '.is-off', '.active', '.is-playing', '.pill-btn', '.quick-setup-toggle', '.nav-btn', '.api-health-lamp',
].join(',');

/** Visual-only: adds `.gl-tap` for 350 ms after a tap on a neutral (colourless) button. */
export function installGlassButtonFeedback(doc: Document): void {
  if (installedDocuments.has(doc)) return;
  installedDocuments.add(doc);

  const timers = new WeakMap<HTMLElement, ReturnType<typeof setTimeout>>();
  doc.addEventListener('click', (event: MouseEvent) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const control = target.closest<HTMLElement>('button, [role="button"]');
    if (!control || control.matches(':disabled, [aria-disabled="true"]')) return;
    if (control.matches(NO_TAP_FEEDBACK)) return;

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
