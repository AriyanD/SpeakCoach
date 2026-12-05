package com.ariyand.speakcoach.plugins;

import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioTrack;
import android.os.Build;
import android.os.StatFs;
import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.util.Base64;
import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.ActivityCallback;
import com.google.mediapipe.tasks.audio.texttospeech.AudioChunk;
import com.google.mediapipe.tasks.audio.texttospeech.TtsStream;
import com.google.mediapipe.tasks.audio.texttospeech.TextToSpeech;
import com.google.mediapipe.tasks.audio.texttospeech.TextToSpeechOptions;
import com.google.mediapipe.tasks.core.BaseOptions;
import com.google.mediapipe.tasks.core.Delegate;
import java.io.File;
import java.io.FileOutputStream;
import java.io.FileInputStream;
import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "OfflineTts")
public class OfflineTtsPlugin extends Plugin {
    private static final String PHONON = "phonon_int8.litertlm";
    private static final String KOKORO = "kokoro_int8_fp16.litertlm";
    private static final String POCKET = "pocket_tts_en_int8.litertlm";
    private static final String KOKORO_URL = "https://huggingface.co/litert-community/Kokoro-82M/resolve/bf1c2405642aa310bd210205c22d3ae1abc253fb/kokoro_int8_fp16.litertlm";
    private static final String KOKORO_SHA = "e7b931ee5d4b7104012a838c9eee240d19ea69cb3ca269041a3274f83dbb7fa1";
    private static final String PHONON_SHA = "b33a9a0d65acec36762db38a2bff6d899f4aab34b196bb56d89fab5665eabebe";
    private static final String POCKET_URL = "https://huggingface.co/litert-community/pocket-tts/resolve/bca93d6756489f9403f94d66826cfa65f80023a1/pocket_tts_en_int8.litertlm";
    private static final long POCKET_MIN_BYTES = 120L * 1024L * 1024L;
    private static final long POCKET_MAX_BYTES = 200L * 1024L * 1024L;
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final ExecutorService downloadWorker = Executors.newSingleThreadExecutor();
    private final Object engineLock = new Object();
    private volatile TextToSpeech engine;
    private volatile AudioTrack track;
    private volatile int playbackGeneration = 0;
    private String engineKey = "";
    private volatile String pocketVerifiedFingerprint = "";
    private volatile boolean pocketVerifiedValid = false;

    @PluginMethod public void getStatus(PluginCall call) {
        worker.execute(() -> {
            JSObject out = new JSObject();
            boolean supported = Build.VERSION.SDK_INT >= 28 && hasSupportedAbi();
            File kokoro = kokoroFile();
            File pocket = pocketFile();
            out.put("supported", supported);
            out.put("androidApi", Build.VERSION.SDK_INT);
            out.put("phononInstalled", supported && hasAsset(PHONON));
            out.put("kokoroInstalled", supported && kokoro.isFile() && kokoro.length() > 0 && KOKORO_SHA.equals(safeSha256(kokoro)));
            out.put("pocketInstalled", supported && isValidPocketFile(pocket));
            out.put("kokoroBytes", kokoro.isFile() ? kokoro.length() : 0);
            out.put("pocketBytes", pocket.isFile() ? pocket.length() : 0);
            out.put("phononBytes", 84L * 1024L * 1024L);
            call.resolve(out);
        });
    }

