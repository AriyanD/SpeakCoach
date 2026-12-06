package com.ariyand.speakcoach.plugins;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Pure-Java text front-end for Supertonic 3 (no Android or ONNX dependencies, so it can be unit tested on the JVM).
 * Ported from the upstream reference implementation (supertone-inc/supertonic, java/Helper.java).
 * Only APIs available on Android API 23+ are used.
 */
final class SupertonicText {
    private SupertonicText() {}

    /** Languages published for Supertonic 3 ("na" language-agnostic mode is intentionally not exposed). */
    static final Set<String> LANGUAGES = new HashSet<>(Arrays.asList(
        "en", "ko", "ja", "ar", "bg", "cs", "da", "de", "el", "es", "et", "fi", "fr", "hi", "hr", "hu",
        "id", "it", "lt", "lv", "nl", "pl", "pt", "ro", "ru", "sk", "sl", "sv", "tr", "uk", "vi"));

    private static final String[] ABBREVIATIONS = {
        "Dr.", "Mr.", "Mrs.", "Ms.", "Prof.", "Sr.", "Jr.", "St.", "Ave.", "Rd.", "Blvd.", "Dept.",
        "Inc.", "Ltd.", "Co.", "Corp.", "etc.", "vs.", "i.e.", "e.g.", "Ph.D."
    };
    private static final Pattern SENTENCE_SPLIT = buildSentenceSplit();
    private static final Pattern ENDS_WITH_PUNCTUATION =
        Pattern.compile(".*[.!?;:,'\"\\u201C\\u201D\\u2018\\u2019)\\]}\u2026\u3002\u300D\u300F\u3011\u3009\u300B\u203A\u00BB\u061F\u06D4\uFF01\uFF1F]$", Pattern.DOTALL);

    private static Pattern buildSentenceSplit() {
        StringBuilder abbreviations = new StringBuilder();
        for (int i = 0; i < ABBREVIATIONS.length; i++) {
            if (i > 0) abbreviations.append('|');
            abbreviations.append(Pattern.quote(ABBREVIATIONS[i]));
        }
        // Latin-style endings need following whitespace; CJK full-width endings do not.
        return Pattern.compile("(?:(?<!(?:" + abbreviations + "))(?<=[.!?\u061F])\\s+)|(?<=[\u3002\uFF01\uFF1F])");
    }

    /** Maps an app locale such as "pt-PT" or "sv_SE" to a Supertonic language code, or null when unsupported. */
    static String languageForLocale(String locale) {
        if (locale == null) return null;
        String primary = locale.trim().toLowerCase(Locale.ROOT).replace('_', '-');
        int dash = primary.indexOf('-');
        if (dash > 0) primary = primary.substring(0, dash);
        if ("in".equals(primary)) primary = "id"; // legacy Android code for Indonesian
        return LANGUAGES.contains(primary) ? primary : null;
    }

    private static boolean isEmoji(int cp) {
        return (cp >= 0x1F600 && cp <= 0x1F64F) || (cp >= 0x1F300 && cp <= 0x1F5FF)
            || (cp >= 0x1F680 && cp <= 0x1F6FF) || (cp >= 0x1F700 && cp <= 0x1F77F)
            || (cp >= 0x1F780 && cp <= 0x1F7FF) || (cp >= 0x1F800 && cp <= 0x1F8FF)
            || (cp >= 0x1F900 && cp <= 0x1F9FF) || (cp >= 0x1FA00 && cp <= 0x1FA6F)
            || (cp >= 0x1FA70 && cp <= 0x1FAFF) || (cp >= 0x2600 && cp <= 0x26FF)
            || (cp >= 0x2700 && cp <= 0x27BF) || (cp >= 0x1F1E6 && cp <= 0x1F1FF);
    }

    private static String removeEmojis(String text) {
        StringBuilder out = new StringBuilder(text.length());
        for (int i = 0; i < text.length(); ) {
            int cp = text.codePointAt(i);
            i += Character.charCount(cp);
            if (!isEmoji(cp)) out.appendCodePoint(cp);
        }
        return out.toString();
    }

