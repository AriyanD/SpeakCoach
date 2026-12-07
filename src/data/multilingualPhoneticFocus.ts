import type { ShadowingLanguageCode } from './shadowingLanguages';

type FocusRule = { pattern: RegExp; label: string; instruction: string; priority: number };

const RULES: Partial<Record<Exclude<ShadowingLanguageCode, 'en'>, FocusRule[]>> = {
  ar: [
    { pattern: /[صضطظ]/u, label: 'emphatic consonants', instruction: 'Retract the back of the tongue for this emphatic sound; keep it clearly darker than س، د، ت or ز', priority: 10 },
    { pattern: /[عغحخ]/u, label: 'pharyngeal and uvular consonants', instruction: 'Make the throat constriction audible but controlled, without inserting a helping vowel', priority: 9 },
    { pattern: /ق/u, label: 'qaf versus kaf', instruction: 'Articulate ق farther back than ك and keep the two places of articulation distinct', priority: 9 },
    { pattern: /ّ/u, label: 'shadda and consonant length', instruction: 'Give the doubled consonant a real hold; do not turn it into two separated syllables', priority: 10 },
    { pattern: /[ءأإؤئ]/u, label: 'hamza onset', instruction: 'Make the glottal onset clear where the hamza occurs, without adding a preceding glide', priority: 8 },
    { pattern: /ال[تثدذرزسشصضطظلن]/u, label: 'sun-letter assimilation', instruction: 'Assimilate the lām of ال into the following sun letter and sustain that consonant naturally', priority: 8 },
    { pattern: /[آ]/u, label: 'long ā', instruction: 'Hold the open ā vowel for its full length rather than clipping it', priority: 7 },
    { pattern: /[وي]/u, label: 'long vowel and glide contrast', instruction: 'Keep the vowel or glide smooth and avoid inserting an extra syllable', priority: 3 }
  ],
  de: [
    { pattern: /tsch|sch(?:t|p)?/iu, label: 'German sch and tsch clusters', instruction: 'Keep the postalveolar sound connected to the following consonant; do not insert a vowel', priority: 10 },
    { pattern: /ch/iu, label: 'ich-Laut or ach-Laut', instruction: 'Choose the front ich-Laut after front vowels or the back ach-Laut after back vowels; avoid an English “ch”', priority: 9 },
    { pattern: /[äöü]/iu, label: 'umlaut vowels', instruction: 'Keep the tongue forward for the umlaut and, for ö/ü, round the lips without turning it into the nearest plain vowel', priority: 9 },
    { pattern: /[aeiouäöü]h/iu, label: 'long vowel marked by h', instruction: 'Let the vowel carry the length; the h is not pronounced as a separate consonant', priority: 8 },
    { pattern: /[b-df-hj-np-tv-z]$/iu, label: 'final devoicing', instruction: 'Devoice the final consonant while keeping the preceding vowel steady', priority: 8 },
    { pattern: /pf/iu, label: 'pf affricate', instruction: 'Begin with a brief p closure and release directly into f in one movement', priority: 8 },
    { pattern: /[zß]/u, label: 'German sibilants', instruction: 'Keep z as /ts/ and ß as a voiceless /s/; do not pronounce them like English z', priority: 7 },
    { pattern: /[aeiouäöü]r\b/iu, label: 'vocalised r ending', instruction: 'Let the unstressed or syllable-final r colour the vowel naturally instead of adding a strong English r', priority: 6 },
    { pattern: /[A-ZÄÖÜ][a-zäöüß]+(?:[A-ZÄÖÜ][a-zäöüß]+)+/u, label: 'compound word stress', instruction: 'Give the first element of the compound the main stress and keep the remaining elements lighter', priority: 6 }
  ],
  es: [
    { pattern: /rr/iu, label: 'strong rolled rr', instruction: 'Use a sustained alveolar trill with several light tongue-tip contacts; do not replace it with an English r', priority: 10 },
    { pattern: /\\br(?=[aeiouáéíóú])/iu, label: 'word-initial rolled r', instruction: 'Use a clear alveolar trill at the beginning of the word; do not reduce it to the single tap used between vowels', priority: 10 },
    { pattern: /(?<=[aeiouáéíóú])[r](?=[aeiouáéíóú])/iu, label: 'intervocalic tapped r', instruction: 'Make one quick tongue-tip tap between the vowels, not a sustained trill or an English approximant', priority: 9 },
    { pattern: /(?<=[aeiouáéíóú])[bv](?=[aeiouáéíóú])/iu, label: 'soft Spanish b/v', instruction: 'Between voiced sounds, relax the lips into the Spanish approximant rather than making a full English-style stop', priority: 8 },
    { pattern: /(?<=[aeiouáéíóú])d(?=[aeiouáéíóú])/iu, label: 'soft Spanish d', instruction: 'Use a light dental approximant between vowels, with the tongue near the upper teeth', priority: 8 },
    { pattern: /(?<=[aeiouáéíóú])g(?=[aeiouáéíóú])/iu, label: 'soft Spanish g', instruction: 'Between vowels, soften g into a voiced velar approximant instead of a hard stop', priority: 8 },
    { pattern: /[jJ]|ge|gi/iu, label: 'Spanish jota and soft g', instruction: 'Use the voiceless velar or uvular fricative; it should not sound like English j or h', priority: 8 },
    { pattern: /[áéíóú]/iu, label: 'written accent and lexical stress', instruction: 'Place the strongest beat on the accented syllable, even when it is not the usual penultimate syllable', priority: 9 },
    { pattern: /[cC]e|[cC]i|z/iu, label: 'c/z sibilant', instruction: 'Use the target variety consistently: /θ/ in most of Spain or /s/ in seseante varieties; avoid switching mid-sentence', priority: 6 },
    { pattern: /h/iu, label: 'silent h', instruction: 'Do not pronounce the written h; connect the surrounding vowels smoothly', priority: 7 },
    { pattern: /[ñÑ]/u, label: 'ñ palatal nasal', instruction: 'Produce ñ as one palatal nasal, similar to the middle sound in “canyon”, not n followed by y', priority: 8 }
  ],
  fr: [
    { pattern: /[aeiouy]n(?:$|[^aeiouy])/iu, label: 'nasal vowel before n', instruction: 'Nasalise the vowel and do not release a separate n unless the next syllable begins with it', priority: 10 },
    { pattern: /[aeiou]m(?:$|[^aeiou])/iu, label: 'nasal vowel before m', instruction: 'Keep the resonance in the vowel; avoid closing the lips for a fully pronounced final m', priority: 10 },
    { pattern: /œu|eu/iu, label: 'French eu vowel', instruction: 'Shape a rounded mid-front vowel; keep it distinct from both /ø/’s neighbouring vowels and plain /u/', priority: 8 },
    { pattern: /ou/iu, label: 'French ou vowel', instruction: 'Keep the tongue high and back with rounded lips; do not confuse /u/ with the front vowel in tu', priority: 8 },
    { pattern: /u/iu, label: 'French u versus ou', instruction: 'Keep the tongue forward while rounding the lips; this is not the back vowel written ou', priority: 7 },
    { pattern: /ill|ille/iu, label: 'French ill glide', instruction: 'In words where ill is pronounced /j/, glide smoothly into the following vowel rather than saying a full l', priority: 8 },
    { pattern: /oi/iu, label: 'oi glide', instruction: 'Move from the rounded /w/ glide into the open vowel without inserting a pause', priority: 8 },
    { pattern: /[aeiou]r/iu, label: 'French uvular r', instruction: 'Use a light uvular friction or vibration; avoid an English retroflex r', priority: 6 },
    { pattern: /\b(?:les|des|mes|nos|vous|ils|elles)\s+[aeiouh]/iu, label: 'liaison across words', instruction: 'Link the normally silent final consonant to the following vowel where standard liaison is expected', priority: 9 },
    { pattern: /[aeiou]e\b/iu, label: 'mute e and phrase rhythm', instruction: 'Avoid giving a written final e an extra syllable; keep the phrase grouped into natural French rhythm units', priority: 5 }
  ],
  it: [
    { pattern: /(.)\1/iu, label: 'double consonant', instruction: 'Hold the closure or constriction noticeably longer than for a single consonant; the length changes meaning in Italian', priority: 10 },
    { pattern: /gli/iu, label: 'palatal gli', instruction: 'Blend gli into the single palatal lateral /ʎ/ rather than pronouncing a separate g and l', priority: 10 },
    { pattern: /gn/iu, label: 'palatal gn', instruction: 'Pronounce gn as one palatal nasal /ɲ/, not as g followed by n', priority: 9 },
    { pattern: /sci|sce/iu, label: 'soft sc', instruction: 'Pronounce sci/sce with the Italian /ʃ/ sound, not the hard sound of sc before a/o/u', priority: 9 },
    { pattern: /chi|che/iu, label: 'hard ch', instruction: 'Keep the k sound before e/i; the h preserves the hard c pronunciation', priority: 8 },
    { pattern: /ci|ce/iu, label: 'soft c', instruction: 'Use the Italian /tʃ/ sound before e/i, not an English s sound', priority: 8 },
    { pattern: /gi|ge/iu, label: 'soft g', instruction: 'Use the Italian /dʒ/ sound before e/i and keep it distinct from hard g', priority: 8 },
    { pattern: /[àèìòù]/iu, label: 'written stress', instruction: 'Give the accented final syllable clear prominence without lengthening it excessively', priority: 9 },
    { pattern: /[zZ]/u, label: 'Italian z', instruction: 'Use the appropriate Italian /ts/ or /dz/ affricate rather than an English z', priority: 6 },
    { pattern: /[aeiou]h/iu, label: 'silent h', instruction: 'Treat h as a spelling marker, not a sound; move directly into the vowel', priority: 7 }
  ],
  nl: [
    { pattern: /ui/iu, label: 'Dutch ui diphthong', instruction: 'Start with the open central quality and glide toward the rounded ending; avoid flattening it to English “oy”', priority: 10 },
    { pattern: /eu/iu, label: 'Dutch eu vowel', instruction: 'Keep the mid-front vowel rounded; do not replace it with the English vowel in “you”', priority: 9 },
    { pattern: /ij|ei/iu, label: 'Dutch ij/ei diphthong', instruction: 'Make the diphthong glide clearly from its open start to its close ending', priority: 9 },
    { pattern: /oe/iu, label: 'Dutch oe vowel', instruction: 'Use a steady close back /u/ vowel, not an English-style diphthong', priority: 8 },
    { pattern: /sch/iu, label: 'sch consonant sequence', instruction: 'Keep the sibilant and following velar fricative connected; do not insert a vowel', priority: 9 },
    { pattern: /[gG]|ch/iu, label: 'Dutch g/ch fricative', instruction: 'Use the strong Dutch velar or uvular fricative with continuous airflow, not a stop', priority: 7 },
    { pattern: /ng\b/iu, label: 'ng ending', instruction: 'Finish with the velar nasal /ŋ/ and avoid adding a hard g release', priority: 8 },
    { pattern: /[aeiou]en\b/iu, label: 'reduced -en ending', instruction: 'In ordinary speech, reduce the unstressed ending naturally while keeping the main syllable clear', priority: 6 },
    { pattern: /[vVfFsSzZ]/u, label: 'Dutch voiced and voiceless fricatives', instruction: 'Maintain the voicing contrast and do not let v/f or z/s collapse into one sound', priority: 6 }
  ],
  pt: [
    { pattern: /ão|ães|ões|[ãõ]/iu, label: 'nasal vowels and diphthongs', instruction: 'Keep nasal resonance through the vowel; do not add a separate n or m at the end', priority: 10 },
    { pattern: /lh/iu, label: 'lh palatal lateral', instruction: 'Produce lh as one palatal lateral sound, not as a sequence of l plus h', priority: 9 },
    { pattern: /nh/iu, label: 'nh palatal nasal', instruction: 'Produce nh as one palatal nasal /ɲ/, not as n followed by h', priority: 9 },
    { pattern: /[cç]e|[cç]i/iu, label: 'soft c/ç', instruction: 'Use the voiceless sibilant and keep it distinct from the /k/ sound of c before a/o/u', priority: 8 },
    { pattern: /[jJ]|ge|gi/iu, label: 'Portuguese j and soft g', instruction: 'Use the voiced postalveolar fricative /ʒ/, not the English affricate in “judge”', priority: 8 },
    { pattern: /[rR]{2}|\b[rR]/u, label: 'strong r', instruction: 'Use the strong Portuguese r appropriate to the word position and the pt-PT model; do not use an English r', priority: 8 },
    { pattern: /[sS]$/u, label: 'word-final s', instruction: 'In pt-PT, use the appropriate voiceless or voiced postalveolar coda sound before the next consonant', priority: 7 },
    { pattern: /[áéíóúâêô]/iu, label: 'stressed open or closed vowel', instruction: 'Give the marked syllable the main stress and preserve the vowel quality indicated by its accent', priority: 8 },
    { pattern: /[eE]m\b|[aA]m\b/iu, label: 'nasal ending', instruction: 'Nasalise the ending and avoid pronouncing m as a fully released consonant', priority: 7 }
  ],
  ru: [
    { pattern: /[ь][яюеёи]/iu, label: 'soft sign and palatalisation', instruction: 'Keep the preceding consonant soft and move directly into the following vowel without adding a y syllable', priority: 10 },
    { pattern: /[жшщцч]/iu, label: 'Russian sibilants', instruction: 'Keep this sibilant’s place and duration precise; distinguish щ from ш and ч from ц', priority: 9 },
    { pattern: /[ы]/u, label: 'Russian ы vowel', instruction: 'Keep the tongue retracted for ы; do not substitute the English “ee” vowel', priority: 10 },
    { pattern: /[ё]/u, label: 'ё under stress', instruction: 'Give ё its stressed /o/ quality with a clear y-like onset where appropriate; do not reduce it to е', priority: 9 },
    { pattern: /[яюе]т?\b/iu, label: 'soft consonant before iotated vowel', instruction: 'Palatalise the preceding consonant where the spelling calls for it, then move smoothly into the vowel', priority: 7 },
    { pattern: /[оа][^аеёиоуыэюя]*[оа]/iu, label: 'unstressed vowel reduction', instruction: 'Keep unstressed о/а reduced toward [ə] or [ɐ] while preserving the stressed vowel clearly', priority: 7 },
    { pattern: /[бвгдзж]$/iu, label: 'final devoicing', instruction: 'Devoice the final voiced obstruent; do not release it as a voiced consonant', priority: 8 },
    { pattern: /[тднлрсз]ь/u, label: 'soft consonant ending', instruction: 'Finish the consonant with palatalisation rather than adding a separate vowel', priority: 8 },
    { pattern: /вств|здн|стн/iu, label: 'consonant cluster simplification', instruction: 'Pronounce the natural Russian cluster without inserting vowels; some written consonants may be weakened or omitted', priority: 6 }
  ],
  sv: [
    { pattern: /sj|skj|stj| skj/iu, label: 'Swedish sj sound', instruction: 'Use the Swedish sj fricative with the target dialect’s rounded/back quality; do not substitute English sh', priority: 10 },
    { pattern: /tj|kj|k(?=[eiy])/iu, label: 'Swedish tj sound', instruction: 'Use the soft palatal Swedish sound before a front vowel, not a hard k', priority: 9 },
    { pattern: /[åäö]/iu, label: 'Swedish vowel quality', instruction: 'Keep this distinct Swedish vowel’s tongue position and lip shape stable; do not merge å, ä and ö', priority: 8 },
    { pattern: /[aeiouyåäö]r[dtlns]/iu, label: 'Swedish retroflex sequence', instruction: 'Let r assimilate with the following dental consonant to form the Swedish retroflex sound', priority: 9 },
    { pattern: /[aeiouyåäö]r\b/iu, label: 'Swedish r', instruction: 'Use a clear Swedish tongue-tip r and avoid an English approximant', priority: 7 },
    { pattern: /[bcdfghjklmnpqrstvwxz]{3,}/iu, label: 'Swedish consonant cluster', instruction: 'Move through the full cluster without inserting a vowel between consonants', priority: 8 },
    { pattern: /[eE]n\b|[eE]tt\b/iu, label: 'en/ett word boundary', instruction: 'Keep the article attached rhythmically to the noun while preserving the noun’s initial consonant', priority: 5 },
    { pattern: /[a-zåäö]+(?:\s+[a-zåäö]+){2,}/iu, label: 'Swedish pitch accent and stress', instruction: 'Give the main lexical stress clear prominence and let the word melody remain natural rather than making every syllable equally strong', priority: 2 }
  ],
  tr: [
    { pattern: /ğ/u, label: 'soft ğ', instruction: 'Do not pronounce a hard g; lengthen the preceding vowel or make a smooth transition between the surrounding vowels', priority: 10 },
    { pattern: /[ıİ]/u, label: 'dotted and dotless i', instruction: 'Keep dotless ı as an unrounded back vowel and dotted i as a front vowel; do not merge them', priority: 10 },
    { pattern: /[öü]/iu, label: 'front rounded vowels', instruction: 'Keep the tongue forward while rounding the lips; distinguish ö from o and ü from u', priority: 9 },
    { pattern: /[çş]/iu, label: 'Turkish ç and ş', instruction: 'Use the clear /tʃ/ affricate for ç and /ʃ/ for ş, without adding a following vowel', priority: 8 },
    { pattern: /[cC]/u, label: 'Turkish c', instruction: 'Pronounce c as /dʒ/, like the middle sound in “judge”, not as /k/ or /s/', priority: 8 },
    { pattern: /[aeıioöuü].*[aeıioöuü]/iu, label: 'vowel harmony in suffixes', instruction: 'Check the suffix vowel against the final vowel of the stem and preserve the front/back and rounded/unrounded harmony', priority: 4 },
    { pattern: /[kptç]$/iu, label: 'final stop and suffix transition', instruction: 'Release the final stop cleanly and keep any following suffix transition smooth', priority: 6 },
    { pattern: /[jJ]/u, label: 'Turkish y glide', instruction: 'Use a light palatal glide to connect the adjacent vowels without creating an extra syllable', priority: 7 }
  ],
  fa: [
    { pattern: /می‌|نمی‌/u, label: 'Persian prefix linking', instruction: 'Keep the mi-/nemi- prefix attached to the verb as one rhythmic word; preserve the ZWNJ boundary without pausing', priority: 10 },
    { pattern: /هٔ|ۀ|خانه|نامه/u, label: 'ezafe connection', instruction: 'Link the noun to its following modifier with a light -e/-ye ezafe; do not pronounce it as a separate stressed word', priority: 8 },
    { pattern: /[قغ]/u, label: 'qaf and ghayn', instruction: 'Use the Persian uvular/velar voiced quality of ق and غ and keep them distinct from ک and خ', priority: 9 },
    { pattern: /[خحع]/u, label: 'Persian throat consonants', instruction: 'Keep the fricative or pharyngeal constriction audible but relaxed; avoid replacing it with an English h', priority: 9 },
    { pattern: /[چژش]/u, label: 'Persian postalveolar sounds', instruction: 'Keep چ as /tʃ/, ژ as /ʒ/ and ش as /ʃ/ distinct and crisp', priority: 8 },
    { pattern: /[آ]/u, label: 'long ā', instruction: 'Hold the open ā vowel steadily and avoid shortening it in an unstressed position', priority: 7 },
    { pattern: /[پتک]/u, label: 'Persian stop consonants', instruction: 'Make the stop closure clear and release directly into the next sound without adding a vowel', priority: 4 },
    { pattern: /را\b/u, label: 'object marker rā', instruction: 'Keep rā light and connected to the phrase; it should not receive the sentence’s main stress', priority: 8 },
    { pattern: /[ی]$/u, label: 'Persian final yā', instruction: 'Finish with a clear front vowel or glide as required by the word, without adding an extra syllable', priority: 5 }
  ],
  zh: [
    { pattern: /儿/u, label: 'erhua ending', instruction: 'Colour the preceding syllable with the r-coloured ending; do not add a separate “er” syllable', priority: 10 },
    { pattern: /一(?=[个|本|次|天|点|起|样|定])/u, label: '一 tone change', instruction: 'Apply the context-dependent tone change of 一 before the following syllable instead of reading its citation tone mechanically', priority: 10 },
    { pattern: /不(?=[是|要|会|能|用|对])/u, label: '不 tone change', instruction: 'Raise 不 to its changed tone before a fourth-tone syllable; keep the transition smooth', priority: 10 },
    { pattern: /[吗呢吧啊呀]/u, label: 'sentence-final particle', instruction: 'Keep the particle light and unstressed; let it shape the sentence mood without becoming a full extra beat', priority: 8 },
    { pattern: /[是这吃知中书人日]/u, label: 'retroflex initials', instruction: 'Use the Mandarin retroflex tongue shape for zh/ch/sh/r; keep it distinct from z/c/s', priority: 8 },
    { pattern: /[在再做字早]/u, label: 'alveolar z/c/s contrast', instruction: 'Keep the tongue blade near the upper teeth for the alveolar sibilant; do not curl it back like zh/ch/sh', priority: 7 },
    { pattern: /[ü女去学月]/u, label: 'ü and rounded front vowel', instruction: 'Keep the tongue forward while rounding the lips; do not replace ü with u', priority: 8 },
    { pattern: /[了着过]/u, label: 'unstressed grammatical particle', instruction: 'Pronounce the grammatical particle lightly and attach it to the preceding phrase rather than stressing it as a content word', priority: 6 }
  ],
  ja: [
    { pattern: /っ[か-こさ-そた-とぱ-ぽ]/u, label: 'sokuon and geminate consonant', instruction: 'Hold one mora of silence before the following consonant, then release it sharply', priority: 10 },
    { pattern: /[きしちにひみり]ゃ|[きしちにひみり]ゅ|[きしちにひみり]ょ/u, label: 'contracted yōon mora', instruction: 'Combine the small ゃ/ゅ/ょ with the preceding kana as one mora, not two full syllables', priority: 9 },
    { pattern: /[あいうえお]ー|[あいうえお]{2}|[アカサタナハマヤラワ]ー/u, label: 'long vowel', instruction: 'Maintain the extra mora of vowel length; do not shorten it or add a new stress peak', priority: 7 },
    { pattern: /ん[まみむめもばびぶべぼぱぴぷぺぽ]/u, label: 'moraic n before a bilabial', instruction: 'Let ん assimilate toward an m-like closure before the bilabial consonant while keeping its own mora', priority: 10 },
    { pattern: /ん[あいうえおやゆよ]/u, label: 'moraic n before a vowel', instruction: 'Keep ん as its own nasal mora and avoid merging it into the following vowel', priority: 9 },
    { pattern: /です|ます/u, label: 'polite sentence ending', instruction: 'Keep the final vowel devoiced or very light where natural, without adding English-style stress to the ending', priority: 8 },
    { pattern: /[がぎぐげござじずぜぞだぢづでどばびぶべぼ]/u, label: 'voiced consonants', instruction: 'Start the consonant with steady voicing and keep it distinct from its unvoiced partner', priority: 5 },
    { pattern: /[はへを]/u, label: 'particle pronunciation', instruction: 'Pronounce は as wa, へ as e and を as o when they function as particles; keep them light', priority: 8 },
    { pattern: /[っんー]/u, label: 'mora timing', instruction: 'Give each special mora its full timing value; do not compress the rhythm into English-style stress', priority: 3 }
  ],
  ko: [
    { pattern: /[ㄲㄸㅃㅆㅉ]/u, label: 'tense consonants', instruction: 'Make the consonant tense and compact, with no strong burst of aspiration', priority: 10 },
    { pattern: /[ㅋㅌㅍㅊ]/u, label: 'aspirated consonants', instruction: 'Release the consonant with a clear puff of air and keep it distinct from the plain and tense series', priority: 10 },
    { pattern: /[ㄱㄷㅂㅈ]/u, label: 'plain consonants', instruction: 'Use the Korean lenis consonant quality; avoid turning it into either a strongly aspirated or tense sound', priority: 7 },
    { pattern: /[각갂갃간갇갈감갑값]/u, label: 'batchim final consonant', instruction: 'Keep the final consonant unreleased where Korean syllable-final rules require it', priority: 9 },
    { pattern: /[ㄴㅁㅇ][ㄹ]/u, label: 'nasal and liquid assimilation', instruction: 'Let the adjacent nasal/liquid sounds assimilate according to Korean sound rules rather than pronouncing each spelling separately', priority: 8 },
    { pattern: /[ㄱㄷㅂ][ㄴㅁ]/u, label: 'batchim nasalisation', instruction: 'Change the final stop to the corresponding nasal before ㄴ or ㅁ; make the transition continuous', priority: 9 },
    { pattern: /[ㄹ][ㄴ]/u, label: 'ㄹ/ㄴ assimilation', instruction: 'Apply the natural liquid assimilation across the syllable boundary instead of separating the two consonants', priority: 8 },
    { pattern: /[ㅢ]/u, label: 'Korean ui vowel', instruction: 'Use the appropriate pronunciation of 의 for its grammatical position; do not pronounce it as an English “wee”', priority: 7 },
    { pattern: /[ㅐㅔ]/u, label: 'ae/e vowel distinction', instruction: 'Keep the vowel front and relaxed; maintain the contrast where it is present in the learner’s target variety', priority: 5 },
    { pattern: /[가-힣]/u, label: 'Korean syllable linking', instruction: 'Join each syllable smoothly and apply liaison when a final consonant is followed by a vowel-initial syllable', priority: 1 }
  ]
};

