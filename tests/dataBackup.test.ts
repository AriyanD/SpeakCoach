import { beforeEach, describe, expect, it } from 'vitest';
import { createBackup, normalizeBackupPayload, parseBackupJsonText, readBackupFile, restoreBackup } from '../src/services/dataBackup';
import { createDefaultAllSlotsConfig } from '../src/config/providers';
import { loadAllSlotsConfig, saveAllSlotsConfig } from '../src/storage/localStore';
import { loadAppSettings, saveAppSettings } from '../src/storage/appSettings';
import { loadApiKey, saveApiKey } from '../src/storage/keyStore';
import { getRecentLlmQuestions, getLlmSeenTopics, markLlmQuestionsSeen, markLlmTopicsSeen, getRecentLlmTitles, markLlmTitlesSeen, getRecentLlmPart1Topics, markLlmPart1TopicsSeen } from '../src/services/ieltsQuestionTracker';
import { activateShadowingAudioSet, persistActiveShadowingAudio, readActiveShadowingAudio, resetShadowingAudioStoreForTests } from '../src/services/shadowingAudioStore';
import { getVarietyMemory, seedVarietyMemory } from '../src/services/generationVariety';
import { takePersistedIeltsDeck } from '../src/services/ieltsGenerationQuality';
import { appendShadowingSet } from '../src/services/shadowingSetHistory';
import { loadShadowingLanguageHistories, saveShadowingLanguageHistories, saveSelectedShadowingLanguage } from '../src/services/shadowingLanguageHistory';

beforeEach(() => {
  localStorage.clear();
});