    @PluginMethod public void downloadModel(PluginCall call) {
        String model = call.getString("modelId", "kokoro");
        if (!"kokoro".equals(model) && !"pocket".equals(model)) { call.reject("Only optional Kokoro and PocketTTS models can be downloaded."); return; }
        if (Build.VERSION.SDK_INT < 28 || !hasSupportedAbi()) { call.reject("Offline neural TTS requires Android 9.0+ (API 28) and a supported 64-bit Android processor."); return; }
        downloadWorker.execute(() -> {
            File dest = "kokoro".equals(model) ? kokoroFile() : pocketFile();
            File tmp = new File(dest.getParentFile(), dest.getName() + ".download");
            HttpURLConnection connection = null;
            try {
                dest.getParentFile().mkdirs();
                if (isInstalledModelValid(model, dest)) {
                    call.resolve(new JSObject().put("installed", true).put("bytes", dest.length())); return;
                }
                if (dest.exists() && !dest.delete()) throw new IllegalStateException("Could not replace the previous incomplete model file.");
                long minimumFree = "kokoro".equals(model) ? 330L * 1024L * 1024L : 190L * 1024L * 1024L;
                long freeBytes = new StatFs(getContext().getFilesDir().getAbsolutePath()).getAvailableBytes();
                if (freeBytes < minimumFree) throw new IllegalStateException(("kokoro".equals(model) ? "Kokoro needs about 330 MB" : "PocketTTS needs about 190 MB") + " of free app storage. Free up space and try again.");
                tmp.delete();
                String source = "kokoro".equals(model) ? KOKORO_URL : POCKET_URL;
                connection = (HttpURLConnection) new URL(source).openConnection();
                connection.setInstanceFollowRedirects(true);
                connection.setConnectTimeout(20000);
                connection.setReadTimeout(180000);
                connection.setRequestProperty("User-Agent", "SpeakCoach-Offline-TTS");
                int httpStatus = connection.getResponseCode();
                if (httpStatus < 200 || httpStatus >= 300) throw new IllegalStateException(model + " download failed (HTTP " + httpStatus + ").");
                long total = connection.getContentLengthLong(), downloaded = 0;
                if ("pocket".equals(model) && (total < POCKET_MIN_BYTES || total > POCKET_MAX_BYTES)) {
                    throw new IllegalStateException("The PocketTTS server returned an unexpected model size. The file was not installed.");
                }
                byte[] buffer = new byte[65536];
                try (InputStream in = connection.getInputStream(); FileOutputStream out = new FileOutputStream(tmp)) {
                    int n;
                    while ((n = in.read(buffer)) != -1) {
                        out.write(buffer, 0, n); downloaded += n;
                        JSObject progress = new JSObject();
                        progress.put("modelId", model); progress.put("downloadedBytes", downloaded);
                        progress.put("totalBytes", total); progress.put("progress", total > 0 ? (int)(downloaded * 100 / total) : -1);
                        notifyListeners("downloadProgress", progress);
                    }
                    out.getFD().sync();
                }
                if (total > 0 && downloaded != total) throw new IllegalStateException("The model download ended before all expected bytes arrived.");
                if ("kokoro".equals(model) && !KOKORO_SHA.equals(sha256(tmp))) throw new IllegalStateException("Kokoro checksum verification failed; the downloaded file was discarded.");
                if ("pocket".equals(model) && (tmp.length() < POCKET_MIN_BYTES || tmp.length() > POCKET_MAX_BYTES)) throw new IllegalStateException("PocketTTS file size verification failed.");
                validateModelFile(model, tmp);
                replaceFile(tmp, dest);
                if ("pocket".equals(model)) { writePocketDigest(dest); pocketVerifiedFingerprint = ""; pocketVerifiedValid = false; }
                call.resolve(new JSObject().put("installed", true).put("bytes", dest.length()).put("sha256", sha256(dest)));
            } catch (Exception e) {
                tmp.delete(); call.reject(e.getMessage() == null ? model + " download failed." : e.getMessage(), e);
            } finally { if (connection != null) connection.disconnect(); }
        });
    }

    @PluginMethod public void deleteModel(PluginCall call) {
        String model = call.getString("modelId", "");
        if (!"kokoro".equals(model) && !"pocket".equals(model)) { call.reject("The bundled Phonon model cannot be removed."); return; }
        worker.execute(() -> {
            synchronized (engineLock) { if (engineKey.startsWith(model + "|")) closeEngine(); }
            File file = "kokoro".equals(model) ? kokoroFile() : pocketFile();
            if (file.exists() && !file.delete()) { call.reject("Android could not remove the downloaded model."); return; }
            if ("pocket".equals(model)) { pocketDigestFile().delete(); pocketVerifiedFingerprint = ""; pocketVerifiedValid = false; }
            call.resolve(new JSObject().put("deleted", true));
        });
    }

