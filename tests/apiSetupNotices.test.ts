import { describe, expect, it } from 'vitest';
import { isSlotConnected, renderApiSetupPanel, slotStatusDetail } from '../src/ui/shared/apiSetupNotices';
import type { GlobalTierSummary } from '../src/services/tierManager';
import type { SlotId } from '../src/config/types';

const ids: SlotId[] = ['voice_tts', 'pronunciation_scoring', 'ielts_stt', 'llm_evaluator', 'llm_generator', 'llm_translation'];

function summary(online: SlotId[], reasons: Partial<Record<SlotId, string>> = {}): GlobalTierSummary {
  const slots = {} as GlobalTierSummary['slots'];
  for (const id of ids) {
    const on = online.includes(id);
    slots[id] = { slotId: id, providerId: 'x', providerName: 'X', tier: on ? 1 : 3, label: on ? 'Online AI' : 'Basic offline', detailLabel: '', isFallback: !on, reason: reasons[id] };
  }
  return { label: 'Online AI', onlineSlotsCount: online.length, totalSlotsCount: 6, isOnlineNetwork: true, slots };
}

describe('API setup notices', () => {
  it('treats only online tested slots as connected', () => {
    const s = summary(['voice_tts']);
    expect(isSlotConnected(s, 'voice_tts')).toBe(true);
    expect(isSlotConnected(s, 'llm_generator')).toBe(false);
  });

  it('renders nothing when there are no notices', () => {
    expect(renderApiSetupPanel({ panelId: 'p', panelClass: 'c', hintClass: 'h', contentClass: 'k', actionsClass: 'a', openSettingsId: 'o', moveBottomId: 'm', notices: [] })).toBe('');
  });

  it('renders one section per notice with open-settings first and move-to-bottom second', () => {
    const html = renderApiSetupPanel({ panelId: 'p', panelClass: 'c', hintClass: 'h', contentClass: 'k', actionsClass: 'a', openSettingsId: 'o', moveBottomId: 'm', notices: [{ id: 'a', title: 'A', body: 'x' }, { id: 'b', title: 'B', body: 'y' }] });
    expect(html.match(/<section /g)?.length).toBe(2);
    expect(html.indexOf('id="o"')).toBeLessThan(html.indexOf('id="m"'));
    expect(html).toContain('2 items to review');
  });

  it('keeps generic setup reasons out of the detail line', () => {
    expect(slotStatusDetail(summary([], { voice_tts: 'No API key configured' }), 'voice_tts')).toBe('');
    expect(slotStatusDetail(summary([], { voice_tts: 'No internet connection' }), 'voice_tts')).toContain('offline');
    expect(slotStatusDetail(summary([], { voice_tts: 'API 1 is cooling down' }), 'voice_tts')).toBe('API 1 is cooling down');
  });
});