function tokensOf(text: string): string[] {
  return text.match(/[\p{L}\p{N}]+/gu) ?? [];
}

function pickTarget(text: string, match: string, languageCode: ShadowingLanguageCode, matchIndex: number): string {
  const cleanMatch = match.replace(/^[\p{P}\p{S}]+|[\p{P}\p{S}]+$/gu, '');
  if (!cleanMatch) return tokensOf(text)[0] ?? text.trim();
  if (languageCode === 'zh' || languageCode === 'ja' || languageCode === 'ko') return cleanMatch;
  const tokenMatches = Array.from(text.matchAll(/[\\p{L}\\p{N}]+/gu));
  const containing = tokenMatches.find(token => {
    const start = token.index ?? 0;
    return start <= matchIndex && matchIndex < start + token[0].length;
  });
  if (containing) return containing[0];
  const tokens = tokensOf(text);
  return tokens.find(token => token.toLocaleLowerCase(languageCode).includes(cleanMatch.toLocaleLowerCase(languageCode)))
    ?? tokens.find(token => token.includes(cleanMatch))
    ?? cleanMatch;
}

function sentenceContext(text: string, target: string, matchIndex?: number): string {
  const index = matchIndex ?? text.toLocaleLowerCase().indexOf(target.toLocaleLowerCase());
  if (index < 0) return target;
  const start = Math.max(0, text.lastIndexOf(' ', index - 1) < 0 ? 0 : text.lastIndexOf(' ', index - 1));
  const endIndex = index + target.length;
  const nextSpace = text.indexOf(' ', endIndex);
  const end = nextSpace < 0 ? text.length : Math.min(text.length, text.indexOf(' ', nextSpace + 1) < 0 ? text.length : text.indexOf(' ', nextSpace + 1));
  return text.slice(start, end).trim().replace(/^[,;:]+|[,;:]+$/gu, '');
}

