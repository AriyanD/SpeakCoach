import type { ShadowingLanguageCode } from './shadowingLanguages';

type FocusRule = { pattern: RegExp; label: string; instruction: string };

const RULES: Partial<Record<Exclude<ShadowingLanguageCode, 'en'>, FocusRule[]>> = {
  ar: [
    { pattern: /[صضطظ]/u, label: 'emphatic consonants', instruction: 'Keep the tongue retracted for the emphatic consonant and preserve its contrast with its plain counterpart' },
    { pattern: /[عحخغ]/u, label: 'throat consonants', instruction: 'Shape the consonant clearly in the throat without adding an extra vowel' },
    { pattern: /[ق]/u, label: 'qaf', instruction: 'Keep ق distinct from ك and release it cleanly' },
    { pattern: /[ّ]/u, label: 'shadda', instruction: 'Hold the doubled consonant briefly rather than shortening it' },
    { pattern: /[اوي]/u, label: 'long vowels', instruction: 'Give the long vowel its full duration and avoid shortening it' }
  ],
  de: [
    { pattern: /ch/iu, label: 'ich-/ach-Laut', instruction: 'Produce the appropriate German ch fricative clearly' },
    { pattern: /[äöü]/iu, label: 'umlauted vowels', instruction: 'Keep the front rounded vowel distinct and avoid replacing it with its unrounded pair' },
    { pattern: /[ptkbdg]$/iu, label: 'final devoicing', instruction: 'Devoice the final obstruent while keeping the preceding vowel clear' },
    { pattern: /[str]?sch|tsch/iu, label: 'German consonant clusters', instruction: 'Articulate the consonant sequence without inserting a vowel' }
  ],
  es: [
    { pattern: /rr|r(?=[aeiouáéíóú])/iu, label: 'Spanish r', instruction: 'Make the tap or trill crisp and avoid turning it into an English-style r' },
    { pattern: /[bvdg](?=[aeiouáéíóú])/iu, label: 'softened consonants', instruction: 'Use the natural softened Spanish consonant between voiced sounds' },
    { pattern: /[jgx]/iu, label: 'Spanish j sound', instruction: 'Use the appropriate breathy velar or uvular fricative, not an English j' },
    { pattern: /[áéíóú]/iu, label: 'written stress', instruction: 'Give the accented vowel clear prominence and keep the syllables balanced' }
  ],
  fr: [
    { pattern: /[aeiouy]n(?:$|[^aeiouy])/iu, label: 'nasal vowels', instruction: 'Nasalise the vowel without pronouncing a separate final n' },
    { pattern: /[aeiou]m(?:$|[^aeiou])/iu, label: 'nasal vowels', instruction: 'Nasalise the vowel and avoid adding a fully released m' },
    { pattern: /u/iu, label: 'French u', instruction: 'Round the lips while keeping the tongue forward; do not merge it with ou' },
    { pattern: /r/iu, label: 'French r', instruction: 'Use a light uvular French r without an English retroflex quality' }
  ],
  it: [
    { pattern: /(.)\1/iu, label: 'double consonants', instruction: 'Hold the doubled consonant long enough to distinguish it from a single consonant' },
    { pattern: /gli/iu, label: 'gli', instruction: 'Blend gli into the Italian palatal lateral sound' },
    { pattern: /gn/iu, label: 'gn', instruction: 'Produce gn as one palatal nasal sound' },
    { pattern: /[cCgG][eEiI]/u, label: 'soft c/g', instruction: 'Use the Italian soft c or g before e/i, not the English sound' }
  ],
  nl: [
    { pattern: /ui/iu, label: 'ui diphthong', instruction: 'Move smoothly through the Dutch ui diphthong without flattening it' },
    { pattern: /ij|ei/iu, label: 'ij/ei diphthong', instruction: 'Keep the Dutch diphthong clear and distinct from a single long vowel' },
    { pattern: /[gch]/iu, label: 'g/ch', instruction: 'Use the Dutch velar or uvular fricative with controlled airflow' },
    { pattern: /sch/iu, label: 'sch cluster', instruction: 'Keep the consonants connected without inserting a vowel' }
  ],
  pt: [
    { pattern: /[ãõ]|ão|ões|ães/iu, label: 'nasal vowels', instruction: 'Maintain the nasal resonance through the vowel or diphthong' },
    { pattern: /lh/iu, label: 'lh', instruction: 'Blend lh into the palatal lateral sound rather than saying l+h' },
    { pattern: /nh/iu, label: 'nh', instruction: 'Produce nh as one palatal nasal sound' },
    { pattern: /[aeiou]s\b/iu, label: 'word-final s', instruction: 'Use the natural Portuguese coda-s sound for the word and keep it linked to the next word if appropriate' }
  ],
  ru: [
    { pattern: /[ьяиюеё]/iu, label: 'soft consonants', instruction: 'Palatalise the preceding consonant where the spelling requires it' },
    { pattern: /[жшщцч]/iu, label: 'Russian sibilants', instruction: 'Keep the sibilant precise and distinct from its neighbouring consonants' },
    { pattern: /[ыэё]/iu, label: 'Russian vowel quality', instruction: 'Keep the vowel quality stable and avoid replacing it with an English vowel' },
    { pattern: /[сткпфх]$/iu, label: 'final devoicing', instruction: 'Devoice the final consonant while maintaining a clean release' }
  ],
  sv: [
    { pattern: /sj|skj|stj/iu, label: 'Swedish sj sound', instruction: 'Use the Swedish sj fricative rather than an English sh sound' },
    { pattern: /tj|kj/iu, label: 'Swedish tj sound', instruction: 'Keep the soft tj sound light and clearly distinct' },
    { pattern: /[åäö]/iu, label: 'Swedish vowels', instruction: 'Keep the Swedish vowel quality and length distinct' },
    { pattern: /[bcdfghjklmnpqrstvwxz]{3,}/iu, label: 'consonant clusters', instruction: 'Move through the consonant cluster smoothly without inserting extra vowels' }
  ],
  tr: [
    { pattern: /ğ/u, label: 'soft ğ', instruction: 'Let ğ lengthen or connect the surrounding vowels naturally; do not add a hard g' },
    { pattern: /[ıİ]/u, label: 'dotless ı', instruction: 'Use the unrounded back vowel ı, distinct from dotted i' },
    { pattern: /[öü]/iu, label: 'rounded front vowels', instruction: 'Keep the lips rounded while maintaining a front tongue position' },
    { pattern: /[aeıioöuü].*[aeıioöuü]/iu, label: 'vowel harmony', instruction: 'Keep suffix vowels consistent with the word’s vowel harmony pattern' }
  ],
  fa: [
    { pattern: /[خغقعح]/u, label: 'Persian throat and uvular sounds', instruction: 'Keep the consonant distinct and avoid substituting an unrelated English sound' },
    { pattern: /[چژش]/u, label: 'Persian postalveolar consonants', instruction: 'Keep the consonant crisp and avoid adding a trailing vowel' },
    { pattern: /[آاووی]/u, label: 'Persian long vowels', instruction: 'Give the vowel a steady, full duration without over-stressing it' },
    { pattern: /[پتک]/u, label: 'Persian stop consonants', instruction: 'Release the stop cleanly without adding an extra syllable' }
  ],
  zh: [
    { pattern: /[一-龯]/u, label: 'Mandarin lexical tones', instruction: 'Give this character its correct lexical tone in context; keep the pitch contour distinct from neighbouring syllables' },
    { pattern: /[儿]/u, label: 'erhua', instruction: 'Blend the erhua ending naturally into the preceding syllable where it is intended' }
  ],
  ja: [
    { pattern: /っ/u, label: 'Japanese geminate consonant', instruction: 'Hold a brief moraic closure before the following consonant' },
    { pattern: /[ー]/u, label: 'long vowels', instruction: 'Maintain the extra mora rather than shortening the vowel' },
    { pattern: /[ん]/u, label: 'moraic ん', instruction: 'Give ん its own mora and let its place of articulation adapt naturally to the next sound' },
    { pattern: /[ゃゅょ]/u, label: 'contracted syllables', instruction: 'Pronounce the small kana together with the preceding kana as one mora' }
  ],
  ko: [
    { pattern: /[ㄱ-ㅎㅏ-ㅣ가-힣]/u, label: 'Korean syllable linking', instruction: 'Link the final consonant (batchim) naturally to the following vowel when Korean sound rules require it' },
    { pattern: /[ㄲㄸㅃㅆㅉ]/u, label: 'tense consonants', instruction: 'Keep the tense consonant firm and unaspirated' }
  ]
};

