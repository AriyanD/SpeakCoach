package com.ariyand.speakcoach.plugins;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import org.junit.Test;

public class SupertonicTextTest {
    @Test public void mapsAppLocalesToSupertonicLanguages() {
        assertEquals("en", SupertonicText.languageForLocale("en-US"));
        assertEquals("pt", SupertonicText.languageForLocale("pt-PT"));
        assertEquals("sv", SupertonicText.languageForLocale("sv_SE"));
        assertEquals("id", SupertonicText.languageForLocale("id-ID"));
        assertEquals("id", SupertonicText.languageForLocale("in-ID"));
        assertEquals("ko", SupertonicText.languageForLocale("ko-KR"));
    }

    @Test public void reportsLanguagesTheModelDoesNotCover() {
        assertNull(SupertonicText.languageForLocale("fa-IR"));
        assertNull(SupertonicText.languageForLocale("zh-CN"));
        assertNull(SupertonicText.languageForLocale(null));
    }

    @Test public void preprocessWrapsTextInLanguageTags() {
        assertEquals("<en>Hello world.</en>", SupertonicText.preprocess("Hello  world", "en"));
        assertEquals("<en>Hello world.</en>", SupertonicText.preprocess("Hello \uD83D\uDE00 world", "en"));
        assertEquals("<en>It's fine.</en>", SupertonicText.preprocess("It\u2019s fine", "en"));
        assertEquals("", SupertonicText.preprocess("   ", "en"));
    }

    @Test public void preprocessKeepsExistingSentenceEndings() {
        assertTrue(SupertonicText.preprocess("\u4eca\u65e5\u306f\u3044\u3044\u5929\u6c17\u3067\u3059\u306d\u3002", "ja").endsWith("\u3002</ja>"));
        assertTrue(SupertonicText.preprocess("\u0645\u0631\u062d\u0628\u0627\u061f", "ar").endsWith("\u061f</ar>"));
    }

    @Test(expected = IllegalArgumentException.class) public void preprocessRejectsUnsupportedLanguages() {
        SupertonicText.preprocess("\u0633\u0644\u0627\u0645", "fa");
    }

    @Test public void unknownCodePointsAreSkippedWhenIndexing() {
        long[] indexer = new long[300];
        Arrays.fill(indexer, -1);
        for (int i = 32; i < 128; i++) indexer[i] = i - 31;
        assertEquals(4, SupertonicText.toIds("<a>b\u0416", indexer).length);
    }

    @Test public void shortAndBlankTextChunking() {
        assertEquals(Collections.singletonList("Short one."), SupertonicText.chunk("Short one.", 300));
        assertTrue(SupertonicText.chunk("   ", 300).isEmpty());
    }

    @Test public void longTextNeverExceedsMaximumChunkLength() {
        StringBuilder text = new StringBuilder();
        for (int i = 0; i < 30; i++) text.append("This is sentence number ").append(i).append(". ");
        List<String> chunks = SupertonicText.chunk(text.toString(), 120);
        assertTrue(chunks.size() > 1);
        for (String chunk : chunks) assertTrue(chunk.length() <= 120);
        assertTrue(SupertonicText.chunk("Dr. Smith went home. " + text, 120).get(0).startsWith("Dr. Smith went home."));
    }

    @Test public void cjkTextSplitsOnFullWidthStopsAndUnbrokenRuns() {
        StringBuilder japanese = new StringBuilder();
        for (int i = 0; i < 40; i++) japanese.append("\u4eca\u65e5\u306f\u5929\u6c17\u304c\u3044\u3044\u3067\u3059\u3002");
        List<String> chunks = SupertonicText.chunk(japanese.toString(), 120);
        assertTrue(chunks.size() > 1);
        for (String chunk : chunks) assertTrue(chunk.length() <= 120);

        StringBuilder run = new StringBuilder();
        for (int i = 0; i < 500; i++) run.append('\u3042');
        int total = 0;
        for (String chunk : SupertonicText.chunk(run.toString(), 120)) { assertTrue(chunk.length() <= 120); total += chunk.length(); }
        assertEquals(500, total);
    }
}
