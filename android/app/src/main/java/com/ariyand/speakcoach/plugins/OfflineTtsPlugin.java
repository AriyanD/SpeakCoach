package com.ariyand.speakcoach.plugins;

import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioTrack;
import android.media.PlaybackParams;
import android.os.Build;
import android.os.StatFs;
import android.os.SystemClock;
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
import java.util.Arrays;
import java.util.List;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.PriorityBlockingQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "OfflineTts")
public class OfflineTtsPlugin extends Plugin {
    private static final String PHONON = "phonon_int8.litertlm";
    private static final String KOKORO = "kokoro_int8_fp16.litertlm";
    private static final String POCKET = "pocket_tts_en_int8.litertlm";
    private static final String KOKORO_URL = "https://huggingface.co/litert-community/Kokoro-82M/resolve/bf1c2405642aa310bd210205c22d3ae1abc253fb/kokoro_int8_fp16.litertlm";
    private static final String KOKORO_SHA = "e7b931ee5d4b7104012a838c9eee240d19ea69cb3ca269041a3274f83dbb7fa1";
    private static final String PHONON_SHA = "b33a9a0d65acec36762db38a2bff6d899f4aab34b196bb56d89fab5665eabebe";
    private static final String PHONON_URL = "https://huggingface.co/litert-community/phonon-31m-en/resolve/63a6170895a34600560f80dce4c70f7c90e32956/phonon_int8.litertlm";
    private static final long PHONON_MIN_BYTES = 80L * 1024L * 1024L;
    private static final long PHONON_MAX_BYTES = 100L * 1024L * 1024L;
    private static final String POCKET_URL = "https://huggingface.co/litert-community/pocket-tts/resolve/bca93d6756489f9403f94d66826cfa65f80023a1/pocket_tts_en_int8.litertlm";
    private static final long POCKET_MIN_BYTES = 120L * 1024L * 1024L;
    private static final long POCKET_MAX_BYTES = 200L * 1024L * 1024L;
    private static final int PRIORITY_PLAYBACK = 10, PRIORITY_MAINTENANCE = 5, PRIORITY_SYNTHESIS = 0;
    private static final AtomicLong TASK_SEQUENCE = new AtomicLong();
    private final AtomicInteger pendingPlaybackRequests = new AtomicInteger(0);
    private final ExecutorService worker = new ThreadPoolExecutor(
            1, 1, 0L, TimeUnit.MILLISECONDS, new PriorityBlockingQueue<Runnable>());

    private static final class PriorityTask implements Runnable, Comparable<PriorityTask> {
        private final int priority;
        private final long sequence = TASK_SEQUENCE.incrementAndGet();
        private final Runnable delegate;
        PriorityTask(int priority, Runnable delegate) { this.priority = priority; this.delegate = delegate; }
        @Override public void run() { delegate.run(); }
        @Override public int compareTo(PriorityTask other) {
            int byPriority = Integer.compare(other.priority, priority);
            return byPriority != 0 ? byPriority : Long.compare(sequence, other.sequence);
        }
    }

    private static final class SynthesisPreemptedException extends RuntimeException {
        SynthesisPreemptedException() { super("Offline audio synthesis was paused so playback can start."); }
    }
    private final ExecutorService statusWorker = Executors.newSingleThreadExecutor();
    private final ExecutorService downloadWorker = Executors.newSingleThreadExecutor();
    private final Object engineLock = new Object();
    private final AtomicInteger pendingSynthesisRequests = new AtomicInteger(0);
    private final AtomicBoolean downloadCancelRequested = new AtomicBoolean(false);
    private final AtomicBoolean downloadRunning = new AtomicBoolean(false);
    private volatile HttpURLConnection activeDownloadConnection;
    private static final class DownloadCancelledException extends RuntimeException {
        DownloadCancelledException() { super("Download cancelled."); }
    }
    private volatile TextToSpeech engine;
    private volatile AudioTrack track;
    private volatile int playbackGeneration = 0;
    private String engineKey = "";
    private volatile String pocketVerifiedFingerprint = "";
    private volatile boolean pocketVerifiedValid = false;

