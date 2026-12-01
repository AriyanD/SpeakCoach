import type { ShadowingDifficulty } from '../data/shadowingBank';
import { getShadowingLanguage, type ShadowingLanguageCode } from '../data/shadowingLanguages';
import { SHADOWING_LANGUAGE_PROFILES } from '../data/shadowingLanguageProfiles';
import { getPromptVariantLine, SHADOWING_LENGTH_BANDS, type VarietySlot } from './generationVariety';

type OpeningStarterSets = Record<ShadowingLanguageCode, [string[], string[]]>;
const LIGHTWEIGHT_OPENING_STARTERS: Partial<OpeningStarterSets> = {
  en: [['When','After','Before','While','Although','Since','Whenever','During','Once','As','Until'], ['People','Local','Several','Some','Many','Each','Most','Every','Different','Community','Families']],
  sv: [['När','Efter','Innan','Medan','Även','Eftersom','Så','Under','Om','Sedan','Då'], ['Många','Vissa','Den','Det','En','Ett','Flera','Lokala','Varje','Familjer','Människor']],
  de: [['Wenn','Nachdem','Bevor','Während','Obwohl','Seit','Sobald','Als','Weil','Da','Falls'], ['Viele','Manche','Die','Der','Das','Ein','Eine','Menschen','Lokale','Jede','Familien']],
  fr: [['Quand','Après','Avant','Pendant','Même','Puisque','Dès','Lorsque','Comme','Si','Depuis'], ['Les','Des','Un','Une','La','Le','Beaucoup','Certaines','Chaque','Plusieurs','Familles']],
  es: [['Cuando','Después','Antes','Mientras','Aunque','Desde','Siempre','Durante','Como','Si','Cada'], ['La','El','Los','Las','Un','Una','Muchas','Algunas','Varias','Personas','Familias']],
  it: [['Quando','Dopo','Prima','Mentre','Sebbene','Da','Ogni','Durante','Poiché','Se','Dopo'], ['La','Il','Le','I','Un','Una','Molti','Alcuni','Persone','Famiglie','Diverse']],
  nl: [['Wanneer','Nadat','Voordat','Terwijl','Hoewel','Sinds','Zodra','Tijdens','Omdat','Als','Wanneer'], ['De','Het','Een','Veel','Sommige','Mensen','Lokale','Iedere','Familie','Verschillende','Veel']],
  pt: [['Quando','Depois','Antes','Enquanto','Embora','Desde','Sempre','Durante','Como','Se','Após'], ['A','O','As','Os','Um','Uma','Muitas','Algumas','Várias','Pessoas','Famílias']],
  ru: [['Когда','После','Перед','Пока','Хотя','С','Всякий','Во','Поскольку','Если','Прежде'], ['Многие','Некоторые','Люди','Каждый','Этот','Эта','Это','Один','Одна','Большинство','Семьи']],
  tr: [['Eğer','Sonra','Önce','Rağmen','Sırasında','Çünkü','Her','Bir','Bu','Ne','Daha'], ['Birçok','Bazı','İnsanlar','Çoğu','Şu','Aileler','Yerel','Farklı','Topluluklar','Çalışanlar','Öğrenciler']],
  fa: [['وقتی','پس','قبل','بعد','درحالی','اگر','باوجود','ازآنجا','هرزمان','چون','پس‌از'], ['بسیاری','برخی','مردم','هر','این','آن','یک','خانواده','دانشجویان','کارگران','گروه']],
  ar: [['عندما','بعد','قبل','بينما','رغم','منذ','كلما','أثناء','لأن','إذا','حين'], ['كثير','بعض','الناس','كل','هذا','هذه','أحد','العديد','المجتمع','الأسر','مختلف']],
  ko: [['언제','후에','전에','동안','비록','이후','만약','때','최근','매번','먼저'], ['많은','일부','사람들','각','이','그','한','지역','가족','여러','대부분']],
  zh: [['当','在','如','虽','因','每','随','经','自','为','随'], ['很','一','许','当','地','这','那','社','家','学','人']],
  ja: [['もし','前','後','間','たとえ','以来','毎','一度','その後','以前','まず'], ['多く','一部','人々','各','この','その','地域','家族','学生','住民','企業']]
};

export function getLightweightOpeningConstraint(
  languageCode: ShadowingLanguageCode, chunkIndex: number
): { allowedFirstWords: string[]; label: string } | undefined {
  const sets = LIGHTWEIGHT_OPENING_STARTERS[languageCode];
  if (!sets) return undefined;
  const index = chunkIndex === 0 ? 0 : 1;
  return {
    allowedFirstWords: sets[index],
    label: index === 0 ? 'time/condition-led opening' : 'subject-led opening'
  };
}

