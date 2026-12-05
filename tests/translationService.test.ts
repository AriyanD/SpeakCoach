import { describe, expect, it } from 'vitest';
import { parseGrammarExplanation, stripGrammarMarkdown } from '../src/ui/shadowing/grammarFormatting';
import {
  buildGrammarFollowUpPrompt,
  buildShadowingTranslationPrompt,
  extractShadowingTranslationText
} from '../src/services/translationService';

describe('Shadowing translation helpers', () => {
  it('builds a language-specific prompt for both sentences and single words', () => {
    expect(buildShadowingTranslationPrompt('good morning', 'Persian')).toContain('Translate the following text into Persian.');
    expect(buildShadowingTranslationPrompt('resilient', 'Swedish')).toContain('resilient');
    expect(() => buildShadowingTranslationPrompt('   ', 'Persian')).toThrow('Enter a word or sentence');
  });

  it('extracts Gemini and OpenAI-compatible plain-text responses', () => {
    expect(extractShadowingTranslationText({ candidates: [{ content: { parts: [{ text: 'سلام' }] } }] }, 'gemini')).toBe('سلام');
    expect(extractShadowingTranslationText({ choices: [{ message: { content: 'Bonjour' } }] }, 'openai')).toBe('Bonjour');
    expect(extractShadowingTranslationText({ choices: [{ message: { content: [{ text: 'Guten' }, { text: 'Tag' }] } }] }, 'openai')).toBe('Guten\nTag');
  });

  it('builds grammar explanations in the explicitly selected language', () => {
    expect(buildShadowingTranslationPrompt('I have been working here.', 'Persian', 'grammar')).toContain('entirely in Persian');
    expect(buildShadowingTranslationPrompt('I have been working here.', 'English', 'grammar')).toContain('entirely in English');
  });

  it('requests fixed plain-text grammar sections instead of Markdown headings', () => {
    const prompt = buildShadowingTranslationPrompt('I have been working here.', 'Persian', 'grammar');
    expect(prompt).toContain('[[MEANING]]');
    expect(prompt).toContain('[[STRUCTURE]]');
    expect(prompt).toContain('[[TENSE]]');
    expect(prompt).toContain('[[PATTERNS]]');
    expect(prompt).toContain('[[EXAMPLES]]');
    expect(prompt).toContain('Do not use Markdown');
  });

  it('parses fixed grammar markers into localized static headings', () => {
    const parsed = parseGrammarExplanation('[[MEANING]]\nمعنی جمله\n[[STRUCTURE]]\nفاعل و فعل', 'fa');
    expect(parsed.map(section => section.title)).toEqual(['معنی در این جمله', 'ساختار جمله', 'زمان و شکل فعل', 'نکته‌های مهم گرامری', 'مثال‌ها']);
    expect(parsed.map(section => section.content)).toEqual(['معنی جمله', 'فاعل و فعل', '', '', '']);
  });

  it('removes legacy Markdown markers when a provider ignores the plain-text format', () => {
    const parsed = parseGrammarExplanation('## ساختار جمله\n**فاعل** و *فعل*', 'fa');
    expect(parsed[0]?.content).toBe('ساختار جمله\nفاعل و فعل');
    expect(stripGrammarMarkdown('### Heading\n- **Important**')).toBe('Heading\nImportant');
  });

  it('builds a JSON-only prompt for sentence translation batches', () => {
    expect(buildShadowingTranslationPrompt('[\\"hello\\"]', 'Persian', 'batch')).toContain('valid JSON array of strings');
  });

  it('keeps only the latest six turns in a grammar follow-up prompt and includes sentence context', () => {
    const history = Array.from({ length: 8 }, (_, index) => ({ role: index % 2 ? 'assistant' as const : 'user' as const, content: `turn-${index}` }));
    const prompt = JSON.parse(buildGrammarFollowUpPrompt({ sentence: 'I have been working here.', practiceLanguage: 'English', explanationLanguage: 'Persian', explanation: 'Present perfect continuous.', history, question: 'Why this tense?' }));
    expect(prompt.recentConversation).toHaveLength(6);
    expect(prompt.recentConversation[0].content).toBe('turn-2');
    expect(prompt.sentence).toContain('working here');
    expect(prompt.question).toBe('Why this tense?');
    const oversized = buildGrammarFollowUpPrompt({ sentence: 's'.repeat(1000), practiceLanguage: 'English', explanationLanguage: 'Persian', explanation: 'e'.repeat(4000), history: Array.from({ length: 6 }, (_, index) => ({ role: index % 2 ? 'assistant' as const : 'user' as const, content: 't'.repeat(1200) })), question: 'q'.repeat(500) });
    expect(oversized.length).toBeLessThan(4000);
  });

  it('rejects text beyond the safe request size', () => {
    expect(() => buildShadowingTranslationPrompt('x'.repeat(4001), 'Persian')).toThrow('4,000 characters');
  });
});