    @PluginMethod public void getStatus(PluginCall call) {
        statusWorker.execute(() -> {
            JSObject out = new JSObject();
            boolean supported = Build.VERSION.SDK_INT >= 28 && hasSupportedAbi();
            migrateLegacyPhononIfPresent();
            File phonon = phononFile();
            File kokoro = kokoroFile();
            File pocket = pocketFile();
            out.put("supported", supported);
            out.put("androidApi", Build.VERSION.SDK_INT);
            out.put("phononInstalled", supported && isInstalledModelValid("phonon", phonon));
            out.put("kokoroInstalled", supported && isInstalledModelValid("kokoro", kokoro));
            out.put("pocketInstalled", supported && isInstalledModelValid("pocket", pocket));
            out.put("phononBytes", phonon.isFile() ? phonon.length() : 0);
            out.put("kokoroBytes", kokoro.isFile() ? kokoro.length() : 0);
            out.put("pocketBytes", pocket.isFile() ? pocket.length() : 0);
            call.resolve(out);
        });
    }

    @PluginMethod public void downloadModel(PluginCall call) {
        String model = call.getString("modelId", "kokoro");
        if (!isKnownModel(model)) { call.reject("Unknown offline TTS model."); return; }
        if (Build.VERSION.SDK_INT < 28 || !hasSupportedAbi()) { call.reject("Offline neural TTS requires Android 9.0+ (API 28) and a supported 64-bit Android processor."); return; }
        if (pendingSynthesisRequests.get() > 0) { call.reject("Wait until sentence-audio preparation finishes before downloading or replacing an offline model."); return; }
        if (!downloadRunning.compareAndSet(false, true)) { call.reject("Another model download is already running."); return; }
        downloadCancelRequested.set(false);
        downloadWorker.execute(() -> {
            File dest = modelFile(model);
            File tmp = new File(dest.getParentFile(), model + "-download.litertlm");
            HttpURLConnection connection = null;
            try {
                dest.getParentFile().mkdirs();
                if (isInstalledModelValid(model, dest)) {
                    call.resolve(new JSObject().put("installed", true).put("bytes", dest.length())); return;
                }
                if (dest.exists() && !dest.delete()) throw new IllegalStateException("Could not replace the previous incomplete model file.");
                long minimumFree = "kokoro".equals(model) ? 330L * 1024L * 1024L : "phonon".equals(model) ? 100L * 1024L * 1024L : 190L * 1024L * 1024L;
                long freeBytes = new StatFs(getContext().getFilesDir().getAbsolutePath()).getAvailableBytes();
                if (freeBytes < minimumFree) {
                    String required = "kokoro".equals(model) ? "330 MB" : "phonon".equals(model) ? "100 MB" : "190 MB";
                    throw new IllegalStateException(model + " needs about " + required + " of free app storage. Free up space and try again.");
                }
                tmp.delete();
                String source = "kokoro".equals(model) ? KOKORO_URL : "phonon".equals(model) ? PHONON_URL : POCKET_URL;
                connection = (HttpURLConnection) new URL(source).openConnection();
                activeDownloadConnection = connection;
                connection.setInstanceFollowRedirects(true);
                connection.setConnectTimeout(20000);
                connection.setReadTimeout(180000);
                connection.setRequestProperty("User-Agent", "SpeakCoach-Offline-TTS");
                int httpStatus = connection.getResponseCode();
                if (httpStatus < 200 || httpStatus >= 300) throw new IllegalStateException(model + " download failed (HTTP " + httpStatus + ").");
                long total = connection.getContentLengthLong(), downloaded = 0;
                if ("pocket".equals(model) && total > 0 && (total < POCKET_MIN_BYTES || total > POCKET_MAX_BYTES)) {
                    throw new IllegalStateException("The PocketTTS server returned an unexpected model size. The file was not installed.");
                }
                byte[] buffer = new byte[65536];
                try (InputStream in = connection.getInputStream(); FileOutputStream out = new FileOutputStream(tmp)) {
                    int n;
                    while ((n = in.read(buffer)) != -1) {
                        if (downloadCancelRequested.get()) throw new DownloadCancelledException();
                        out.write(buffer, 0, n); downloaded += n;
                        JSObject progress = new JSObject();
                        progress.put("modelId", model); progress.put("downloadedBytes", downloaded);
                        progress.put("totalBytes", total); progress.put("progress", total > 0 ? (int)(downloaded * 100 / total) : -1);
                        notifyListeners("downloadProgress", progress);
                    }
                    out.getFD().sync();
                }
                if (downloadCancelRequested.get()) throw new DownloadCancelledException();
                if (total > 0 && downloaded != total) throw new IllegalStateException("The model download ended before all expected bytes arrived.");
                if ("kokoro".equals(model) && !KOKORO_SHA.equals(sha256(tmp))) throw new IllegalStateException("Kokoro checksum verification failed; the downloaded file was discarded.");
                if ("phonon".equals(model) && !PHONON_SHA.equals(sha256(tmp))) throw new IllegalStateException("Phonon checksum verification failed; the downloaded file was discarded.");
                validateModelFile(model, tmp);
                synchronized (engineLock) {
                    if (engineKey.startsWith(model + "|")) closeEngine();
                    replaceFile(tmp, dest);
                }
                if ("pocket".equals(model)) { writePocketDigest(dest); pocketVerifiedFingerprint = ""; pocketVerifiedValid = false; }
                markModelVerified(model, dest);
                call.resolve(new JSObject().put("installed", true).put("bytes", dest.length()).put("sha256", sha256(dest)));
            } catch (Exception e) {
                tmp.delete();
                if (downloadCancelRequested.get() || e instanceof DownloadCancelledException) call.reject("Download cancelled.", "CANCELLED");
                else call.reject(e.getMessage() == null ? model + " download failed." : e.getMessage(), e);
            } finally {
                activeDownloadConnection = null;
                if (connection != null) connection.disconnect();
                downloadRunning.set(false);
            }
        });
    }