export function isLightweightOpeningAllowed(
  text: string, languageCode: ShadowingLanguageCode,
  constraint?: { allowedFirstWords: string[]; label: string }
): boolean {
  if (!constraint) return true;
  const cleaned = text.normalize('NFKC').trim().replace(/^[\p{P}\p{S}]+/u, '');
  if (languageCode === 'zh' || languageCode === 'ja') {
    return constraint.allowedFirstWords.some(word => cleaned.startsWith(word));
  }
  const first = cleaned.split(/\s+/u)[0]?.toLocaleLowerCase(languageCode);
  return !!first && constraint.allowedFirstWords.some(word => word.toLocaleLowerCase(languageCode) === first);
}

function levelRubric(level: ShadowingDifficulty): string {
  switch (level) {
    case 'easy': return 'Easy: familiar daily situations, common words, direct patterns; natural, never childish.';
    case 'medium': return 'Medium: varied everyday contexts, vocabulary, natural clauses and connectors.';
    case 'hard': return 'Hard: nuanced situations, precise vocabulary, complex but idiomatic speech.';
    case 'ielts': return 'IELTS: spoken answers for Parts 1–3; natural reasons, examples, hedging and Band 7+ range.';
  }
}
export function buildShadowingPrompt(params: {
  languageCode: ShadowingLanguageCode; difficulty: ShadowingDifficulty; slots: VarietySlot[];
  avoidOpenings: string[]; avoidWords: string[]; requestedTopic?: string; promptVariantId: string;
  rowNumbers?: number[];
  lightweight?: boolean;
  openingConstraint?: { allowedFirstWords: string[]; label: string };
}): string {
  const language = getShadowingLanguage(params.languageCode);
  const profile = SHADOWING_LANGUAGE_PROFILES[params.languageCode];
  const rows = params.slots.map((slot, index) =>
    `${params.rowNumbers?.[index] ?? index + 1}|${slot.situation}|${slot.speechAct}|${slot.grammar}|${slot.length}|${slot.focus}`
  ).join('\n');
  const { min: minWords, max: maxWords } = SHADOWING_LENGTH_BANDS[params.difficulty];
  const topicValue = params.requestedTopic?.trim().slice(0, 48);
  const topic = topicValue ? `Topic: ${topicValue}.` : '';
  const avoid = `AVOID openings: ${params.avoidOpenings.slice(-8).join(', ') || 'none'}; recent key words: ${params.avoidWords.slice(-8).join(', ') || 'none'}.`;
  if (params.lightweight) {
    const opening = params.openingConstraint
      ? `Openings: ${params.openingConstraint.label}; first word must be one of [${params.openingConstraint.allowedFirstWords.join(', ')}].`
      : 'Use varied, distinct first-two-word openings.';
    return [
      `Generate ${params.slots.length} natural spoken ${language.promptName} sentences. Language only: ${language.promptName}. ${profile.register}; ${levelRubric(params.difficulty)}`,
      `Spelling: ${profile.orthography}. Each sentence must follow its numbered row exactly.`,
      topic,
      `Rows: situation, speech act, grammar, length and pronunciation focus:`,
      rows,
      opening,
      'Batch: distinct first two words; at most 3 first-person subjects. Focus must quote a word/sound present in its sentence.',
      avoid,
      `Use one clear idea per sentence. Return JSON only: {"sentences":[{"n":1,"topic":"...","text":"...","phoneticFocus":"..."}]}. Length: ${minWords}–${maxWords} words/units.`
    ].filter(Boolean).join('\n');
  }
  return [
    `Write ${params.slots.length} ${language.promptName} sentences. Register: ${profile.register} Language only: ${language.promptName}. Spelling: ${profile.orthography}`,
    levelRubric(params.difficulty),
    topic,
    getPromptVariantLine(params.promptVariantId),
    'Row: n|situation|speech act|grammar|words|pronunciation focus.',
    'Hard slots: sentence i follows its numbered row.',
    rows,
    'Batch: distinct first two words; ≤3 first-person subjects; spoken, one idea.',
    avoid,
    'Focus cites an in-sentence word/sound.',
    `JSON only: {"sentences":[{"n":1,"topic":"...","text":"...","phoneticFocus":"..."}]}; length ${minWords}–${maxWords}w.`
  ].filter(Boolean).join('\n');
}
export function estimatePromptTokens(prompt: string): number { return Math.ceil(prompt.length / 4); }
