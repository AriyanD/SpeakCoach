import { escapeHtml } from './html';

export interface ApiHealthLampItem {
  name: string;
  connected: boolean;
  /** A non-API local fallback can provide the capability while the API is down. */
  fallbackAvailable?: boolean;
}

export type ApiHealthLampState = 'connected' | 'partial' | 'disconnected';

export function getApiHealthLampState(items: ApiHealthLampItem[]): ApiHealthLampState {
  const connected = items.filter(item => item.connected).length;
  const available = items.filter(item => item.connected || item.fallbackAvailable).length;
  if (connected === items.length && items.length > 0) return 'connected';
  if (available > 0) return 'partial';
  return 'disconnected';
}

export function renderApiHealthLamp(id: string, items: ApiHealthLampItem[], iconHtml = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 7v5l3 2"/></svg>'): string {
  const state = getApiHealthLampState(items);
  const details = encodeURIComponent(JSON.stringify(items));
  const label = state === 'connected' ? 'Connected' : state === 'partial' ? 'Partially connected' : 'Disconnected';
  return `<button type="button" class="api-health-lamp is-${state} api-health-title-icon${state === 'disconnected' ? ' api-health-attention' : ''}" data-api-health-lamp="${escapeHtml(id)}" data-api-health-details="${details}" aria-label="${escapeHtml(id)}: ${label}" aria-expanded="false" title="${escapeHtml(id)}: ${label}">${iconHtml}</button>`;
}

const handlers = new WeakMap<HTMLElement, (event: Event) => void>();

export function bindApiHealthLamps(root: HTMLElement): void {
  const previous = handlers.get(root);
  if (previous) root.removeEventListener('click', previous);
  const handler = (event: Event): void => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const button = target.closest<HTMLButtonElement>('[data-api-health-lamp]');
    if (!button || !root.contains(button)) {
      root.querySelectorAll<HTMLElement>('.api-health-lamp-popover').forEach(node => node.remove());
      root.querySelectorAll<HTMLButtonElement>('[data-api-health-lamp]').forEach(node => node.setAttribute('aria-expanded', 'false'));
      return;
    }
    const host = button.closest<HTMLElement>('.sh-sentence-set-heading, .sh-exercise-heading, .sh-translation-card-header') ?? button.parentElement;
    const existing = host?.querySelector<HTMLElement>('.api-health-lamp-popover');
    root.querySelectorAll<HTMLElement>('.api-health-lamp-popover').forEach(node => node.remove());
    root.querySelectorAll<HTMLButtonElement>('[data-api-health-lamp]').forEach(node => node.setAttribute('aria-expanded', 'false'));
    if (existing) return;
    let items: ApiHealthLampItem[] = [];
    try { items = JSON.parse(decodeURIComponent(button.dataset.apiHealthDetails ?? '[]')) as ApiHealthLampItem[]; } catch { /* ignore malformed UI data */ }
    const popover = document.createElement('div');
    popover.className = 'api-health-lamp-popover';
    popover.setAttribute('role', 'status');
    const heading = document.createElement('strong');
    heading.textContent = button.dataset.apiHealthLamp ?? 'API status';
    popover.appendChild(heading);
    items.forEach(item => {
      const row = document.createElement('div');
      row.className = 'api-health-lamp-row';
      const name = document.createElement('span');
      name.textContent = item.name;
      const status = document.createElement('span');
      status.className = item.connected ? 'is-connected' : item.fallbackAvailable ? 'is-fallback' : 'is-disconnected';
      status.textContent = item.connected
        ? 'API connected'
        : item.fallbackAvailable
          ? 'API unavailable · Built-in Voice Generator available'
          : item.name === 'Voice / TTS'
            ? 'برای تولید صدا به API قابل استفاده یا دانلود مدل آفلاین نیاز است.'
            : 'API unavailable — configure and verify a provider';
      row.append(name, status);
      popover.appendChild(row);
      if (item.name === 'Voice / TTS') {
        const help = document.createElement('small');
        help.className = 'api-health-lamp-help';
        help.textContent = 'برای تولید صدا به API قابل استفاده یا دانلود مدل آفلاین نیاز است.';
        popover.appendChild(help);
      }
    });
    (host ?? button.parentElement)?.appendChild(popover);
    button.setAttribute('aria-expanded', 'true');
  };
  root.addEventListener('click', handler);
  handlers.set(root, handler);
}


/** Update only the local TTS fallback state; API connection truth remains untouched. */
export function setApiHealthLampFallbackAvailability(root: HTMLElement, id: string, available: boolean): void {
  root.querySelectorAll<HTMLButtonElement>('[data-api-health-lamp]').forEach(button => {
    if (button.dataset.apiHealthLamp !== id) return;
    let items: ApiHealthLampItem[] = [];
    try { items = JSON.parse(decodeURIComponent(button.dataset.apiHealthDetails ?? '[]')) as ApiHealthLampItem[]; } catch { return; }
    const updated = items.map(item => item.name === 'Voice / TTS' ? { ...item, fallbackAvailable: available } : item);
    button.dataset.apiHealthDetails = encodeURIComponent(JSON.stringify(updated));
    const state = getApiHealthLampState(updated);
    button.classList.remove('is-connected', 'is-partial', 'is-disconnected', 'api-health-attention');
    button.classList.add(`is-${state}`);
    if (state === 'disconnected') button.classList.add('api-health-attention');
    const label = state === 'connected' ? 'Connected' : state === 'partial' ? 'Partially available' : 'Disconnected';
    button.setAttribute('aria-label', `${id}: ${label}`);
    button.title = `${id}: ${label}`;
  });
}