    /** Normalises text and wraps it in the language tags the model expects: "&lt;en&gt;...&lt;/en&gt;". */
    static String preprocess(String input, String lang) {
        if (!LANGUAGES.contains(lang)) throw new IllegalArgumentException("Unsupported Supertonic language: " + lang);
        String text = Normalizer.normalize(input == null ? "" : input, Normalizer.Form.NFKD);
        text = removeEmojis(text);
        text = text.replace("\u2013", "-").replace("\u2011", "-").replace("\u2014", "-").replace("_", " ")
            .replace("\u201C", "\"").replace("\u201D", "\"").replace("\u2018", "'").replace("\u2019", "'")
            .replace("\u00B4", "'").replace("`", "'").replace("[", " ").replace("]", " ").replace("|", " ")
            .replace("/", " ").replace("#", " ").replace("\u2192", " ").replace("\u2190", " ");
        text = text.replaceAll("[\u2665\u2606\u2661\u00A9\\\\]", "");
        text = text.replace("@", " at ").replace("e.g.,", "for example, ").replace("i.e.,", "that is, ");
        text = text.replace(" ,", ",").replace(" .", ".").replace(" !", "!").replace(" ?", "?")
            .replace(" ;", ";").replace(" :", ":").replace(" '", "'");
        while (text.contains("\"\"")) text = text.replace("\"\"", "\"");
        while (text.contains("''")) text = text.replace("''", "'");
        while (text.contains("``")) text = text.replace("``", "`");
        text = text.replaceAll("\\s+", " ").trim();
        if (text.isEmpty()) return "";
        if (!ENDS_WITH_PUNCTUATION.matcher(text).matches()) text += ".";
        return "<" + lang + ">" + text + "</" + lang + ">";
    }

    /** Converts prepared text to model ids. Code points the model does not know are skipped. */
    static long[] toIds(String prepared, long[] indexer) {
        long[] ids = new long[prepared.length()];
        int count = 0;
        for (int i = 0; i < prepared.length(); ) {
            int cp = prepared.codePointAt(i);
            i += Character.charCount(cp);
            if (cp >= 0 && cp < indexer.length && indexer[cp] >= 0) ids[count++] = indexer[cp];
        }
        return Arrays.copyOf(ids, count);
    }

    /** Splits long input into paragraph/sentence-sized pieces the model reads reliably. */
    static List<String> chunk(String input, int maxLen) {
        List<String> chunks = new ArrayList<>();
        String text = input == null ? "" : input.trim();
        if (text.isEmpty()) return chunks;
        for (String paragraph : text.split("\\n\\s*\\n")) {
            String para = paragraph.trim();
            if (para.isEmpty()) continue;
            if (para.length() <= maxLen) { chunks.add(para); continue; }
            StringBuilder current = new StringBuilder();
            for (String rawSentence : SENTENCE_SPLIT.split(para)) {
                String sentence = rawSentence.trim();
                if (sentence.isEmpty()) continue;
                if (sentence.length() > maxLen) {
                    flush(chunks, current);
                    splitLongSentence(chunks, sentence, maxLen);
                    continue;
                }
                if (current.length() > 0 && current.length() + sentence.length() + 1 > maxLen) flush(chunks, current);
                if (current.length() > 0) current.append(' ');
                current.append(sentence);
            }
            flush(chunks, current);
        }
        return chunks;
    }

    private static void flush(List<String> chunks, StringBuilder current) {
        String value = current.toString().trim();
        if (!value.isEmpty()) chunks.add(value);
        current.setLength(0);
    }

    private static void splitLongSentence(List<String> chunks, String sentence, int maxLen) {
        StringBuilder current = new StringBuilder();
        for (String rawPart : sentence.split(",")) {
            String part = rawPart.trim();
            if (part.isEmpty()) continue;
            if (part.length() > maxLen) {
                flush(chunks, current);
                StringBuilder words = new StringBuilder();
                for (String word : part.split("\\s+")) {
                    if (words.length() > 0 && words.length() + word.length() + 1 > maxLen) flush(chunks, words);
                    // A single unbroken run (e.g. CJK without spaces) is hard-split so no piece exceeds maxLen.
                    String rest = word;
                    while (rest.length() > maxLen) {
                        int cut = maxLen;
                        if (Character.isHighSurrogate(rest.charAt(cut - 1))) cut--;
                        flush(chunks, words);
                        chunks.add(rest.substring(0, cut));
                        rest = rest.substring(cut);
                    }
                    if (words.length() > 0) words.append(' ');
                    words.append(rest);
                }
                flush(chunks, words);
                continue;
            }
            if (current.length() > 0 && current.length() + part.length() + 2 > maxLen) flush(chunks, current);
            if (current.length() > 0) current.append(", ");
            current.append(part);
        }
        flush(chunks, current);
    }
}