describe('backup file compatibility', () => {
  it('reads JSON with a UTF-8 BOM and surrounding whitespace', () => {
    expect(parseBackupJsonText('\uFEFF  {"app":"SpeakCoach","type":"test-data","version":1}  ')).toEqual({
      app: 'SpeakCoach', type: 'test-data', version: 1
    });
  });

  it('reads a selected JSON File using the available browser file API', async () => {
    const backup = { app: 'SpeakCoach', type: 'test-data', version: 1, seenQuestions: {} };
    const file = new File([JSON.stringify(backup)], 'speakcoach-backup.json', { type: 'application/json' });
    await expect(readBackupFile(file)).resolves.toEqual(backup);
  });

  it('identifies the selected file when the browser reads it as empty', async () => {
    const file = new File([''], 'empty-backup.json', { type: 'application/json' });
    await expect(readBackupFile(file)).rejects.toThrow(/empty-backup\.json.*0 bytes.*cloud storage/i);
  });

  it('accepts a JSON string containing serialized backup JSON', () => {
    const inner = JSON.stringify({ app: 'SpeakCoach', type: 'test-data', version: 1, seenQuestions: {} });
    expect(parseBackupJsonText(JSON.stringify(inner))).toEqual(JSON.parse(inner));
  });

  it('accepts legacy unversioned SpeakCoach test-data backups', () => {
    expect(normalizeBackupPayload({ ielts: { history: [] }, seenQuestions: {} }, 'test-data')).toMatchObject({
      app: 'SpeakCoach', type: 'test-data', version: 2
    });
  });

  it('rejects backups carrying an unrelated former app label', () => {
    expect(() => normalizeBackupPayload({
      app: 'FormerApp',
      type: 'ai-settings',
      version: 1,
      configs: {}
    }, 'ai-settings')).toThrow(/different app/i);
  });

  it('does not mistake an AI-settings backup for a test-data backup', () => {
    expect(() => normalizeBackupPayload({
      app: 'SpeakCoach', type: 'ai-settings', version: 1, configs: {}
    }, 'test-data')).toThrow(/not a SpeakCoach test data backup/i);
  });

  it('rejects a backup from a newer app version with an actionable message', () => {
    expect(() => normalizeBackupPayload({
      app: 'SpeakCoach', type: 'test-data', version: 3
    }, 'test-data')).toThrow(/newer SpeakCoach version/i);
  });

  it('round-trips all AI provider settings through persistent storage', async () => {
    const source = createDefaultAllSlotsConfig();
    source.voice_tts = {
      ...source.voice_tts,
      providerId: 'openai_tts',
      baseUrl: 'https://backup.example.test/v1',
      modelOrVoice: 'tts-1:nova',
      speechRate: 0.9,
      secondary: {
        providerId: 'azure_tts',
        baseUrl: 'https://eastus.tts.speech.microsoft.com',
        modelOrVoice: 'en-US-JennyNeural',
        authStyle: 'bearer',
        verified: false
      }
    };
    source.llm_generator = {
      ...source.llm_generator,
      providerId: 'gemini_gen',
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
      modelOrVoice: 'gemini-backup-model',
      authStyle: 'query_param'
    };
    await saveAllSlotsConfig(source);
    await saveAppSettings({ allowBuiltinFallback: false, theme: 'dark', autoPlayNextShadowing: true, autoTranslateSentenceSets: true, autoDownloadShadowingAudio: true, explainGrammarInTranslationLanguage: true, ttsPriority: 'offline-only', offlineTtsModel: 'pocket', offlineTtsLanguage: 'en-US', offlineTtsVoice: 'cosette', shadowingDifficulty: 'ielts', translationTargetLanguage: 'sv' });
    await saveApiKey('voice_tts', 'openai_tts', 'voice-secret-key');
    await saveApiKey('voice_tts', 'azure_tts', 'voice-secondary-secret', 'secondary');
    await saveApiKey('llm_generator', 'gemini_gen', 'generator-secret-key');

    const backup = await createBackup('ai-settings');
    (backup.appSettings as Record<string, unknown>).showQuestionText = true; // legacy field from older exports
    expect(backup.apiKeys).toMatchObject({
      voice_tts: { primary: 'voice-secret-key', secondary: 'voice-secondary-secret' },
      llm_generator: { primary: 'generator-secret-key' }
    });

    const changed = createDefaultAllSlotsConfig();
    changed.voice_tts = {
      ...changed.voice_tts,
      providerId: 'azure_tts',
      baseUrl: 'https://changed.example.test',
      modelOrVoice: 'en-US-JennyNeural'
    };
    await saveAllSlotsConfig(changed);
    await saveAppSettings({ allowBuiltinFallback: true });
    await saveApiKey('voice_tts', 'azure_tts', 'changed-key');
    await saveApiKey('llm_generator', 'gemini_gen', 'changed-generator-key');

    await restoreBackup('ai-settings', backup);

    const restored = await loadAllSlotsConfig();
    expect(restored.voice_tts).toMatchObject({
      providerId: 'openai_tts',
      baseUrl: 'https://backup.example.test/v1',
      modelOrVoice: 'tts-1:nova',
      speechRate: 0.9
    });
    expect(restored.llm_generator).toMatchObject({
      providerId: 'gemini_gen',
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
      modelOrVoice: 'gemini-backup-model',
      authStyle: 'query_param'
    });
    await expect(loadAppSettings()).resolves.toMatchObject({ allowBuiltinFallback: false, theme: 'dark', autoPlayNextShadowing: true, autoTranslateSentenceSets: true, autoDownloadShadowingAudio: true, explainGrammarInTranslationLanguage: true, ttsPriority: 'offline-only', offlineTtsModel: 'pocket', offlineTtsLanguage: 'en-US', offlineTtsVoice: 'cosette', shadowingDifficulty: 'ielts', translationTargetLanguage: 'sv' });
    await expect(loadAppSettings()).resolves.not.toHaveProperty('showQuestionText');
    await expect(loadApiKey('voice_tts', 'openai_tts')).resolves.toBe('voice-secret-key');
    await expect(loadApiKey('voice_tts', 'azure_tts', 'secondary')).resolves.toBe('voice-secondary-secret');
    await expect(loadApiKey('llm_generator', 'gemini_gen')).resolves.toBe('generator-secret-key');
  });

  it('migrates version 1 AI settings backups that predate the Translation API slot', async () => {
    const configs = createDefaultAllSlotsConfig();
    await saveAllSlotsConfig(configs);
    const currentBackup = await createBackup('ai-settings');
    const legacyConfigs = { ...(currentBackup.configs as Record<string, unknown>) };
    const legacyKeys = { ...(currentBackup.apiKeys as Record<string, unknown>) };
    delete legacyConfigs.llm_translation;
    delete legacyKeys.llm_translation;

    await restoreBackup('ai-settings', {
      ...currentBackup,
      version: 1,
      configs: legacyConfigs,
      apiKeys: legacyKeys
    });

    await expect(loadAllSlotsConfig()).resolves.toEqual(configs);
    await expect(loadApiKey('llm_translation', 'openai_compat_translation')).resolves.toBe('');
  });

  it('rejects incomplete AI settings backups instead of silently importing a partial set', async () => {
    const before = await loadAllSlotsConfig();
    await expect(restoreBackup('ai-settings', {
      app: 'SpeakCoach',
      type: 'ai-settings',
      version: 1,
      configs: { voice_tts: before.voice_tts }
    })).rejects.toThrow(/missing the "pronunciation_scoring" provider settings/i);
    await expect(loadAllSlotsConfig()).resolves.toEqual(before);
  });

  it('creates a settings-only backup without API keys and preserves existing keys on restore', async () => {
    const configs = createDefaultAllSlotsConfig();
    await saveAllSlotsConfig(configs);
    await saveApiKey('voice_tts', configs.voice_tts.providerId, 'keep-existing-key');

    const backup = await createBackup('ai-settings', { includeApiKeys: false });
    expect(backup).not.toHaveProperty('apiKeys');

    await restoreBackup('ai-settings', backup);
    await expect(loadApiKey('voice_tts', configs.voice_tts.providerId)).resolves.toBe('keep-existing-key');
  });

  it('accepts legacy AI backups without API keys and leaves current keys untouched', async () => {
    const configs = createDefaultAllSlotsConfig();
    const legacy = {
      app: 'SpeakCoach',
      type: 'ai-settings',
      version: 1,
      configs,
      apiKeys: undefined
    };
    await restoreBackup('ai-settings', legacy);
    expect(await loadAllSlotsConfig()).toEqual(configs);
  });
});


