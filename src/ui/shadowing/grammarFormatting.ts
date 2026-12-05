export type GrammarSectionId = 'meaning' | 'structure' | 'tense' | 'patterns' | 'examples';

export interface GrammarExplanationSection {
  id: GrammarSectionId | 'explanation';
  title: string;
  content: string;
}

const SECTION_MARKERS: GrammarSectionId[] = ['meaning', 'structure', 'tense', 'patterns', 'examples'];

const SECTION_TITLES: Record<string, Record<GrammarSectionId | 'explanation', string>> = {
  en: { meaning: 'Meaning in context', structure: 'Sentence structure', tense: 'Tense and verb forms', patterns: 'Key grammar patterns', examples: 'Examples', explanation: 'Explanation' },
  fa: { meaning: 'معنی در این جمله', structure: 'ساختار جمله', tense: 'زمان و شکل فعل', patterns: 'نکته‌های مهم گرامری', examples: 'مثال‌ها', explanation: 'توضیح گرامر' },
  ar: { meaning: 'المعنى في السياق', structure: 'تركيب الجملة', tense: 'الزمن وصيغ الأفعال', patterns: 'القواعد المهمة', examples: 'أمثلة', explanation: 'الشرح' },
  de: { meaning: 'Bedeutung im Kontext', structure: 'Satzstruktur', tense: 'Zeitform und Verbformen', patterns: 'Wichtige Grammatikmuster', examples: 'Beispiele', explanation: 'Erklärung' },
  es: { meaning: 'Significado en contexto', structure: 'Estructura de la oración', tense: 'Tiempo y formas verbales', patterns: 'Patrones gramaticales clave', examples: 'Ejemplos', explanation: 'Explicación' },
  fr: { meaning: 'Sens dans le contexte', structure: 'Structure de la phrase', tense: 'Temps et formes verbales', patterns: 'Points de grammaire clés', examples: 'Exemples', explanation: 'Explication' },
  it: { meaning: 'Significato nel contesto', structure: 'Struttura della frase', tense: 'Tempi e forme verbali', patterns: 'Strutture grammaticali chiave', examples: 'Esempi', explanation: 'Spiegazione' },
  nl: { meaning: 'Betekenis in context', structure: 'Zinsstructuur', tense: 'Tijd en werkwoordsvormen', patterns: 'Belangrijke grammaticapatronen', examples: 'Voorbeelden', explanation: 'Uitleg' },
  pt: { meaning: 'Significado no contexto', structure: 'Estrutura da frase', tense: 'Tempo e formas verbais', patterns: 'Padrões gramaticais principais', examples: 'Exemplos', explanation: 'Explicação' },
  ru: { meaning: 'Значение в контексте', structure: 'Структура предложения', tense: 'Время и формы глагола', patterns: 'Важные грамматические модели', examples: 'Примеры', explanation: 'Пояснение' },
  sv: { meaning: 'Betydelse i sammanhanget', structure: 'Meningsbyggnad', tense: 'Tempus och verbformer', patterns: 'Viktiga grammatiska mönster', examples: 'Exempel', explanation: 'Förklaring' },
  tr: { meaning: 'Bağlamdaki anlam', structure: 'Cümle yapısı', tense: 'Zaman ve fiil biçimleri', patterns: 'Temel dil bilgisi kalıpları', examples: 'Örnekler', explanation: 'Açıklama' },
  zh: { meaning: '语境中的含义', structure: '句子结构', tense: '时态和动词形式', patterns: '重要语法结构', examples: '例句', explanation: '语法说明' },
  ja: { meaning: '文脈での意味', structure: '文の構造', tense: '時制と動詞の形', patterns: '重要な文法パターン', examples: '例文', explanation: '文法の説明' },
  ko: { meaning: '문맥 속 의미', structure: '문장 구조', tense: '시제와 동사 형태', patterns: '핵심 문법 패턴', examples: '예문', explanation: '문법 설명' }
};

function cleanMarkdownDecorators(value: string): string {
  return value
    .replace(/^\s{0,3}#{1,6}\s*/gmu, '')
    .replace(/\*\*(.*?)\*\*/gu, '$1')
    .replace(/__(.*?)__/gu, '$1')
    .replace(/(?<!\*)\*(?!\*)(.*?)\*(?!\*)/gu, '$1')
    .replace(/(?<!_)_(?!_)(.*?)_(?!_)/gu, '$1')
    .replace(/^\s*[-*+]\s+/gmu, '')
    .replace(/^\s*>\s?/gmu, '')
    .trim();
}

export function stripGrammarMarkdown(value: string): string {
  return cleanMarkdownDecorators(value);
}

export function parseGrammarExplanation(value: string, languageCode: string): GrammarExplanationSection[] {
  const text = value.replace(/\r\n?/gu, '\n').trim();
  const labels = SECTION_TITLES[languageCode] ?? SECTION_TITLES.en!;
  const markerPattern = /^\s*\[\[(MEANING|STRUCTURE|TENSE|PATTERNS|EXAMPLES)\]\]\s*$/gimu;
  const markers = Array.from(text.matchAll(markerPattern));
  if (markers.length === 0) {
    const cleaned = cleanMarkdownDecorators(text);
    return cleaned ? [{ id: 'explanation', title: labels.explanation, content: cleaned }] : [];
  }

  const contentBySection = new Map<GrammarSectionId, string>();
  for (let index = 0; index < markers.length; index++) {
    const marker = markers[index]!;
    const id = marker[1]!.toLowerCase() as GrammarSectionId;
    const start = (marker.index ?? 0) + marker[0].length;
    const end = markers[index + 1]?.index ?? text.length;
    contentBySection.set(id, cleanMarkdownDecorators(text.slice(start, end)));
  }
  return SECTION_MARKERS.map(id => ({ id, title: labels[id], content: contentBySection.get(id) ?? '' }));
}