function pickWord(text: string, match: string, languageCode: ShadowingLanguageCode): string {
  const cleanMatch = match.replace(/^[\p{P}\p{S}]+|[\p{P}\p{S}]+$/gu, '');
  if (!cleanMatch) return text.trim().split(/\s+/u)[0] ?? text.trim();
  if (languageCode === 'zh') return cleanMatch;
  const tokens = text.match(/[\p{L}\p{N}]+/gu) ?? [];
  return tokens.find(token => token.toLocaleLowerCase(languageCode).includes(cleanMatch.toLocaleLowerCase(languageCode))) ?? cleanMatch;
}

export function buildMultilingualPhoneticFocus(text: string, languageCode: Exclude<ShadowingLanguageCode, 'en'>): string {
  const rules = RULES[languageCode] ?? [];
  for (const rule of rules) {
    const match = text.match(rule.pattern)?.[0];
    if (match) {
      const word = pickWord(text, match, languageCode);
      return `In “${word}”, focus on ${rule.label}: ${rule.instruction}.`;
    }
  }

  const words = text.match(/[\p{L}\p{N}]+/gu) ?? [];
  const target = words.reduce((longest, word) => word.length > longest.length ? word : longest, words[0] ?? text.trim());
  if (languageCode === 'zh' || languageCode === 'ja') {
    return `In “${target}”, keep the syllable/mora timing even and preserve each sound clearly; avoid rushing the phrase.`;
  }
  return `In “${target}”, give the stressed syllable clear prominence, keep adjacent sounds connected, and maintain the natural rhythm of the full sentence.`;
}