    @PluginMethod public void cancelDownload(PluginCall call) {
        boolean running = downloadRunning.get();
        downloadCancelRequested.set(true);
        HttpURLConnection connection = activeDownloadConnection;
        if (connection != null) try { connection.disconnect(); } catch (Exception ignored) {}
        call.resolve(new JSObject().put("cancelled", running));
    }

    @PluginMethod public void deleteModel(PluginCall call) {
        String model = call.getString("modelId", "");
        if (!isKnownModel(model)) { call.reject("Unknown offline TTS model."); return; }
        if (pendingSynthesisRequests.get() > 0) { call.reject("Wait until sentence-audio preparation finishes before removing an offline model."); return; }
        worker.execute(new PriorityTask(PRIORITY_MAINTENANCE, () -> {
            File file = modelFile(model);
            synchronized (engineLock) {
                if (engineKey.startsWith(model + "|")) closeEngine();
                if (file.exists() && !file.delete()) { call.reject("Android could not remove the downloaded model."); return; }
            }
            if ("pocket".equals(model)) { pocketDigestFile().delete(); pocketVerifiedFingerprint = ""; pocketVerifiedValid = false; }
            clearModelVerification(model);
            call.resolve(new JSObject().put("deleted", true));
        }));
    }

    @PluginMethod public void speak(PluginCall call) {
        String text = call.getString("text", "").trim();
        String model = call.getString("modelId", "phonon");
        String voice = call.getString("voiceId", "freya");
        float rate = (float)Math.max(0.65, Math.min(1.5, call.getDouble("rate", 1.0)));
        String delegate = call.getString("delegate", "auto");
        String locale = call.getString("locale", "en-US");
        if (text.isEmpty()) { call.reject("Text is empty."); return; }
        if (Build.VERSION.SDK_INT < 28 || !hasSupportedAbi()) { call.reject("Offline neural TTS requires Android 9.0+ (API 28) and a supported 64-bit Android processor."); return; }
        if (!isKnownModel(model)) { call.reject("Unknown offline TTS model."); return; }
        if ("pocket".equals(model) && !isPocketVoice(voice)) { call.reject("The selected voice is not included in PocketTTS English."); return; }
        final int requestGeneration = ++playbackGeneration;
        TextToSpeech previousEngine = engine;
        // A queued set-audio synthesis shares this engine and must not be cancelled
        // when the user starts playing the first clip. Playback is stopped by its
        // generation token and AudioTrack flush; synthesis is allowed to finish.
        // Do not call TextToSpeech.cancel() from another thread: it races with readNext().
        // Generation + AudioTrack flush are sufficient to stop the active playback.
        AudioTrack previousTrack = track;
        if (previousTrack != null) try { previousTrack.pause(); previousTrack.flush(); } catch (Exception ignored) {}
                pendingPlaybackRequests.incrementAndGet();
        worker.execute(new PriorityTask(PRIORITY_PLAYBACK, () -> {
            pendingPlaybackRequests.decrementAndGet();
            if (requestGeneration != playbackGeneration) {
                call.resolve(new JSObject().put("cancelled", true));
                return;
            }
            try {
                synchronized (engineLock) {
                File modelFile = resolveModel(model);
                if (requestGeneration != playbackGeneration) { call.resolve(new JSObject().put("cancelled", true)); return; }
                if (modelFile == null || !modelFile.isFile() || modelFile.length() == 0) throw new IllegalStateException("Selected offline voice model is not installed.");
                TextToSpeech tts = getEngine(model, modelFile, voice, locale, rate, delegate);
                if (requestGeneration != playbackGeneration) { call.resolve(new JSObject().put("cancelled", true)); return; }
                TtsStream stream = tts.openStream(text, null, true);
                try {
                    playStream(stream, requestGeneration, rate);
                } finally {
                    stream.close();
                }
                call.resolve(new JSObject().put("cancelled", requestGeneration != playbackGeneration)
                        .put("modelId", model).put("voiceId", voice));
                }
            } catch (Exception e) {
                if (requestGeneration != playbackGeneration) {
                    call.resolve(new JSObject().put("cancelled", true));
                } else {
                    // A failed inference/playback can leave a model engine in a bad state.
                    // Drop only the matching engine so the next attempt can initialize it cleanly.
                    synchronized (engineLock) {
                        if (engineKey.startsWith(model + "|")) closeEngine();
                    }
                    call.reject(e.getMessage() == null ? "Offline TTS failed." : e.getMessage(), e);
                }
            }
        }));
    }