    @PluginMethod public void speak(PluginCall call) {
        String text = call.getString("text", "").trim();
        String model = call.getString("modelId", "phonon");
        String voice = call.getString("voiceId", "freya");
        float rate = (float)Math.max(0.65, Math.min(1.5, call.getDouble("rate", 1.0)));
        String delegate = call.getString("delegate", "auto");
        if (text.isEmpty()) { call.reject("Text is empty."); return; }
        if (Build.VERSION.SDK_INT < 28 || !hasSupportedAbi()) { call.reject("Offline neural TTS requires Android 9.0+ (API 28) and a supported 64-bit Android processor."); return; }
        if (!"phonon".equals(model) && !"kokoro".equals(model) && !"pocket".equals(model)) { call.reject("Unknown offline TTS model."); return; }
        if ("pocket".equals(model) && !isPocketVoice(voice)) { call.reject("The selected voice is not included in PocketTTS English."); return; }
        final int requestGeneration = ++playbackGeneration;
        TextToSpeech previousEngine = engine;
        if (previousEngine != null) try { previousEngine.cancel(); } catch (Exception ignored) {}
        AudioTrack previousTrack = track;
        if (previousTrack != null) try { previousTrack.pause(); previousTrack.flush(); } catch (Exception ignored) {}
        worker.execute(() -> {
            if (requestGeneration != playbackGeneration) {
                call.resolve(new JSObject().put("cancelled", true));
                return;
            }
            try {
                File modelFile = resolveModel(model);
                if (requestGeneration != playbackGeneration) { call.resolve(new JSObject().put("cancelled", true)); return; }
                if (modelFile == null || !modelFile.isFile() || modelFile.length() == 0) throw new IllegalStateException("Selected offline voice model is not installed.");
                TextToSpeech tts = getEngine(model, modelFile, voice, rate, delegate);
                if (requestGeneration != playbackGeneration) { call.resolve(new JSObject().put("cancelled", true)); return; }
                TtsStream stream = tts.openStream(text, null, true);
                try {
                    playStream(stream, requestGeneration);
                } finally {
                    stream.close();
                }
                call.resolve(new JSObject().put("cancelled", requestGeneration != playbackGeneration)
                        .put("modelId", model).put("voiceId", voice));
            } catch (Exception e) {
                if (requestGeneration != playbackGeneration) call.resolve(new JSObject().put("cancelled", true));
                else call.reject(e.getMessage() == null ? "Offline TTS failed." : e.getMessage(), e);
            }
        });
    }

    @PluginMethod public void synthesize(PluginCall call) {
        String text = call.getString("text", "").trim();
        String model = call.getString("modelId", "phonon");
        String voice = call.getString("voiceId", "freya");
        float rate = (float)Math.max(0.65, Math.min(1.5, call.getDouble("rate", 1.0)));
        String delegate = call.getString("delegate", "auto");
        if (text.isEmpty()) { call.reject("Text is empty."); return; }
        if (!"phonon".equals(model) && !"kokoro".equals(model) && !"pocket".equals(model)) { call.reject("Unknown offline TTS model."); return; }
        if (Build.VERSION.SDK_INT < 28 || !hasSupportedAbi()) { call.reject("Offline neural TTS requires Android 9.0+ (API 28) and a supported 64-bit Android processor."); return; }
        worker.execute(() -> {
            try {
                File modelFile = resolveModel(model);
                if (modelFile == null || !modelFile.isFile() || modelFile.length() == 0) throw new IllegalStateException("Selected offline voice model is not installed.");
                TextToSpeech tts = getEngine(model, modelFile, voice, rate, delegate);
                TtsStream stream = tts.openStream(text, null, true);
                try {
                    WavData audio = collectStreamAsWav(stream);
                    if (audio.samples == 0) throw new IllegalStateException("Offline TTS returned empty audio.");
                    String encoded = Base64.encodeToString(audio.bytes, Base64.NO_WRAP);
                    call.resolve(new JSObject().put("audioDataUrl", "data:audio/wav;base64," + encoded).put("sampleRateHz", audio.sampleRateHz));
                } finally { stream.close(); }
            } catch (Exception e) { call.reject(e.getMessage() == null ? "Offline audio synthesis failed." : e.getMessage(), e); }
        });
    }

