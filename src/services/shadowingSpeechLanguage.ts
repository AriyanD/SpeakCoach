const AZURE_PRONUNCIATION_LOCALES = new Set([
  'ar-EG', 'ar-SA', 'ca-ES', 'zh-HK', 'zh-CN', 'zh-TW', 'da-DK', 'nl-NL',
  'en-AU', 'en-CA', 'en-IN', 'en-GB', 'en-US', 'fi-FI', 'fr-CA', 'fr-FR',
  'de-DE', 'hi-IN', 'it-IT', 'ja-JP', 'ko-KR', 'ms-MY', 'nb-NO', 'pl-PL',
  'pt-BR', 'pt-PT', 'ru-RU', 'es-MX', 'es-ES', 'sv-SE', 'ta-IN', 'th-TH', 'vi-VN'
]);


export function normalizeSpeechLocale(locale: string | null | undefined, fallback = 'en-US'): string {
  const candidate = (locale ?? '').trim();
  return /^[a-z]{2,3}-[A-Z]{2,4}$/i.test(candidate) ? candidate : fallback;
}

export function isAzurePronunciationLocaleSupported(locale: string): boolean {
  return AZURE_PRONUNCIATION_LOCALES.has(locale);
}

export function getElevenLabsLanguageCode(locale: string, _modelId?: string): string | null {
  // Do not maintain a client-side language allow-list. ElevenLabs model support
  // changes independently of app releases; pass a valid ISO-639-1 hint and let
  // the selected model/service decide whether it can synthesize the language.
  const normalized = locale.trim();
  if (!/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i.test(normalized)) return null;
  return normalized.split('-')[0].toLowerCase();
}

export function toWhisperLanguageCode(locale: string): string {
  return normalizeSpeechLocale(locale).split('-')[0].toLowerCase();
}
