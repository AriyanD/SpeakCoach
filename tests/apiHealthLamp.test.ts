import { describe, expect, it } from 'vitest';
import { getApiHealthLampState, renderApiHealthLamp } from '../src/ui/shared/apiHealthLamp';

describe('API health lamps', () => {
  it('uses the connected state only when every required API is verified', () => {
    expect(getApiHealthLampState([{ name: 'TTS', connected: true }, { name: 'STT', connected: true }])).toBe('connected');
  });

  it('uses amber when one of multiple required APIs is unavailable', () => {
    expect(getApiHealthLampState([{ name: 'TTS', connected: true }, { name: 'STT', connected: false }])).toBe('partial');
  });

  it('uses amber when the API is unavailable but the built-in voice fallback is available', () => {
    expect(getApiHealthLampState([{ name: 'Voice / TTS', connected: false, fallbackAvailable: true }])).toBe('partial');
  });

  it('uses red when all required APIs are unavailable', () => {
    expect(getApiHealthLampState([{ name: 'TTS', connected: false }, { name: 'STT', connected: false }])).toBe('disconnected');
  });

  it('renders a text-free, accessible lamp with its API details attached', () => {
    const html = renderApiHealthLamp('Exercise', [{ name: 'TTS', connected: true }, { name: 'STT', connected: false }]);
    expect(html).toContain('api-health-lamp is-partial');
    expect(html).not.toContain('api-health-attention');
    expect(html).toContain('aria-label="Exercise: Partially connected"');
    expect(html).toContain('data-api-health-details=');
    expect(html).not.toContain('Connected</span>');
  });
  it('keeps API connection status distinct from a local fallback in popover details', () => {
    const html = renderApiHealthLamp('Exercise', [{ name: 'Voice / TTS', connected: false, fallbackAvailable: true }]);
    expect(html).toContain('is-partial');
    expect(html).toContain('fallbackAvailable');
  });

  it('does not bake localized fallback helper copy into the API lamp markup', () => {
    const html = renderApiHealthLamp('Exercise', [{ name: 'Voice / TTS', connected: false, fallbackAvailable: false }]);
    expect(html).not.toContain('برای تولید صدا');
  });

  it('marks disconnected lamps for a short attention pulse', () => {
    const html = renderApiHealthLamp('Exercise', [{ name: 'TTS', connected: false }]);
    expect(html).toContain('api-health-lamp is-disconnected api-health-title-icon api-health-attention');
  });

});