export function buildMultilingualPhoneticFocus(text: string, languageCode: Exclude<ShadowingLanguageCode, 'en'>): string {
  const rules = RULES[languageCode] ?? [];
  const candidates = rules
    .map(rule => {
      const match = rule.pattern.exec(text);
      return { rule, match: match?.[0], index: match?.index ?? -1 };
    })
    .filter((candidate): candidate is { rule: FocusRule; match: string; index: number } => Boolean(candidate.match))
    .sort((a, b) => b.rule.priority - a.rule.priority || b.match.length - a.match.length);

  if (languageCode === 'ko') {
    const syllables = Array.from(text).filter(char => {
      const code = char.codePointAt(0) ?? 0;
      return code >= 0xac00 && code <= 0xd7a3;
    });
    const tense = syllables.find(char => {
      const onset = Math.floor(((char.codePointAt(0) ?? 0) - 0xac00) / 588);
      return [1, 4, 8, 10, 13].includes(onset);
    });
    const aspirated = syllables.find(char => {
      const onset = Math.floor(((char.codePointAt(0) ?? 0) - 0xac00) / 588);
      return [14, 15, 16, 17].includes(onset);
    });
    const batchim = syllables.find(char => ((char.codePointAt(0) ?? 0) - 0xac00) % 28 !== 0);
    const special = tense
      ? { match: tense, rule: { label: 'tense Korean consonant', instruction: 'Keep the onset tight and tense with little aspiration; distinguish ㄲ, ㄸ, ㅃ, ㅆ or ㅉ from both plain and aspirated consonants', priority: 11 } }
      : aspirated
        ? { match: aspirated, rule: { label: 'aspirated Korean consonant', instruction: 'Release the onset with a clear burst of air and distinguish ㅋ, ㅌ, ㅍ or ㅊ from the plain and tense series', priority: 10 } }
        : batchim
          ? { match: batchim, rule: { label: 'Korean batchim', instruction: 'Close the syllable with its correct final consonant; many batchim sounds are unreleased or neutralised rather than pronounced like their initial form', priority: 9 } }
          : undefined;
    if (special) candidates.push({ ...special, index: text.indexOf(special.match), rule: { pattern: /./u, ...special.rule } });
  }

  candidates.sort((a, b) => b.rule.priority - a.rule.priority || b.match.length - a.match.length);
  const selected = candidates[0];
  const words = tokensOf(text);
  const fallbackTarget = words.reduce((longest, word) => word.length > longest.length ? word : longest, words[0] ?? text.trim());
  const target = selected ? pickTarget(text, selected.match, languageCode, selected.index) : fallbackTarget;
  const context = sentenceContext(text, target, selected?.index);
  const lead = context && context !== target ? `In the phrase “${context}”,` : `In “${target}”,`;

  if (selected) {
    return `${lead} focus on ${selected.rule.label}: ${selected.rule.instruction}.`;
  }

  const fallback: Partial<Record<Exclude<ShadowingLanguageCode, 'en'>, string>> = {
    ar: 'Keep the short vowels light, give long vowels their full duration, and connect words without losing the clear consonant boundaries.',
    de: 'Place the main lexical stress clearly, keep unstressed syllables lighter, and preserve the German vowel quality rather than using English reductions.',
    es: 'Keep the five Spanish vowels pure and stable, give the stressed syllable its proper beat, and connect adjacent vowels smoothly across word boundaries.',
    fr: 'Group the words into natural French rhythm units, keep final consonants silent unless liaison applies, and avoid stressing every syllable equally.',
    it: 'Keep the five vowel qualities clear, sustain written double consonants, and let the phrase flow with stress on the correct lexical syllables.',
    nl: 'Keep Dutch vowel contrasts distinct, reduce unstressed syllables naturally, and maintain continuous airflow through the consonant sequence.',
    pt: 'Preserve the distinction between oral and nasal vowels, reduce unstressed vowels naturally in pt-PT, and keep the phrase connected.',
    ru: 'Give the stressed syllable a clear peak, reduce unstressed vowels, and preserve the soft-versus-hard consonant contrast.',
    sv: 'Keep the stressed syllable prominent, maintain Swedish vowel length, and let the word melody flow naturally through the phrase.',
    tr: 'Keep each vowel clear, maintain front/back harmony across suffixes, and place the main stress naturally without flattening the syllables.',
    fa: 'Keep the ezafe and verb prefixes connected, distinguish the Persian consonants carefully, and let unstressed syllables remain light.',
    zh: 'Give each character its correct lexical tone in context, keep tone changes smooth across word boundaries, and avoid imposing English stress timing.',
    ja: 'Give each mora its proper timing, keep pitch movement natural rather than stress-heavy, and avoid compressing long vowels or nasal morae.',
    ko: 'Apply Korean syllable linking and final-consonant sound rules, keep the three consonant series distinct, and maintain an even syllable rhythm.'
  };

  return `${lead} ${fallback[languageCode] ?? 'Keep the language-specific sound contrasts clear and preserve the natural rhythm of this sentence.'}`;
}