    @PluginMethod public void exportModel(PluginCall call) {
        String model = call.getString("modelId", "phonon");
        if (!"phonon".equals(model) && !"kokoro".equals(model) && !"pocket".equals(model)) { call.reject("Unknown offline TTS model."); return; }
        try {
            File source = resolveModel(model);
            if (source == null || !source.isFile() || source.length() == 0) throw new IllegalStateException("The selected model is not installed.");
            Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType("application/octet-stream");
            intent.putExtra(Intent.EXTRA_TITLE, source.getName());
            startActivityForResult(call, intent, "handleExportModel");
        } catch (Exception e) { call.reject(e.getMessage(), e); }
    }

    @ActivityCallback private void handleExportModel(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) { call.reject("Model export was cancelled."); return; }
        String model = call.getString("modelId", "phonon");
        try {
            File source = resolveModel(model);
            Uri uri = result.getData().getData();
            try (InputStream input = new FileInputStream(source); java.io.OutputStream output = getContext().getContentResolver().openOutputStream(uri)) {
                if (output == null) throw new IllegalStateException("Android could not open the selected export location.");
                byte[] buffer = new byte[65536]; int count;
                while ((count = input.read(buffer)) != -1) output.write(buffer, 0, count);
                output.flush();
            }
            call.resolve(new JSObject().put("exported", true).put("bytes", source.length()));
        } catch (Exception e) { call.reject("Could not export the model: " + e.getMessage(), e); }
    }

    @PluginMethod public void importModel(PluginCall call) {
        String model = call.getString("modelId", "kokoro");
        if (!"kokoro".equals(model) && !"pocket".equals(model)) { call.reject("Phonon is already bundled and cannot be replaced."); return; }
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("*/*");
        intent.putExtra(Intent.EXTRA_MIME_TYPES, new String[] { "application/octet-stream", "application/x-binary" });
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        startActivityForResult(call, intent, "handleImportModel");
    }

    @ActivityCallback private void handleImportModel(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) { call.reject("Model import was cancelled."); return; }
        String model = call.getString("modelId", "kokoro");
        Uri uri = result.getData().getData();
        downloadWorker.execute(() -> {
            File temp = new File(modelDir(), "import-" + System.currentTimeMillis() + ".litertlm");
            try {
                long max = "kokoro".equals(model) ? 400L * 1024L * 1024L : POCKET_MAX_BYTES;
                try (InputStream input = getContext().getContentResolver().openInputStream(uri); FileOutputStream output = new FileOutputStream(temp)) {
                    if (input == null) throw new IllegalStateException("Android could not read the selected model file.");
                    byte[] buffer = new byte[65536]; int count; long copied = 0;
                    while ((count = input.read(buffer)) != -1) { copied += count; if (copied > max) throw new IllegalArgumentException("The selected model file is too large."); output.write(buffer, 0, count); }
                    output.getFD().sync();
                }
                if ("kokoro".equals(model) && !KOKORO_SHA.equals(sha256(temp))) throw new IllegalStateException("This file is not the verified Kokoro model bundle.");
                validateModelFile(model, temp);
                File destination = "kokoro".equals(model) ? kokoroFile() : pocketFile();
                synchronized (engineLock) { if (engineKey.startsWith(model + "|")) closeEngine(); }
                replaceFile(temp, destination);
                if ("pocket".equals(model)) { writePocketDigest(destination); pocketVerifiedFingerprint = ""; pocketVerifiedValid = false; }
                call.resolve(new JSObject().put("imported", true).put("bytes", destination.length()).put("sha256", sha256(destination)));
            } catch (Exception e) { temp.delete(); call.reject("Could not import the model: " + e.getMessage(), e); }
        });
    }

    @PluginMethod public void stop(PluginCall call) {
        playbackGeneration++;
        TextToSpeech current = engine;
        if (current != null) try { current.cancel(); } catch (Exception ignored) {}
        AudioTrack currentTrack = track;
        if (currentTrack != null) try { currentTrack.pause(); currentTrack.flush(); } catch (Exception ignored) {}
        call.resolve(new JSObject().put("stopped", true));
    }


    private boolean hasSupportedAbi() {
        for (String abi : Build.SUPPORTED_64_BIT_ABIS) {
            if ("arm64-v8a".equals(abi) || "x86_64".equals(abi)) return true;
        }
        return false;
    }

    private boolean hasAsset(String name) {
        try { for (String item : getContext().getAssets().list("")) if (name.equals(item)) return true; } catch (Exception ignored) {}
        return false;
    }
    private File modelDir() { File dir = new File(getContext().getFilesDir(), "offline_tts"); dir.mkdirs(); return dir; }
    private File kokoroFile() { return new File(modelDir(), KOKORO); }
    private File pocketFile() { return new File(modelDir(), POCKET); }
    private File pocketDigestFile() { return new File(modelDir(), POCKET + ".sha256"); }
    private String readSmallTextFile(File file) throws Exception {
        try (InputStream input = new FileInputStream(file); ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[256]; int count;
            while ((count = input.read(buffer)) != -1) { if (output.size() + count > 4096) throw new IllegalStateException("PocketTTS digest file is invalid."); output.write(buffer, 0, count); }
            return new String(output.toByteArray(), java.nio.charset.StandardCharsets.UTF_8).trim();
        }
    }
    private void writePocketDigest(File modelFile) throws Exception {
        File destination = pocketDigestFile();
        File temporary = new File(modelDir(), POCKET + ".sha256.tmp");
        try (FileOutputStream output = new FileOutputStream(temporary)) {
            output.write(sha256(modelFile).getBytes(java.nio.charset.StandardCharsets.UTF_8));
            output.getFD().sync();
        }
        replaceFile(temporary, destination);
    }
    private boolean isPocketVoice(String voice) { return "alba".equals(voice) || "marius".equals(voice) || "javert".equals(voice) || "jean".equals(voice) || "fantine".equals(voice) || "cosette".equals(voice) || "eponine".equals(voice) || "azelma".equals(voice); }
    private String safeSha256(File file) { try { return sha256(file); } catch (Exception ignored) { return ""; } }
    private boolean isValidPocketFile(File file) {
        if (!file.isFile() || file.length() < POCKET_MIN_BYTES || file.length() > POCKET_MAX_BYTES) return false;
        try {
            File digest = pocketDigestFile();
            if (!digest.isFile()) return false;
            String fingerprint = file.length() + "|" + file.lastModified() + "|" + digest.length() + "|" + digest.lastModified();
            if (fingerprint.equals(pocketVerifiedFingerprint)) return pocketVerifiedValid;
            boolean valid = sha256(file).equalsIgnoreCase(readSmallTextFile(digest));
            pocketVerifiedValid = valid;
            pocketVerifiedFingerprint = fingerprint;
            return valid;
        } catch (Exception ignored) { return false; }
    }
    private boolean isInstalledModelValid(String model, File file) {
        if ("kokoro".equals(model)) return file.isFile() && KOKORO_SHA.equals(safeSha256(file));
        return "pocket".equals(model) && isValidPocketFile(file);
    }
    private void validateModelFile(String model, File file) throws Exception {
        if ("kokoro".equals(model)) { if (!KOKORO_SHA.equals(sha256(file))) throw new IllegalStateException("Kokoro checksum verification failed."); }
        else if ("pocket".equals(model)) { if (!isValidPocketFile(file)) throw new IllegalStateException("The selected file is not a valid PocketTTS English bundle size."); }
        else throw new IllegalArgumentException("Unsupported model type.");
        TextToSpeech candidate = createEngine(file, "kokoro".equals(model) ? "af_heart" : "alba", 1.0f, Delegate.CPU);
        try { if (candidate.listVoices() == null || candidate.listVoices().isEmpty()) throw new IllegalStateException("The selected file does not contain a compatible voice bundle."); }
        finally { try { candidate.close(); } catch (Exception ignored) {} }
    }

    private File resolveModel(String model) throws Exception {
        if ("kokoro".equals(model)) { File f = kokoroFile(); return f.isFile() && KOKORO_SHA.equals(safeSha256(f)) ? f : null; }
        if ("pocket".equals(model)) { File f = pocketFile(); return isValidPocketFile(f) ? f : null; }
        File phononCache = new File(getContext().getCacheDir(), "tts_models");
        phononCache.mkdirs();
        File dest = new File(phononCache, PHONON);
        long expected = -1;
        try (android.content.res.AssetFileDescriptor fd = getContext().getAssets().openFd(PHONON)) { expected = fd.getLength(); }
        if (dest.isFile() && dest.length() > 0 && (expected <= 0 || dest.length() == expected)) return dest;
        File tmp = new File(modelDir(), PHONON + ".tmp");
        try (InputStream in = getContext().getAssets().open(PHONON); FileOutputStream out = new FileOutputStream(tmp)) {
            byte[] buffer = new byte[65536]; int n;
            while ((n = in.read(buffer)) != -1) out.write(buffer, 0, n);
            out.getFD().sync();
        }
        if (!PHONON_SHA.equals(sha256(tmp))) { tmp.delete(); throw new IllegalStateException("Bundled Phonon checksum verification failed."); }
        replaceFile(tmp, dest);
        return dest;
    }

    private TextToSpeech getEngine(String model, File file, String voice, float rate, String delegateMode) {
        synchronized (engineLock) {
            String key = model + "|" + voice + "|" + rate + "|" + delegateMode;
            if (engine != null && key.equals(engineKey)) return engine;
            closeEngine();
            boolean gpu = "kokoro".equals(model) && !"cpu".equalsIgnoreCase(delegateMode);
            if (gpu) {
                try { engine = createEngine(file, voice, rate, Delegate.GPU); }
                catch (Exception ignored) { engine = createEngine(file, voice, rate, Delegate.CPU); }
            } else engine = createEngine(file, voice, rate, Delegate.CPU);
            engineKey = key;
            return engine;
        }
    }

    private TextToSpeech createEngine(File file, String voice, float rate, Delegate delegate) {
        BaseOptions base = BaseOptions.builder().setModelAssetPath(file.getAbsolutePath()).setDelegate(delegate).build();
        File cache = new File(getContext().getCacheDir(), "offline_tts");
        cache.mkdirs();
        TextToSpeechOptions options = new TextToSpeechOptions(base, voice, null, rate, 64, cache.getAbsolutePath());
        return TextToSpeech.create(options);
    }
    private void closeEngine() {
        if (engine != null) try { engine.close(); } catch (Exception ignored) {}
        engine = null; engineKey = "";
    }

    private static final class StreamPacket {
        final AudioChunk chunk; final Exception error; final boolean finished;
        StreamPacket(AudioChunk chunk, Exception error, boolean finished) { this.chunk = chunk; this.error = error; this.finished = finished; }
    }

    private boolean queuePacketWhileActive(BlockingQueue<StreamPacket> queue, StreamPacket packet, int requestGeneration) throws InterruptedException {
        while (requestGeneration == playbackGeneration) {
            if (queue.offer(packet, 100, TimeUnit.MILLISECONDS)) return true;
        }
        return false;
    }

    private void playStream(TtsStream stream, int requestGeneration) throws Exception {
        final BlockingQueue<StreamPacket> queue = new ArrayBlockingQueue<>(8);
        Thread producer = new Thread(() -> {
            try {
                while (requestGeneration == playbackGeneration) {
                    AudioChunk chunk = stream.readNext();
                    if (chunk == null) break;
                    if (!queuePacketWhileActive(queue, new StreamPacket(chunk, null, false), requestGeneration)) return;
                }
                queuePacketWhileActive(queue, new StreamPacket(null, null, true), requestGeneration);
            } catch (Exception error) {
                try { queuePacketWhileActive(queue, new StreamPacket(null, error, true), requestGeneration); } catch (InterruptedException ignored) { Thread.currentThread().interrupt(); }
            }
        }, "SpeakCoach-TTS-producer");
        producer.setDaemon(true);
        producer.start();

        AudioTrack output = null;
        int sampleRate = 0;
        boolean receivedAudio = false;
        int previousUnderruns = 0;
        try {
            // Prime the queue with up to two chunks before opening playback. A bounded
            // producer/consumer pipeline then lets inference run while AudioTrack drains.
            List<StreamPacket> primed = new ArrayList<>();
            while (primed.size() < 2 && requestGeneration == playbackGeneration) {
                StreamPacket packet = queue.poll(15, TimeUnit.SECONDS);
                if (packet == null) throw new IllegalStateException("Offline TTS did not produce audio in time.");
                if (packet.error != null) throw packet.error;
                if (packet.finished) break;
                if (packet.chunk != null) primed.add(packet);
            }
            if (primed.isEmpty() && requestGeneration == playbackGeneration) throw new IllegalStateException("Offline TTS returned empty audio.");
            for (StreamPacket packet : primed) {
                AudioChunk chunk = packet.chunk;
                float[] samples = chunk.getSamples();
                if (samples == null || samples.length == 0) continue;
                if (output == null) {
                    sampleRate = chunk.getSampleRateHz();
                    int min = AudioTrack.getMinBufferSize(sampleRate, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_FLOAT);
                    if (min <= 0) throw new IllegalStateException("Android audio output is unavailable.");
                    output = new AudioTrack.Builder()
                            .setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
                            .setAudioFormat(new AudioFormat.Builder().setEncoding(AudioFormat.ENCODING_PCM_FLOAT).setSampleRate(sampleRate).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
                            .setBufferSizeInBytes(Math.max(min * 2, sampleRate * 8))
                            .setTransferMode(AudioTrack.MODE_STREAM)
                            .build();
                    if (output.getState() != AudioTrack.STATE_INITIALIZED) throw new IllegalStateException("Could not initialize Android audio playback.");
                    track = output;
                    output.play();
                    notifyListeners("playbackStarted", new JSObject());
                } else if (sampleRate != chunk.getSampleRateHz()) throw new IllegalStateException("Offline TTS changed its sample rate during playback.");
                receivedAudio = true;
                writeAudioChunk(output, samples, requestGeneration);
            }
            while (requestGeneration == playbackGeneration) {
                StreamPacket packet = queue.poll(15, TimeUnit.SECONDS);
                if (packet == null) throw new IllegalStateException("Offline TTS audio stream stalled while playing.");
                if (packet.error != null) throw packet.error;
                if (packet.finished) break;
                AudioChunk chunk = packet.chunk;
                if (chunk == null) continue;
                if (sampleRate != chunk.getSampleRateHz()) throw new IllegalStateException("Offline TTS changed its sample rate during playback.");
                float[] samples = chunk.getSamples();
                if (samples == null || samples.length == 0) continue;
                receivedAudio = true;
                writeAudioChunk(output, samples, requestGeneration);
                if (Build.VERSION.SDK_INT >= 24 && output != null) {
                    int underruns = output.getUnderrunCount();
                    if (underruns > previousUnderruns) {
                        previousUnderruns = underruns;
                        JSObject diagnostic = new JSObject();
                        diagnostic.put("count", underruns);
                        notifyListeners("playbackUnderrun", diagnostic);
                    }
                }
            }
            if (!receivedAudio && requestGeneration == playbackGeneration) throw new IllegalStateException("Offline TTS returned empty audio.");
            if (output != null && requestGeneration == playbackGeneration) output.stop();
        } finally {
            if (requestGeneration != playbackGeneration) producer.interrupt();
            try { producer.join(500); } catch (InterruptedException ignored) { Thread.currentThread().interrupt(); }
            track = null;
            if (output != null) try { output.release(); } catch (Exception ignored) {}
        }
    }

    private void writeAudioChunk(AudioTrack output, float[] samples, int requestGeneration) throws Exception {
        int offset = 0;
        while (offset < samples.length && requestGeneration == playbackGeneration) {
            int written = output.write(samples, offset, Math.min(4096, samples.length - offset), AudioTrack.WRITE_BLOCKING);
            if (written < 0) throw new IllegalStateException("Android audio playback failed (" + written + ").");
            if (written > 0) offset += written;
        }
    }

    private static final class WavData {
        final byte[] bytes; final int sampleRateHz; final int samples;
        WavData(byte[] bytes, int sampleRateHz, int samples) { this.bytes = bytes; this.sampleRateHz = sampleRateHz; this.samples = samples; }
    }

    private WavData collectStreamAsWav(TtsStream stream) throws Exception {
        ByteArrayOutputStream pcm = new ByteArrayOutputStream();
        int sampleRate = 0;
        int sampleCount = 0;
        AudioChunk chunk;
        while ((chunk = stream.readNext()) != null) {
            float[] samples = chunk.getSamples();
            if (samples == null || samples.length == 0) continue;
            if (sampleRate == 0) sampleRate = chunk.getSampleRateHz();
            if (sampleRate != chunk.getSampleRateHz()) throw new IllegalStateException("Offline TTS changed its sample rate during synthesis.");
            ByteBuffer buffer = ByteBuffer.allocate(samples.length * 2).order(ByteOrder.LITTLE_ENDIAN);
            for (float sample : samples) {
                float clamped = Math.max(-1.0f, Math.min(1.0f, sample));
                buffer.putShort((short)Math.round(clamped * (clamped < 0 ? 32768.0f : 32767.0f)));
            }
            pcm.write(buffer.array());
            sampleCount += samples.length;
            if (sampleCount > 24_000 * 90) throw new IllegalStateException("The generated audio is longer than the 90-second safety limit.");
        }
        if (sampleRate <= 0 || sampleCount == 0) return new WavData(new byte[0], 0, 0);
        byte[] raw = pcm.toByteArray();
        ByteBuffer header = ByteBuffer.allocate(44).order(ByteOrder.LITTLE_ENDIAN);
        header.put(new byte[] {'R','I','F','F'}).putInt(36 + raw.length);
        header.put(new byte[] {'W','A','V','E','f','m','t',' '}).putInt(16).putShort((short)1);
        header.putShort((short)1).putInt(sampleRate).putInt(sampleRate * 2).putShort((short)2).putShort((short)16);
        header.put(new byte[] {'d','a','t','a'}).putInt(raw.length);
        ByteArrayOutputStream wav = new ByteArrayOutputStream(44 + raw.length);
        wav.write(header.array()); wav.write(raw);
        return new WavData(wav.toByteArray(), sampleRate, sampleCount);
    }

    private void replaceFile(File source, File destination) throws Exception {
        if (destination.exists() && !destination.delete()) throw new IllegalStateException("Could not replace the previous model file.");
        if (source.renameTo(destination)) return;
        try (InputStream input = new java.io.FileInputStream(source); FileOutputStream output = new FileOutputStream(destination)) {
            byte[] buffer = new byte[65536];
            int read;
            while ((read = input.read(buffer)) != -1) output.write(buffer, 0, read);
            output.getFD().sync();
        }
        source.delete();
    }

    private String sha256(File file) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        try (InputStream in = new java.io.FileInputStream(file)) {
            byte[] buffer = new byte[65536]; int n;
            while ((n = in.read(buffer)) != -1) digest.update(buffer, 0, n);
        }
        StringBuilder value = new StringBuilder();
        for (byte b : digest.digest()) value.append(String.format("%02x", b & 255));
        return value.toString();
    }

    @Override protected void handleOnDestroy() {
        playbackGeneration++;
        synchronized (engineLock) { closeEngine(); }
        worker.shutdownNow();
        downloadWorker.shutdownNow();
        super.handleOnDestroy();
    }
}