describe('backup restore safety', () => {
  it('validates every API key entry before changing any provider settings', async () => {
    const before = await loadAllSlotsConfig();
    const beforeAppSettings = await loadAppSettings();
    await saveApiKey('voice_tts', before.voice_tts.providerId, 'keep-this-key');
    const invalid = {
      app: 'SpeakCoach',
      type: 'ai-settings',
      version: 1,
      configs: createDefaultAllSlotsConfig(),
      apiKeys: {
        voice_tts: { primary: 'replacement-key' }
      }
    };

    await expect(restoreBackup('ai-settings', invalid)).rejects.toThrow(/missing the API key entry/i);
    await expect(loadAllSlotsConfig()).resolves.toEqual(before);
    await expect(loadAppSettings()).resolves.toEqual(beforeAppSettings);
    await expect(loadApiKey('voice_tts', before.voice_tts.providerId)).resolves.toBe('keep-this-key');
  });

  it('backs up and restores recent AI-generated question memory across reinstalls', async () => {
    markLlmTopicsSeen(['Repair culture', 'Community gardens']);
    markLlmQuestionsSeen([
      'How do people learn to repair household objects?',
      'Should local communities maintain shared gardens?'
    ]);

    const backup = await createBackup('test-data');
    expect(backup.seenLlmTopics).toEqual(expect.arrayContaining(['Repair culture', 'Community gardens']));
    expect(backup.seenLlmQuestions).toEqual(expect.arrayContaining([
      'How do people learn to repair household objects?',
      'Should local communities maintain shared gardens?'
    ]));

    localStorage.clear();
    await restoreBackup('test-data', backup);
    expect(getLlmSeenTopics()).toEqual(expect.arrayContaining(['Repair culture', 'Community gardens']));
    expect(getRecentLlmQuestions()).toEqual(expect.arrayContaining([
      'How do people learn to repair household objects?',
      'Should local communities maintain shared gardens?'
    ]));
  });

  it('backs up and restores recent AI-generated question memory across reinstalls', async () => {
    markLlmTopicsSeen(['Repair culture', 'Community gardens']);
    markLlmQuestionsSeen([
      'How do people learn to repair household objects?',
      'Should local communities maintain shared gardens?'
    ]);

    const backup = await createBackup('test-data');
    expect(backup.seenLlmTopics).toEqual(expect.arrayContaining(['Repair culture', 'Community gardens']));
    expect(backup.seenLlmQuestions).toEqual(expect.arrayContaining([
      'How do people learn to repair household objects?',
      'Should local communities maintain shared gardens?'
    ]));

    localStorage.clear();
    await restoreBackup('test-data', backup);
    expect(getLlmSeenTopics()).toEqual(expect.arrayContaining(['Repair culture', 'Community gardens']));
    expect(getRecentLlmQuestions()).toEqual(expect.arrayContaining([
      'How do people learn to repair household objects?',
      'Should local communities maintain shared gardens?'
    ]));
  });

  it('exports generated questions and Shadowing sentence sets separately from IELTS test dates', async () => {
    const generated = await createBackup('generated-content');
    expect(generated.type).toBe('generated-content');
    expect(generated).toHaveProperty('ieltsQuestionSets');
    expect(generated).toHaveProperty('shadowingHistory');
    expect(generated).not.toHaveProperty('ielts');

    const history = await createBackup('ielts-history');
    expect(history.type).toBe('ielts-history');
    expect(history).toHaveProperty('ielts');
    expect(history).not.toHaveProperty('ieltsQuestionSets');
    expect(history).not.toHaveProperty('shadowingHistory');

    expect(normalizeBackupPayload(generated, 'generated-content').type).toBe('generated-content');
    expect(normalizeBackupPayload(history, 'ielts-history').type).toBe('ielts-history');
  });

  it('exports one combined practice-data backup and still accepts older separate exports', async () => {
    const backup = await createBackup('test-data');
    expect(backup).toHaveProperty('ielts');
    expect(backup).toHaveProperty('ieltsQuestionSets');
    expect(backup).toHaveProperty('shadowingHistory');
    expect(normalizeBackupPayload(backup, 'test-data').type).toBe('test-data');
    const oldGenerated = await createBackup('generated-content');
    const oldHistory = await createBackup('ielts-history');
    expect(normalizeBackupPayload(oldGenerated, 'test-data').type).toBe('test-data');
    expect(normalizeBackupPayload(oldHistory, 'test-data').type).toBe('test-data');
  });

  it('includes generated question sets in test-data backups', async () => {
    const backup = await createBackup('test-data');
    expect(backup).toHaveProperty('ieltsQuestionSets');
    expect((backup.ieltsQuestionSets as { sets?: unknown[] }).sets).toEqual([]);
  });
  it('backs up and restores separated IELTS titles, Part 1 topics and persisted selection decks', async () => {
    markLlmTitlesSeen(['A neighbour who taught a useful skill']);
    markLlmPart1TopicsSeen(['Work and study', 'Hometown']);
    takePersistedIeltsDeck('part1-topics', ['one', 'two', 'three', 'four'], 2);
    const backup = await createBackup('test-data');
    expect(backup.seenLlmTitles).toEqual(['A neighbour who taught a useful skill']);
    expect(backup.seenLlmPart1Topics).toEqual(['Work and study', 'Hometown']);
    expect(backup.ieltsGenerationQuality).toBeDefined();
    localStorage.clear();
    await restoreBackup('test-data', backup);
    expect(getRecentLlmTitles()).toEqual(['A neighbour who taught a useful skill']);
    expect(getRecentLlmPart1Topics()).toEqual(['Work and study', 'Hometown']);
    expect(localStorage.getItem('speakcoach_ielts_quality_v1.part1-topics')).toBeTruthy();
  });

  it('backs up and restores language-and-level-specific shadowing variety memory', async () => {
    const sentence = 'The lighthouse keeper checked the weather before opening the coastal visitor centre.';
    await seedVarietyMemory('en', 'hard', [sentence]);
    const backup = await createBackup('test-data');
    expect(backup.shadowingGenerationVariety).toBeDefined();
    localStorage.clear();
    await restoreBackup('test-data', backup);
    expect((await getVarietyMemory('en', 'hard')).some(item => item.text === sentence)).toBe(true);
  });

  it('backs up and restores AI-generated Shadowing sentences for every practice language', async () => {
    const histories = await loadShadowingLanguageHistories();
    const english = histories.en!;
    const seedSentences = english.easy.sets[0].sentences;
    const generated = seedSentences.map((sentence, index) => ({
      ...sentence,
      id: `backup-generated-${index}`,
      text: `Generated sentence for backup test number ${index + 1}.`
    }));
    const withGenerated = {
      ...histories,
      en: appendShadowingSet(english, 'easy', generated, 'backup-generated-set')
    };
    await saveShadowingLanguageHistories(withGenerated);
    await saveSelectedShadowingLanguage('sv');

    const backup = await createBackup('test-data');
    const savedHistories = (backup.shadowingHistory as { histories: typeof histories }).histories;
    expect(savedHistories.en?.easy.sets.some(set => set.id === 'backup-generated-set')).toBe(true);

    await saveShadowingLanguageHistories({ en: english });
    await saveSelectedShadowingLanguage('en');
    await restoreBackup('test-data', backup);

    const restored = await loadShadowingLanguageHistories();
    expect(restored.en?.easy.sets.find(set => set.id === 'backup-generated-set')?.sentences[0].text)
      .toBe('Generated sentence for backup test number 1.');
    const { loadSelectedShadowingLanguage } = await import('../src/services/shadowingLanguageHistory');
    await expect(loadSelectedShadowingLanguage()).resolves.toBe('sv');
  });

  it('keeps generated audio out of backups and clears the active-set store after restore', async () => {
    resetShadowingAudioStoreForTests();
    const setId = 'en:easy:backup-exclusion';
    const generation = await activateShadowingAudioSet(setId);
    await persistActiveShadowingAudio({
      setId, generation, hash: 'generated-only', dataUrl: 'AI_AUDIO_DATA_URL', kind: 'sentence'
    });
    const testBackup = await createBackup('test-data');
    const aiBackup = await createBackup('ai-settings', { includeApiKeys: false });
    expect(JSON.stringify(testBackup)).not.toContain('AI_AUDIO_DATA_URL');
    expect(JSON.stringify(aiBackup)).not.toContain('AI_AUDIO_DATA_URL');
    expect(testBackup).not.toHaveProperty('shadowingAudio');
    expect(aiBackup).not.toHaveProperty('shadowingAudio');

    await restoreBackup('test-data', testBackup);
    await expect(readActiveShadowingAudio('generated-only', setId)).resolves.toBeNull();
  });

});
