package com.ariyand.speakcoach.plugins;

import ai.onnxruntime.OnnxTensor;
import ai.onnxruntime.OrtEnvironment;
import ai.onnxruntime.OrtException;
import ai.onnxruntime.OrtSession;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.FloatBuffer;
import java.nio.LongBuffer;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * On-device Supertonic 3 text-to-speech via ONNX Runtime (CPU).
 * Pipeline: duration predictor -> text encoder -> vector estimator (iterative denoising) -> vocoder.
 * The model directory layout matches the upstream release (see {@link #REQUIRED_FILES}).
 * Not thread-safe: the plugin serialises calls with its engine lock.
 */
final class SupertonicEngine implements AutoCloseable {
    static final int MAX_AUDIO_SECONDS = 90;
    /** Denoising steps. Upstream defaults to 8; 6 was measured as a good speed/quality balance on phones. */
    static final int DEFAULT_STEPS = 6;
    private static final float SILENCE_SECONDS = 0.25f;
    private static final long MAX_JSON_BYTES = 4L * 1024L * 1024L;

    static final String DURATION_PREDICTOR = "duration_predictor.onnx";
    static final String TEXT_ENCODER = "text_encoder.onnx";
    static final String VECTOR_ESTIMATOR = "vector_estimator.onnx";
    static final String VOCODER = "vocoder.onnx";
    static final String CONFIG = "tts.json";
    static final String INDEXER = "unicode_indexer.json";
    static final String[] VOICES = { "F1", "F2", "F3", "F4", "F5", "M1", "M2", "M3", "M4", "M5" };
    static final String DEFAULT_VOICE = "F1";

    /** Hook that lets the caller abort between denoising steps (throws an unchecked exception to abort). */
    interface Checkpoint { void check(); }

    private final File dir;
    private final OrtEnvironment env;
    private final OrtSession durationSession;
    private final OrtSession textEncoderSession;
    private final OrtSession vectorEstimatorSession;
    private final OrtSession vocoderSession;
    private final long[] indexer;
    private final int baseChunkSize;
    private final int chunkCompressFactor;
    private final int latentChannels;
    private final Random random = new Random();
    final int sampleRate;

    private String loadedVoice = "";
    private float[] styleTtl, styleDp;
    private long[] styleTtlDims, styleDpDims;

    private SupertonicEngine(File dir, OrtEnvironment env, OrtSession dp, OrtSession te, OrtSession ve, OrtSession voc,
                             long[] indexer, int sampleRate, int baseChunkSize, int chunkCompressFactor, int latentChannels) {
        this.dir = dir; this.env = env; this.durationSession = dp; this.textEncoderSession = te;
        this.vectorEstimatorSession = ve; this.vocoderSession = voc; this.indexer = indexer;
        this.sampleRate = sampleRate; this.baseChunkSize = baseChunkSize;
        this.chunkCompressFactor = chunkCompressFactor; this.latentChannels = latentChannels;
    }

    static boolean isSupportedVoice(String voice) {
        for (String candidate : VOICES) if (candidate.equals(voice)) return true;
        return false;
    }

    static SupertonicEngine open(File dir) throws Exception {
        JSONObject config = new JSONObject(readText(new File(dir, CONFIG)));
        JSONObject ae = config.getJSONObject("ae");
        JSONObject ttl = config.getJSONObject("ttl");
        int sampleRate = ae.getInt("sample_rate");
        int baseChunk = ae.getInt("base_chunk_size");
        int compress = ttl.getInt("chunk_compress_factor");
        int latentDim = ttl.getInt("latent_dim");
        if (sampleRate < 8000 || sampleRate > 96000 || baseChunk <= 0 || compress <= 0 || latentDim <= 0) {
            throw new IllegalStateException("Supertonic configuration is invalid.");
        }
        JSONArray indexerJson = new JSONArray(readText(new File(dir, INDEXER)));
        long[] indexer = new long[indexerJson.length()];
        for (int i = 0; i < indexer.length; i++) indexer[i] = indexerJson.getLong(i);

        OrtEnvironment env = OrtEnvironment.getEnvironment();
        OrtSession dp = null, te = null, ve = null, voc = null;
        try (OrtSession.SessionOptions options = new OrtSession.SessionOptions()) {
            int cores = Runtime.getRuntime().availableProcessors();
            options.setIntraOpNumThreads(Math.max(2, Math.min(4, cores / 2)));
            options.setInterOpNumThreads(1);
            // Input shapes change with every sentence; memory-pattern planning only wastes RAM here.
            options.setMemoryPatternOptimization(false);
            dp = createSession(env, new File(dir, DURATION_PREDICTOR), options);
            te = createSession(env, new File(dir, TEXT_ENCODER), options);
            ve = createSession(env, new File(dir, VECTOR_ESTIMATOR), options);
            voc = createSession(env, new File(dir, VOCODER), options);
            return new SupertonicEngine(dir, env, dp, te, ve, voc, indexer, sampleRate, baseChunk, compress, latentDim * compress);
        } catch (Exception | Error e) {
            closeQuietly(dp); closeQuietly(te); closeQuietly(ve); closeQuietly(voc);
            throw e;
        }
    }

    private static OrtSession createSession(OrtEnvironment env, File file, OrtSession.SessionOptions options) throws OrtException {
        try { return env.createSession(file.getAbsolutePath(), options); }
        catch (OrtException e) { throw new OrtException("Could not load " + file.getName() + ": " + e.getMessage()); }
    }

    private static void closeQuietly(AutoCloseable closeable) {
        if (closeable != null) try { closeable.close(); } catch (Exception ignored) {}
    }

    /** Synthesises {@code text}; returns mono float PCM in [-1, 1] at {@link #sampleRate}. */
    float[] synthesize(String text, String lang, String voiceId, float speed, int steps, Checkpoint checkpoint) throws Exception {
        if (!isSupportedVoice(voiceId)) voiceId = DEFAULT_VOICE;
        loadStyle(voiceId);
        int maxLen = "ko".equals(lang) || "ja".equals(lang) ? 120 : 300;
        List<String> chunks = SupertonicText.chunk(text, maxLen);
        float[] audio = new float[0];
        int silence = (int) (SILENCE_SECONDS * sampleRate);
        long limit = (long) MAX_AUDIO_SECONDS * sampleRate;
        for (String chunk : chunks) {
            checkpoint.check();
            float[] piece = inferChunk(chunk, lang, speed, steps, checkpoint);
            if (piece.length == 0) continue;
            int gap = audio.length > 0 ? silence : 0;
            if ((long) audio.length + gap + piece.length > limit) {
                throw new IllegalStateException("The generated audio is longer than the " + MAX_AUDIO_SECONDS + "-second safety limit.");
            }
            float[] joined = Arrays.copyOf(audio, audio.length + gap + piece.length);
            System.arraycopy(piece, 0, joined, audio.length + gap, piece.length);
            audio = joined;
        }
        return audio;
    }

    private float[] inferChunk(String chunk, String lang, float speed, int steps, Checkpoint checkpoint) throws Exception {
        String prepared = SupertonicText.preprocess(chunk, lang);
        long[] ids = prepared.isEmpty() ? new long[0] : SupertonicText.toIds(prepared, indexer);
        if (ids.length == 0) return new float[0];
        int length = ids.length;
        float[] mask = new float[length];
        Arrays.fill(mask, 1f);

        OnnxTensor idsTensor = null, maskTensor = null, dpStyle = null, ttlStyle = null, totalStepTensor = null;
        OrtSession.Result durationResult = null, encoderResult = null, vocoderResult = null;
        try {
            idsTensor = longs(ids, 1, length);
            maskTensor = floats(mask, 1, 1, length);
            dpStyle = floats(styleDp, styleDpDims);
            ttlStyle = floats(styleTtl, styleTtlDims);

            Map<String, OnnxTensor> dpInputs = new HashMap<>();
            dpInputs.put("text_ids", idsTensor); dpInputs.put("style_dp", dpStyle); dpInputs.put("text_mask", maskTensor);
            durationResult = durationSession.run(dpInputs);
            float duration = ((OnnxTensor) durationResult.get(0)).getFloatBuffer().get(0) / Math.max(0.5f, speed);
            if (!(duration > 0f) || duration > MAX_AUDIO_SECONDS) throw new IllegalStateException("Supertonic predicted an invalid duration.");

            Map<String, OnnxTensor> encoderInputs = new HashMap<>();
            encoderInputs.put("text_ids", idsTensor); encoderInputs.put("style_ttl", ttlStyle); encoderInputs.put("text_mask", maskTensor);
            encoderResult = textEncoderSession.run(encoderInputs);
            OnnxTensor textEmbedding = (OnnxTensor) encoderResult.get(0);

            int wavLength = Math.max(1, (int) (duration * sampleRate));
            int chunkSize = baseChunkSize * chunkCompressFactor;
            int latentLength = (wavLength + chunkSize - 1) / chunkSize;
            float[] latent = new float[latentChannels * latentLength];
            for (int i = 0; i < latent.length; i++) {
                double u1 = Math.max(1e-10, random.nextDouble());
                latent[i] = (float) (Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * random.nextDouble()));
            }
            float[] latentMask = new float[latentLength];
            Arrays.fill(latentMask, 1f); // single-item batch: every latent frame is valid

            totalStepTensor = floats(new float[] { steps }, 1);
            for (int step = 0; step < steps; step++) {
                checkpoint.check();
                OnnxTensor noisy = null, latentMaskTensor = null, stepTensor = null;
                OrtSession.Result stepResult = null;
                try {
                    noisy = floats(latent, 1, latentChannels, latentLength);
                    latentMaskTensor = floats(latentMask, 1, 1, latentLength);
                    stepTensor = floats(new float[] { step }, 1);
                    Map<String, OnnxTensor> inputs = new HashMap<>();
                    inputs.put("noisy_latent", noisy); inputs.put("text_emb", textEmbedding);
                    inputs.put("style_ttl", ttlStyle); inputs.put("latent_mask", latentMaskTensor);
                    inputs.put("text_mask", maskTensor); inputs.put("current_step", stepTensor);
                    inputs.put("total_step", totalStepTensor);
                    stepResult = vectorEstimatorSession.run(inputs);
                    FloatBuffer out = ((OnnxTensor) stepResult.get(0)).getFloatBuffer();
                    if (out.remaining() != latent.length) throw new IllegalStateException("Supertonic returned an unexpected latent size.");
                    out.get(latent);
                } finally {
                    closeQuietly(stepResult); closeQuietly(stepTensor); closeQuietly(latentMaskTensor); closeQuietly(noisy);
                }
            }

            checkpoint.check();
            OnnxTensor finalLatent = floats(latent, 1, latentChannels, latentLength);
            try {
                Map<String, OnnxTensor> vocoderInputs = new HashMap<>();
                vocoderInputs.put("latent", finalLatent);
                vocoderResult = vocoderSession.run(vocoderInputs);
                FloatBuffer wav = ((OnnxTensor) vocoderResult.get(0)).getFloatBuffer();
                int usable = Math.min(wavLength, wav.remaining());
                float[] samples = new float[usable];
                wav.get(samples);
                return samples;
            } finally { closeQuietly(finalLatent); }
        } finally {
            closeQuietly(vocoderResult); closeQuietly(totalStepTensor); closeQuietly(encoderResult); closeQuietly(durationResult);
            closeQuietly(ttlStyle); closeQuietly(dpStyle); closeQuietly(maskTensor); closeQuietly(idsTensor);
        }
    }

    private void loadStyle(String voiceId) throws Exception {
        if (voiceId.equals(loadedVoice)) return;
        JSONObject root = new JSONObject(readText(new File(new File(dir, "voice_styles"), voiceId + ".json")));
        JSONObject ttl = root.getJSONObject("style_ttl");
        JSONObject dp = root.getJSONObject("style_dp");
        long[] ttlDims = dims(ttl.getJSONArray("dims"));
        long[] dpDims = dims(dp.getJSONArray("dims"));
        float[] ttlData = flatten(ttl.getJSONArray("data"), product(ttlDims));
        float[] dpData = flatten(dp.getJSONArray("data"), product(dpDims));
        styleTtl = ttlData; styleDp = dpData; styleTtlDims = ttlDims; styleDpDims = dpDims; loadedVoice = voiceId;
    }

    private static long[] dims(JSONArray array) throws Exception {
        if (array.length() != 3) throw new IllegalStateException("Voice style has unexpected dimensions.");
        long[] dims = new long[3];
        for (int i = 0; i < 3; i++) { dims[i] = array.getLong(i); if (dims[i] <= 0 || dims[i] > 4096) throw new IllegalStateException("Voice style has unexpected dimensions."); }
        return dims;
    }

    private static int product(long[] dims) {
        long total = 1;
        for (long d : dims) total *= d;
        if (total <= 0 || total > 4_000_000L) throw new IllegalStateException("Voice style is too large.");
        return (int) total;
    }

    private static float[] flatten(JSONArray data, int expected) throws Exception {
        float[] out = new float[expected];
        int written = flattenInto(data, out, 0);
        if (written != expected) throw new IllegalStateException("Voice style data does not match its declared size.");
        return out;
    }

    private static int flattenInto(JSONArray array, float[] out, int position) throws Exception {
        for (int i = 0; i < array.length(); i++) {
            Object value = array.get(i);
            if (value instanceof JSONArray) position = flattenInto((JSONArray) value, out, position);
            else {
                if (position >= out.length) throw new IllegalStateException("Voice style data is larger than declared.");
                out[position++] = (float) array.getDouble(i);
            }
        }
        return position;
    }

    private OnnxTensor floats(float[] data, long... shape) throws OrtException {
        ByteBuffer bytes = ByteBuffer.allocateDirect(data.length * 4).order(ByteOrder.nativeOrder());
        FloatBuffer buffer = bytes.asFloatBuffer();
        buffer.put(data); buffer.rewind();
        return OnnxTensor.createTensor(env, buffer, shape);
    }

    private OnnxTensor longs(long[] data, long... shape) throws OrtException {
        ByteBuffer bytes = ByteBuffer.allocateDirect(data.length * 8).order(ByteOrder.nativeOrder());
        LongBuffer buffer = bytes.asLongBuffer();
        buffer.put(data); buffer.rewind();
        return OnnxTensor.createTensor(env, buffer, shape);
    }

    private static String readText(File file) throws Exception {
        if (!file.isFile() || file.length() > MAX_JSON_BYTES) throw new IllegalStateException(file.getName() + " is missing or too large.");
        try (InputStream in = new FileInputStream(file); ByteArrayOutputStream out = new ByteArrayOutputStream((int) file.length())) {
            byte[] buffer = new byte[16384]; int n;
            while ((n = in.read(buffer)) != -1) out.write(buffer, 0, n);
            return new String(out.toByteArray(), StandardCharsets.UTF_8);
        }
    }

    /** Opens the model, runs one short synthesis, and closes it again. Fails with a readable message when the device cannot run the graphs. */
    static void selfTest(File dir) throws Exception {
        try (SupertonicEngine engine = open(dir)) {
            float[] audio = engine.synthesize("Hello.", "en", DEFAULT_VOICE, 1.0f, 2, () -> { });
            if (audio.length < engine.sampleRate / 10) throw new IllegalStateException("Supertonic produced no audio during its self-test.");
        }
    }

    @Override public void close() {
        closeQuietly(vocoderSession); closeQuietly(vectorEstimatorSession);
        closeQuietly(textEncoderSession); closeQuietly(durationSession);
    }
}
