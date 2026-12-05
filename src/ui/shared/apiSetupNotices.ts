import type { GlobalTierSummary } from '../../services/tierManager';
import type { SlotId } from '../../config/types';

export interface ApiSetupNotice {
  id: string;
  title: string;
  body: string;
  /** The Settings card that fixes this notice; enables a one-tap deep link. */
  slotId?: SlotId;
}

export function escapeNoticeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

const GENERIC_REASON = /^(No API key|No base URL|No model|Provider has not passed)/i;

/**
 * A slot needs attention while it is not running on an online AI provider.
 * This mirrors the API health lamps, so a notice disappears as soon as its
 * slot is connected and has passed its connection test.
 */
export function isSlotConnected(summary: GlobalTierSummary, slotId: SlotId): boolean {
  const slot = summary.slots[slotId];
  return Boolean(slot) && slot.tier < 3 && slot.label === 'Online AI';
}

/** Extra context for a slot that is not connected (offline, cooldown, expired test). */
export function slotStatusDetail(summary: GlobalTierSummary, slotId: SlotId): string {
  const reason = summary.slots[slotId]?.reason?.trim();
  if (!reason) return '';
  if (reason === 'No internet connection') return 'You appear to be offline right now.';
  if (GENERIC_REASON.test(reason)) return '';
  return reason;
}

export function renderApiSetupNoticeSections(notices: ApiSetupNotice[]): string {
  return notices
    .map((notice) => `<section data-notice="${escapeNoticeHtml(notice.id)}"><h3>${escapeNoticeHtml(notice.title)}</h3><p>${escapeNoticeHtml(notice.body)}</p>${notice.slotId ? `<button type="button" class="btn btn-secondary" data-open-settings-slot="${escapeNoticeHtml(notice.slotId)}">Fix in Settings</button>` : ''}</section>`)
    .join('');
}

/**
 * Collapsed "Read before use" panel. Returns an empty string when there is
 * nothing left to warn about, so no empty box stays on screen.
 */
export function renderApiSetupPanel(options: {
  panelId: string;
  panelClass: string;
  hintClass: string;
  contentClass: string;
  actionsClass: string;
  openSettingsId: string;
  moveBottomId: string;
  notices: ApiSetupNotice[];
  open?: boolean;
}): string {
  if (!options.notices.length) return '';
  const count = options.notices.length;
  const hint = count === 1 ? '1 item to review' : `${count} items to review`;
  return `<details class="${options.panelClass}" id="${options.panelId}" ${options.open ? 'open' : ''}>
    <summary><span>Read before use</span><span class="${options.hintClass}">${hint}</span></summary>
    <div class="${options.contentClass}">
      ${renderApiSetupNoticeSections(options.notices)}
      <div class="btn-row ${options.actionsClass}">
        <button type="button" class="btn btn-primary" id="${options.openSettingsId}">Open API Settings</button>
        <button type="button" class="btn btn-secondary" id="${options.moveBottomId}">Move to bottom</button>
      </div>
    </div>
  </details>`;
}