    @PluginMethod public void synthesize(PluginCall call) {
        String text = call.getString("text", "").trim();
        String model = call.getString("modelId", "phonon");
        String voice = call.getString("voiceId", "freya");
        float rate = (float)Math.max(0.65, Math.min(1.5, call.getDouble("rate", 1.0)));
        String delegate = call.getString("delegate", "auto");
        String locale = call.getString("locale", "en-US");
        final boolean foreground = "foreground".equals(call.getString("priority", "background"));
        if (text.isEmpty()) { call.reject("Text is empty."); return; }
        if (!isKnownModel(model)) { call.reject("Unknown offline TTS model."); return; }
        if (Build.VERSION.SDK_INT < 28 || !hasSupportedAbi()) { call.reject("Offline neural TTS requires Android 9.0+ (API 28) and a supported 64-bit Android processor."); return; }
        pendingSynthesisRequests.incrementAndGet();
        if (foreground) pendingPlaybackRequests.incrementAndGet();
        worker.execute(new PriorityTask(foreground ? PRIORITY_PLAYBACK : PRIORITY_SYNTHESIS, () -> {
            if (foreground) pendingPlaybackRequests.decrementAndGet();
            try {
                synchronized (engineLock) {
                    File modelFile = resolveModel(model);
                    if (modelFile == null || !modelFile.isFile() || modelFile.length() == 0) throw new IllegalStateException("Selected offline voice model is not installed.");
                    TextToSpeech tts = getEngine(model, modelFile, voice, locale, 1.0f, delegate);
                    TtsStream stream = tts.openStream(text, null, true);
                    try {
                        WavData audio = collectStreamAsWav(stream, !foreground);
                        if (audio.samples == 0) throw new IllegalStateException("Offline TTS returned empty audio.");
                        String encoded = Base64.encodeToString(audio.bytes, Base64.NO_WRAP);
                        call.resolve(new JSObject().put("audioDataUrl", "data:audio/wav;base64," + encoded).put("sampleRateHz", audio.sampleRateHz));
                    } finally { stream.close(); }
                }
            } catch (SynthesisPreemptedException e) {
                call.reject(e.getMessage(), "PREEMPTED");
            } catch (Exception e) {
                synchronized (engineLock) {
                    if (engineKey.startsWith(model + "|")) closeEngine();
                }
                call.reject(e.getMessage() == null ? "Offline audio synthesis failed." : e.getMessage());
            } finally {
                pendingSynthesisRequests.decrementAndGet();
            }
        }));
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
        if (!isKnownModel(model)) { call.reject("Unknown offline TTS model."); return; }
        if (pendingSynthesisRequests.get() > 0) { call.reject("Wait until sentence-audio preparation finishes before importing an offline model."); return; }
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
        if (pendingSynthesisRequests.get() > 0) { call.reject("Wait until sentence-audio preparation finishes before importing an offline model."); return; }
        Uri uri = result.getData().getData();
        downloadWorker.execute(() -> {
            File temp = new File(modelDir(), "import-" + model + "-" + System.currentTimeMillis() + ".litertlm");
            try {
                long max = "kokoro".equals(model) ? 400L * 1024L * 1024L : "phonon".equals(model) ? PHONON_MAX_BYTES : POCKET_MAX_BYTES;
                try (InputStream input = getContext().getContentResolver().openInputStream(uri); FileOutputStream output = new FileOutputStream(temp)) {
                    if (input == null) throw new IllegalStateException("Android could not read the selected model file.");
                    byte[] buffer = new byte[65536]; int count; long copied = 0;
                    while ((count = input.read(buffer)) != -1) { copied += count; if (copied > max) throw new IllegalArgumentException("The selected model file is too large."); output.write(buffer, 0, count); }
                    output.getFD().sync();
                }
                if ("kokoro".equals(model) && !KOKORO_SHA.equals(sha256(temp))) throw new IllegalStateException("This file is not the verified Kokoro model bundle.");
                if ("phonon".equals(model) && !PHONON_SHA.equals(sha256(temp))) throw new IllegalStateException("This file is not the verified Phonon English model bundle.");
                validateModelFile(model, temp);
                File destination = modelFile(model);
                synchronized (engineLock) {
                    if (engineKey.startsWith(model + "|")) closeEngine();
                    replaceFile(temp, destination);
                }
                if ("pocket".equals(model)) { writePocketDigest(destination); pocketVerifiedFingerprint = ""; pocketVerifiedValid = false; }
                markModelVerified(model, destination);
                call.resolve(new JSObject().put("imported", true).put("bytes", destination.length()).put("sha256", sha256(destination)));
            } catch (Exception e) { temp.delete(); call.reject("Could not import the model: " + e.getMessage(), e); }
        });
    }

    @PluginMethod public void stop(PluginCall call) {
        playbackGeneration++;
        // Do not cancel the shared MediaPipe engine while native inference may be in readNext().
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

    private boolean isKnownModel(String model) { return "phonon".equals(model) || "kokoro".equals(model) || "pocket".equals(model); }
    private void migrateLegacyPhononIfPresent() {
        File destination = phononFile();
        if (destination.isFile()) return;
        File legacy = new File(new File(getContext().getCacheDir(), "tts_models"), PHONON);
        if (!legacy.isFile() || !PHONON_SHA.equals(safeSha256(legacy))) return;
        File temporary = new File(modelDir(), "phonon-migrated.litertlm");
        try (InputStream input = new FileInputStream(legacy); FileOutputStream output = new FileOutputStream(temporary)) {
            byte[] buffer = new byte[65536]; int count;
            while ((count = input.read(buffer)) != -1) output.write(buffer, 0, count);
            output.getFD().sync();
            if (!PHONON_SHA.equals(sha256(temporary))) { temporary.delete(); return; }
            replaceFile(temporary, destination);
        } catch (Exception ignored) { temporary.delete(); }
    }
    private File modelDir() { File dir = new File(getContext().getFilesDir(), "offline_tts"); dir.mkdirs(); return dir; }
    private File phononFile() { return new File(modelDir(), PHONON); }
    private File kokoroFile() { return new File(modelDir(), KOKORO); }
    private File pocketFile() { return new File(modelDir(), POCKET); }
    private File modelFile(String model) {
        if ("phonon".equals(model)) return phononFile();
        if ("kokoro".equals(model)) return kokoroFile();
        if ("pocket".equals(model)) return pocketFile();
        throw new IllegalArgumentException("Unknown offline TTS model.");
    }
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
    private boolean isPocketFileSizeValid(File file) {
        return file.isFile() && file.length() >= POCKET_MIN_BYTES && file.length() <= POCKET_MAX_BYTES;
    }
    private boolean isValidPocketFile(File file) {
        if (!isPocketFileSizeValid(file)) return false;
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
    private android.content.SharedPreferences verificationPrefs() {
        return getContext().getSharedPreferences("offline_tts_verified", android.content.Context.MODE_PRIVATE);
    }
    private String modelFingerprint(File file) { return file.length() + "|" + file.lastModified(); }
    private void markModelVerified(String model, File file) {
        verificationPrefs().edit().putString(model, modelFingerprint(file)).apply();
    }
    private void clearModelVerification(String model) { verificationPrefs().edit().remove(model).apply(); }
    private boolean isInstalledModelValid(String model, File file) {
        if (!file.isFile()) return false;
        String fingerprint = modelFingerprint(file);
        if (fingerprint.equals(verificationPrefs().getString(model, null))) return true;
        boolean valid;
        if ("phonon".equals(model)) valid = PHONON_SHA.equals(safeSha256(file));
        else if ("kokoro".equals(model)) valid = KOKORO_SHA.equals(safeSha256(file));
        else valid = "pocket".equals(model) && isValidPocketFile(file);
        if (valid) markModelVerified(model, file); else clearModelVerification(model);
        return valid;
    }
    private void validateModelFile(String model, File file) throws Exception {
        if ("phonon".equals(model)) {
            if (file.length() < PHONON_MIN_BYTES || file.length() > PHONON_MAX_BYTES || !PHONON_SHA.equals(sha256(file))) throw new IllegalStateException("This is not the verified Phonon English model bundle.");
        } else if ("kokoro".equals(model)) {
            if (!KOKORO_SHA.equals(sha256(file))) throw new IllegalStateException("Kokoro checksum verification failed.");
        } else if ("pocket".equals(model)) {
            if (!isPocketFileSizeValid(file)) throw new IllegalStateException("This is not a valid PocketTTS English model size.");
        } else throw new IllegalArgumentException("Unsupported model type.");
        String voice = "phonon".equals(model) ? "freya" : "kokoro".equals(model) ? "af_heart" : "alba";
        TextToSpeech candidate = createEngine(file, voice, "en-US", 1.0f, Delegate.CPU);
        try { if (candidate.listVoices() == null || candidate.listVoices().isEmpty()) throw new IllegalStateException("The selected file does not contain a compatible voice bundle."); }
        finally { try { candidate.close(); } catch (Exception ignored) {} }
    }

    private File resolveModel(String model) throws Exception {
        File file = modelFile(model);
        return isInstalledModelValid(model, file) ? file : null;
    }

    private TextToSpeech getEngine(String model, File file, String voice, String locale, float rate, String delegateMode) {
        synchronized (engineLock) {
            // Playback speed is handled by AudioTrack; don't reload the model when rate changes.
            String key = model + "|" + voice + "|" + locale + "|" + delegateMode;
            if (engine != null && key.equals(engineKey)) return engine;
            closeEngine();
            boolean gpu = "kokoro".equals(model) && "gpu".equalsIgnoreCase(delegateMode);
            if (gpu) {
                try { engine = createEngine(file, voice, locale, 1.0f, Delegate.GPU); }
                catch (Exception ignored) { engine = createEngine(file, voice, locale, 1.0f, Delegate.CPU); }
            } else engine = createEngine(file, voice, locale, 1.0f, Delegate.CPU);
            engineKey = key;
            return engine;
        }
    }

    private TextToSpeech createEngine(File file, String voice, String locale, float rate, Delegate delegate) {
        BaseOptions base = BaseOptions.builder().setModelAssetPath(file.getAbsolutePath()).setDelegate(delegate).build();
        File cache = new File(getContext().getCacheDir(), "offline_tts");
        cache.mkdirs();
        TextToSpeechOptions options = new TextToSpeechOptions(base, voice, locale, rate, 64, cache.getAbsolutePath());
        return TextToSpeech.create(options);
    }
    private void closeEngine() {
        if (engine != null) try { engine.close(); } catch (Exception ignored) {}
        engine = null; engineKey = "";
    }

    private static final class StreamPacket {
        final float[] samples; final int sampleRateHz; final Exception error; final boolean finished;
        StreamPacket(float[] samples, int sampleRateHz, Exception error, boolean finished) {
            this.samples = samples; this.sampleRateHz = sampleRateHz; this.error = error; this.finished = finished;
        }
    }

    private boolean queuePacketWhileActive(BlockingQueue<StreamPacket> queue, StreamPacket packet,
            int requestGeneration, AtomicBoolean producerStopRequested) throws InterruptedException {
        while (requestGeneration == playbackGeneration && !producerStopRequested.get()) {
            if (queue.offer(packet, 100, TimeUnit.MILLISECONDS)) return true;
        }
        return false;
    }

    private void playStream(TtsStream stream, int requestGeneration, float playbackRate) throws Exception {
        final BlockingQueue<StreamPacket> queue = new ArrayBlockingQueue<>(128);
        final AtomicBoolean producerStopRequested = new AtomicBoolean(false);
        final long startedAt = SystemClock.elapsedRealtime();
        Thread producer = new Thread(() -> {
            try {
                while (requestGeneration == playbackGeneration && !producerStopRequested.get()) {
                    AudioChunk chunk = stream.readNext();
                    if (chunk == null) break;
                    float[] sourceSamples = chunk.getSamples();
                    if (sourceSamples == null || sourceSamples.length == 0) continue;
                    float[] stableSamples = Arrays.copyOf(sourceSamples, sourceSamples.length);
                    if (!queuePacketWhileActive(queue,
                            new StreamPacket(stableSamples, chunk.getSampleRateHz(), null, false),
                            requestGeneration, producerStopRequested)) return;
                }
                if (!producerStopRequested.get()) {
                    queuePacketWhileActive(queue, new StreamPacket(null, 0, null, true),
                            requestGeneration, producerStopRequested);
                }
            } catch (Exception error) {
                if (!producerStopRequested.get()) {
                    try {
                        queuePacketWhileActive(queue, new StreamPacket(null, 0, error, true),
                                requestGeneration, producerStopRequested);
                    } catch (InterruptedException ignored) {
                        Thread.currentThread().interrupt();
                    }
                }
            }
        }, "SpeakCoach-TTS-producer");
        producer.setDaemon(true);
        producer.start();

        AudioTrack output = null;
        int sampleRate = 0;
        long framesWritten = 0;
        boolean finished = false;
        boolean decided = false;
        try {
            // Prime at least ~800 ms. If synthesis is slower than playback, buffer
            // the complete utterance before starting so a mid-range phone cannot stutter.
            List<float[]> backlog = new ArrayList<>();
            long backlogSamples = 0;
            while (!finished && requestGeneration == playbackGeneration) {
                StreamPacket packet = queue.poll(20, TimeUnit.SECONDS);
                if (packet == null) throw new IllegalStateException("Offline TTS did not produce audio in time.");
                if (packet.error != null) throw packet.error;
                if (packet.finished) { finished = true; break; }
                if (packet.samples == null || packet.samples.length == 0) continue;
                if (sampleRate == 0) sampleRate = packet.sampleRateHz;
                else if (sampleRate != packet.sampleRateHz) throw new IllegalStateException("Offline TTS changed its sample rate.");
                backlog.add(packet.samples);
                backlogSamples += packet.samples.length;
                if (!decided) {
                    double audioMs = backlogSamples * 1000.0 / sampleRate;
                    if (audioMs >= 800.0) {
                        decided = true;
                        double rtf = (SystemClock.elapsedRealtime() - startedAt) / audioMs;
                        android.util.Log.i("OfflineTts", "stream rtf=" + String.format(java.util.Locale.US, "%.2f", rtf)
                                + (rtf <= 0.85 ? " -> streaming" : " -> buffer-all"));
                        if (rtf <= 0.85) break;
                    }
                }
            }
            if (requestGeneration != playbackGeneration) return;
            if (backlog.isEmpty()) throw new IllegalStateException("Offline TTS returned empty audio.");

            int min = AudioTrack.getMinBufferSize(sampleRate, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_FLOAT);
            if (min <= 0) throw new IllegalStateException("Android audio output is unavailable.");
            output = new AudioTrack.Builder()
                    .setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
                    .setAudioFormat(new AudioFormat.Builder().setEncoding(AudioFormat.ENCODING_PCM_FLOAT).setSampleRate(sampleRate).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
                    .setBufferSizeInBytes(Math.max(min * 2, sampleRate * 4))
                    .setTransferMode(AudioTrack.MODE_STREAM)
                    .build();
            if (output.getState() != AudioTrack.STATE_INITIALIZED) throw new IllegalStateException("Could not initialize Android audio playback.");
            if (Build.VERSION.SDK_INT >= 31) {
                try { output.setStartThresholdInFrames(Math.max(1, sampleRate / 5)); } catch (Exception ignored) {}
            }
            try {
                float speed = Math.max(0.65f, Math.min(1.5f, playbackRate));
                if (Math.abs(speed - 1.0f) > 0.01f) output.setPlaybackParams(new PlaybackParams().setSpeed(speed).setPitch(1.0f));
            } catch (Exception ignored) { }
            track = output;
            output.play();
            boolean playbackNotified = false;

            for (float[] samples : backlog) {
                if (requestGeneration != playbackGeneration) break;
                framesWritten += writeAudioChunk(output, samples, requestGeneration);
                if (!playbackNotified && framesWritten > 0 && output.getPlayState() == AudioTrack.PLAYSTATE_PLAYING
                        && requestGeneration == playbackGeneration) {
                    // AudioTrack is running and has accepted PCM. Do not gate playback
                    // on getPlaybackHeadPosition(): some Android routes/devices report
                    // a zero head during startup even while queued audio is being rendered.
                    notifyListeners("playbackStarted", new JSObject());
                    playbackNotified = true;
                }
            }
            backlog.clear();

            while (!finished && requestGeneration == playbackGeneration) {
                StreamPacket packet = queue.poll(20, TimeUnit.SECONDS);
                if (packet == null) throw new IllegalStateException("Offline TTS audio stream stalled while playing.");
                if (packet.error != null) throw packet.error;
                if (packet.finished) { finished = true; break; }
                if (packet.samples == null || packet.samples.length == 0) continue;
                if (sampleRate != packet.sampleRateHz) throw new IllegalStateException("Offline TTS changed its sample rate during playback.");
                framesWritten += writeAudioChunk(output, packet.samples, requestGeneration);
                if (!playbackNotified && framesWritten > 0 && output.getPlayState() == AudioTrack.PLAYSTATE_PLAYING
                        && requestGeneration == playbackGeneration) {
                    // AudioTrack is running and has accepted PCM. Do not gate playback
                    // on getPlaybackHeadPosition(): some Android routes/devices report
                    // a zero head during startup even while queued audio is being rendered.
                    notifyListeners("playbackStarted", new JSObject());
                    playbackNotified = true;
                }
            }
            if (requestGeneration == playbackGeneration) {
                finishPlayback(output, framesWritten, sampleRate, playbackRate, requestGeneration);
            }
        } finally {
            // Stop the producer on every consumer exit, including AudioTrack failures.
            // Otherwise a full queue can leave it spinning in offer() forever while
            // this single worker waits in join(), blocking every later TTS request.
            producerStopRequested.set(true);
            queue.clear();
            // Let an in-flight native readNext() finish naturally; the stop flag
            // makes the producer leave its queue offer/loop immediately afterward.
            // Never close TtsStream while native inference is still inside readNext().
            boolean interrupted = false;
            while (producer.isAlive()) {
                try { producer.join(1000); }
                catch (InterruptedException ignored) { interrupted = true; }
            }
            if (interrupted) Thread.currentThread().interrupt();
            track = null;
            if (output != null) try { output.release(); } catch (Exception ignored) {}
        }
    }

    private int writeAudioChunk(AudioTrack output, float[] samples, int requestGeneration) throws Exception {
        int offset = 0;
        while (offset < samples.length && requestGeneration == playbackGeneration) {
            int written = output.write(samples, offset, Math.min(4096, samples.length - offset), AudioTrack.WRITE_BLOCKING);
            if (written < 0) throw new IllegalStateException("Android audio playback failed (" + written + ").");
            if (written > 0) offset += written;
        }
        return offset;
    }

    private void finishPlayback(AudioTrack output, long totalFrames, int sampleRate, float playbackRate, int requestGeneration) throws InterruptedException {
        if (sampleRate <= 0 || totalFrames <= 0) return;
        // Read the head BEFORE stop(): stop() may reset it. stop() makes AudioFlinger
        // play out a buffer that was never filled completely (short utterances).
        long head = output.getPlaybackHeadPosition() & 0xffffffffL;
        long remainingFrames = Math.max(0L, totalFrames - head);
        output.stop();
        long waitMs = (long) (remainingFrames * 1000.0 / sampleRate / Math.max(0.5f, playbackRate)) + 200L;
        long deadline = SystemClock.elapsedRealtime() + waitMs;
        while (requestGeneration == playbackGeneration && SystemClock.elapsedRealtime() < deadline) Thread.sleep(20L);
    }

    private static final class WavData {
        final byte[] bytes; final int sampleRateHz; final int samples;
        WavData(byte[] bytes, int sampleRateHz, int samples) { this.bytes = bytes; this.sampleRateHz = sampleRateHz; this.samples = samples; }
    }

    private WavData collectStreamAsWav(TtsStream stream, boolean preemptible) throws Exception {
        ByteArrayOutputStream pcm = new ByteArrayOutputStream();
        int sampleRate = 0;
        int sampleCount = 0;
        AudioChunk chunk;
        while (true) {
            if (preemptible && pendingPlaybackRequests.get() > 0) throw new SynthesisPreemptedException();
            chunk = stream.readNext();
            if (chunk == null) break;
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
        statusWorker.shutdownNow();
        downloadWorker.shutdownNow();
        super.handleOnDestroy();
    }
}
