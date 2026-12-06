package com.ariyand.speakcoach.plugins;

import android.os.Build;
import android.os.StatFs;
import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.content.Context;
import android.content.SharedPreferences;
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
import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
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
import java.util.HashSet;
import java.util.Set;
import java.util.zip.Deflater;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import java.util.zip.ZipOutputStream;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.PriorityBlockingQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "OfflineTts")
public class OfflineTtsPlugin extends Plugin {
    private static final String PHONON = "phonon_int8.litertlm";
    private static final String LEGACY_KOKORO = "kokoro_int8_fp16.litertlm";
    private static final String POCKET = "pocket_tts_en_int8.litertlm";
    // Supertonic 3 (ONNX Runtime). Large files are pinned by SHA-256; the small JSON files are pinned by commit.
    private static final String SUPERTONIC = "supertonic";
    private static final String SUPERTONIC_DIR = "supertonic3_int8";
    private static final String SUPERTONIC_PARTIAL_DIR = "supertonic3_int8.partial";
    private static final String SUPERTONIC_REVISION = "724fb5abbf5502583fb520898d45929e62f02c0b";
    private static final String SUPERTONIC_INT8_REVISION = "38303b5434210a3bbd1fa287ffce287e10a943b0";
    private static final long SUPERTONIC_MIN_FREE_BYTES = 230L * 1024L * 1024L;
    private static final long SUPERTONIC_MAX_IMPORT_BYTES = 260L * 1024L * 1024L;

    private static final class SupertonicFile {
        final String path, url, sha256; final long minBytes, maxBytes, expectedBytes;
        SupertonicFile(String path, String url, String sha256, long minBytes, long maxBytes, long expectedBytes) {
            this.path = path; this.url = url; this.sha256 = sha256;
            this.minBytes = minBytes; this.maxBytes = maxBytes; this.expectedBytes = expectedBytes;
        }
    }
    private static final SupertonicFile[] SUPERTONIC_FILES = buildSupertonicManifest();
    private static SupertonicFile[] buildSupertonicManifest() {
        String upstream = "https://huggingface.co/Supertone/supertonic-3/resolve/" + SUPERTONIC_REVISION + "/";
        String int8 = "https://huggingface.co/robbiemed/supertonic-3-int8/resolve/" + SUPERTONIC_INT8_REVISION + "/";
        long mb = 1000L * 1000L, kb = 1000L;
        ArrayList<SupertonicFile> files = new ArrayList<>();
        files.add(new SupertonicFile("duration_predictor.onnx", upstream + "onnx/duration_predictor.onnx", "c3eb91414d5ff8a7a239b7fe9e34e7e2bf8a8140d8375ffb14718b1c639325db", 3 * mb, 5 * mb, 3_700_000L));
        files.add(new SupertonicFile("text_encoder.onnx", int8 + "text_encoder.onnx", "d32a22d345ecbc288b5fc121ad0aa27bd4708f9617b6c7372410836f6e02db71", 15 * mb, 18 * mb, 16_200_000L));
        files.add(new SupertonicFile("vector_estimator.onnx", int8 + "vector_estimator.onnx", "9c6408bdf36ef1fa534a93baac7f828c0abb5b1b87b792153497603fcf0f5763", 60 * mb, 70 * mb, 65_600_000L));
        files.add(new SupertonicFile("vocoder.onnx", upstream + "onnx/vocoder.onnx", "085de76dd8e8d5836d6ca66826601f615939218f90e519f70ee8a36ed2a4c4ba", 95 * mb, 110 * mb, 101_000_000L));
        files.add(new SupertonicFile("tts.json", upstream + "onnx/tts.json", null, kb, 64 * kb, 8_250L));
        files.add(new SupertonicFile("unicode_indexer.json", upstream + "onnx/unicode_indexer.json", null, 50 * kb, mb, 278_000L));
        for (String voice : SupertonicEngine.VOICES) {
            files.add(new SupertonicFile("voice_styles/" + voice + ".json", upstream + "voice_styles/" + voice + ".json", null, kb, 4 * mb, 200_000L));
        }
        return files.toArray(new SupertonicFile[0]);
    }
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
    private volatile SupertonicEngine supertonicEngine;
    private String engineKey = "";
    private volatile String pocketVerifiedFingerprint = "";
    private volatile boolean pocketVerifiedValid = false;

    // Persist native execution stage so SIGSEGV/abort cannot trigger an automatic crash loop.
    private static final String GUARD_PREFS = "offline_tts_guard";
    private static final String GUARD_ACTIVE = "supertonic_active_stage";
    private static final String GUARD_CRASH = "supertonic_crash_stage";
    private SharedPreferences guardPrefs() { return getContext().getSharedPreferences(GUARD_PREFS, Context.MODE_PRIVATE); }
    private void enterSupertonicNative(String stage) { guardPrefs().edit().putString(GUARD_ACTIVE, stage).commit(); }
    private void leaveSupertonicNative() { guardPrefs().edit().remove(GUARD_ACTIVE).commit(); }
    private void clearSupertonicCrash() { guardPrefs().edit().remove(GUARD_CRASH).remove(GUARD_ACTIVE).commit(); }
    private String supertonicCrashStage() { return guardPrefs().getString(GUARD_CRASH, ""); }

    @Override public void load() {
        SharedPreferences prefs = guardPrefs();
        String interrupted = prefs.getString(GUARD_ACTIVE, "");
        if (interrupted != null && !interrupted.isEmpty()) {
            android.util.Log.e("OfflineTts", "Previous run ended inside native Supertonic stage: " + interrupted);
            prefs.edit().putString(GUARD_CRASH, interrupted).remove(GUARD_ACTIVE).commit();
        }
    }

    @PluginMethod public void getStatus(PluginCall call) {
        statusWorker.execute(() -> {
            JSObject out = new JSObject();
            boolean supported = Build.VERSION.SDK_INT >= 28 && hasSupportedAbi();
            migrateLegacyPhononIfPresent();
            File phonon = phononFile();
            deleteLegacyKokoro();
            File pocket = pocketFile();
            out.put("supported", supported);
            out.put("androidApi", Build.VERSION.SDK_INT);
            out.put("phononInstalled", supported && isInstalledModelValid("phonon", phonon));
            out.put("supertonicInstalled", supported && isSupertonicInstalled());
            out.put("pocketInstalled", supported && isInstalledModelValid("pocket", pocket));
            out.put("phononBytes", phonon.isFile() ? phonon.length() : 0);
            out.put("supertonicBytes", supertonicBytes());
            out.put("pocketBytes", pocket.isFile() ? pocket.length() : 0);
            out.put("supertonicCrashStage", supertonicCrashStage());
            call.resolve(out);
        });
    }

    @PluginMethod public void downloadModel(PluginCall call) {
        String model = call.getString("modelId", SUPERTONIC);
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
                if (SUPERTONIC.equals(model)) { runSupertonicDownload(call); return; }
                dest.getParentFile().mkdirs();
                if (isInstalledModelValid(model, dest)) {
                    call.resolve(new JSObject().put("installed", true).put("bytes", dest.length())); return;
                }
                if (dest.exists() && !dest.delete()) throw new IllegalStateException("Could not replace the previous incomplete model file.");
                long minimumFree = "phonon".equals(model) ? 100L * 1024L * 1024L : 190L * 1024L * 1024L;
                long freeBytes = new StatFs(getContext().getFilesDir().getAbsolutePath()).getAvailableBytes();
                if (freeBytes < minimumFree) {
                    String required = "phonon".equals(model) ? "100 MB" : "190 MB";
                    throw new IllegalStateException(model + " needs about " + required + " of free app storage. Free up space and try again.");
                }
                tmp.delete();
                String source = "phonon".equals(model) ? PHONON_URL : POCKET_URL;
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
                if (file.exists() && !(file.isDirectory() ? deleteRecursively(file) : file.delete())) { call.reject("Android could not remove the downloaded model."); return; }
            }
            if ("pocket".equals(model)) { pocketDigestFile().delete(); pocketVerifiedFingerprint = ""; pocketVerifiedValid = false; }
            clearModelVerification(model);
            if (SUPERTONIC.equals(model)) clearSupertonicCrash();
            call.resolve(new JSObject().put("deleted", true));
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
                    if (SUPERTONIC.equals(model)) {
                        String language = SupertonicText.languageForLocale(locale);
                        if (language == null) throw new IllegalStateException("Supertonic does not support this language (" + locale + ").");
                        if (!isSupertonicInstalled()) throw new IllegalStateException("Selected offline voice model is not installed.");
                        SupertonicEngine supertonic;
                        enterSupertonicNative("loading");
                        try { supertonic = getSupertonicEngine(); }
                        finally { leaveSupertonicNative(); }

                        float[] pcm;
                        enterSupertonicNative("synthesizing");
                        try {
                            pcm = supertonic.synthesize(text, language, voice, 1.0f, SupertonicEngine.DEFAULT_STEPS, () -> {
                                if (!foreground && pendingPlaybackRequests.get() > 0) throw new SynthesisPreemptedException();
                            });
                        } finally { leaveSupertonicNative(); }
                        clearSupertonicCrash();
                        WavData audio = wavFromFloats(pcm, supertonic.sampleRate);
                        if (audio.samples == 0) throw new IllegalStateException("Offline TTS returned empty audio.");
                        String encoded = Base64.encodeToString(audio.bytes, Base64.NO_WRAP);
                        call.resolve(new JSObject().put("audioDataUrl", "data:audio/wav;base64," + encoded).put("sampleRateHz", audio.sampleRateHz));
                    } else {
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
        if (!isKnownModel(model)) { call.reject("Unknown offline TTS model."); return; }
        try {
            Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            if (SUPERTONIC.equals(model)) {
                if (!isSupertonicInstalled()) throw new IllegalStateException("The selected model is not installed.");
                intent.setType("application/zip");
                intent.putExtra(Intent.EXTRA_TITLE, "supertonic-3-int8.zip");
            } else {
                File source = resolveModel(model);
                if (source == null || !source.isFile() || source.length() == 0) throw new IllegalStateException("The selected model is not installed.");
                intent.setType("application/octet-stream");
                intent.putExtra(Intent.EXTRA_TITLE, source.getName());
            }
            startActivityForResult(call, intent, "handleExportModel");
        } catch (Exception e) { call.reject(e.getMessage(), e); }
    }

    @ActivityCallback private void handleExportModel(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) { call.reject("Model export was cancelled."); return; }
        String model = call.getString("modelId", "phonon");
        try {
            Uri uri = result.getData().getData();
            if (SUPERTONIC.equals(model)) {
                if (!isSupertonicInstalled()) throw new IllegalStateException("The selected model is not installed.");
                exportSupertonicZip(uri);
                call.resolve(new JSObject().put("exported", true).put("bytes", supertonicBytes()));
                return;
            }
            File source = resolveModel(model);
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
        String model = call.getString("modelId", SUPERTONIC);
        if (!isKnownModel(model)) { call.reject("Unknown offline TTS model."); return; }
        if (pendingSynthesisRequests.get() > 0) { call.reject("Wait until sentence-audio preparation finishes before importing an offline model."); return; }
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("*/*");
        intent.putExtra(Intent.EXTRA_MIME_TYPES, SUPERTONIC.equals(model)
            ? new String[] { "application/zip", "application/x-zip-compressed", "application/octet-stream" }
            : new String[] { "application/octet-stream", "application/x-binary" });
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        startActivityForResult(call, intent, "handleImportModel");
    }

    @ActivityCallback private void handleImportModel(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) { call.reject("Model import was cancelled."); return; }
        String model = call.getString("modelId", SUPERTONIC);
        if (pendingSynthesisRequests.get() > 0) { call.reject("Wait until sentence-audio preparation finishes before importing an offline model."); return; }
        Uri uri = result.getData().getData();
        if (SUPERTONIC.equals(model)) {
            downloadWorker.execute(() -> {
                try {
                    importSupertonicZip(uri);
                    call.resolve(new JSObject().put("imported", true).put("bytes", supertonicBytes()));
                } catch (Exception e) {
                    deleteRecursively(new File(modelDir(), SUPERTONIC_PARTIAL_DIR));
                    call.reject("Could not import the model: " + e.getMessage(), e);
                }
            });
            return;
        }
        downloadWorker.execute(() -> {
            File temp = new File(modelDir(), "import-" + model + "-" + System.currentTimeMillis() + ".litertlm");
            try {
                long max = "phonon".equals(model) ? PHONON_MAX_BYTES : POCKET_MAX_BYTES;
                try (InputStream input = getContext().getContentResolver().openInputStream(uri); FileOutputStream output = new FileOutputStream(temp)) {
                    if (input == null) throw new IllegalStateException("Android could not read the selected model file.");
                    byte[] buffer = new byte[65536]; int count; long copied = 0;
                    while ((count = input.read(buffer)) != -1) { copied += count; if (copied > max) throw new IllegalArgumentException("The selected model file is too large."); output.write(buffer, 0, count); }
                    output.getFD().sync();
                }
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

    /** Playback now happens in the WebView from synthesized WAV; kept so older JS callers still resolve. */
    @PluginMethod public void stop(PluginCall call) {
        call.resolve(new JSObject().put("stopped", true));
    }

    // ---------------------------------------------------------------------------------------------
    // Supertonic 3 (ONNX Runtime): multi-file model stored in app-private storage
    // ---------------------------------------------------------------------------------------------

    private void deleteLegacyKokoro() {
        File legacy = new File(modelDir(), LEGACY_KOKORO);
        if (legacy.exists()) legacy.delete();
        clearModelVerification("kokoro");
    }

    private boolean deleteRecursively(File file) {
        if (file == null || !file.exists()) return true;
        File[] children = file.isDirectory() ? file.listFiles() : null;
        if (children != null) for (File child : children) deleteRecursively(child);
        return file.delete();
    }

    private void replaceDirectory(File source, File destination) throws Exception {
        if (!deleteRecursively(destination)) throw new IllegalStateException("Could not replace the previous model files.");
        if (!source.renameTo(destination)) throw new IllegalStateException("Could not install the downloaded model files.");
    }

    private String supertonicFingerprint(File dir) {
        StringBuilder value = new StringBuilder(SUPERTONIC_REVISION);
        for (SupertonicFile spec : SUPERTONIC_FILES) {
            File file = new File(dir, spec.path);
            value.append('|').append(file.length()).append(':').append(file.lastModified());
        }
        return value.toString();
    }

    private long supertonicBytes() {
        File dir = supertonicDir();
        long total = 0;
        if (!dir.isDirectory()) return 0;
        for (SupertonicFile spec : SUPERTONIC_FILES) {
            File file = new File(dir, spec.path);
            if (file.isFile()) total += file.length();
        }
        return total;
    }

    private boolean hasCompleteSupertonicFiles(File dir) {
        if (!dir.isDirectory()) return false;
        for (SupertonicFile spec : SUPERTONIC_FILES) {
            File file = new File(dir, spec.path);
            if (!file.isFile() || file.length() < spec.minBytes || file.length() > spec.maxBytes) return false;
        }
        return true;
    }

    private boolean isSupertonicInstalled() {
        File dir = supertonicDir();
        if (!hasCompleteSupertonicFiles(dir)) return false;
        String fingerprint = supertonicFingerprint(dir);
        if (fingerprint.equals(verificationPrefs().getString(SUPERTONIC, null))) return true;
        boolean valid = verifySupertonicChecksums(dir);
        if (valid) verificationPrefs().edit().putString(SUPERTONIC, fingerprint).apply();
        else clearModelVerification(SUPERTONIC);
        return valid;
    }

    private boolean verifySupertonicChecksums(File dir) {
        for (SupertonicFile spec : SUPERTONIC_FILES) {
            if (spec.sha256 != null && !spec.sha256.equals(safeSha256(new File(dir, spec.path)))) return false;
        }
        return true;
    }

    private void markSupertonicVerified() {
        verificationPrefs().edit().putString(SUPERTONIC, supertonicFingerprint(supertonicDir())).apply();
    }

    private SupertonicFile supertonicSpec(String entryName) {
        String normalized = entryName.replace('\\', '/');
        while (normalized.startsWith("./")) normalized = normalized.substring(2);
        for (SupertonicFile spec : SUPERTONIC_FILES) if (spec.path.equals(normalized)) return spec;
        return null;
    }

    /** Loads the model once with ONNX Runtime so unsupported devices/graphs fail at install time, not mid-lesson. */
    private void selfTestSupertonic(File dir) throws Exception {
        synchronized (engineLock) {
            closeEngine();
            enterSupertonicNative("self-test");
            try {
                SupertonicEngine.selfTest(dir);
                clearSupertonicCrash();
            } catch (Exception | LinkageError e) {
                String detail = e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage();
                throw new IllegalStateException("The Supertonic model files were verified but could not run on this device: " + detail);
            } finally {
                leaveSupertonicNative();
            }
        }
    }

    private void installSupertonicDirectory(File partial) throws Exception {
        for (SupertonicFile spec : SUPERTONIC_FILES) {
            File file = new File(partial, spec.path);
            if (!file.isFile() || file.length() < spec.minBytes || file.length() > spec.maxBytes) throw new IllegalStateException(spec.path + " is missing or has an unexpected size.");
            if (spec.sha256 != null && !spec.sha256.equals(sha256(file))) throw new IllegalStateException(spec.path + " checksum verification failed.");
        }
        selfTestSupertonic(partial);
        synchronized (engineLock) {
            closeEngine();
            replaceDirectory(partial, supertonicDir());
        }
        markSupertonicVerified();
        deleteLegacyKokoro();
    }

    private void runSupertonicDownload(PluginCall call) throws Exception {
        if (isSupertonicInstalled()) {
            call.resolve(new JSObject().put("installed", true).put("bytes", supertonicBytes()));
            return;
        }
        long freeBytes = new StatFs(getContext().getFilesDir().getAbsolutePath()).getAvailableBytes();
        if (freeBytes < SUPERTONIC_MIN_FREE_BYTES) throw new IllegalStateException("Supertonic needs about 230 MB of free app storage. Free up space and try again.");
        File partial = new File(modelDir(), SUPERTONIC_PARTIAL_DIR);
        deleteRecursively(partial);
        long expectedTotal = 0;
        for (SupertonicFile spec : SUPERTONIC_FILES) expectedTotal += spec.expectedBytes;
        long[] progressState = new long[] { 0L, 0L }; // downloaded bytes, last event time
        try {
            for (SupertonicFile spec : SUPERTONIC_FILES) {
                File target = new File(partial, spec.path);
                File parent = target.getParentFile();
                if (parent != null && !parent.isDirectory() && !parent.mkdirs()) throw new IllegalStateException("Could not create the model folder.");
                downloadSupertonicFile(spec, target, progressState, expectedTotal);
            }
            if (downloadCancelRequested.get()) throw new DownloadCancelledException();
            installSupertonicDirectory(partial);
            call.resolve(new JSObject().put("installed", true).put("bytes", supertonicBytes()));
        } catch (Exception e) {
            deleteRecursively(partial);
            throw e;
        }
    }

    private void downloadSupertonicFile(SupertonicFile spec, File target, long[] progressState, long expectedTotal) throws Exception {
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) new URL(spec.url).openConnection();
            activeDownloadConnection = connection;
            connection.setInstanceFollowRedirects(true);
            connection.setConnectTimeout(20000);
            connection.setReadTimeout(180000);
            connection.setRequestProperty("User-Agent", "SpeakCoach-Offline-TTS");
            int httpStatus = connection.getResponseCode();
            if (httpStatus < 200 || httpStatus >= 300) throw new IllegalStateException("Supertonic download failed (HTTP " + httpStatus + ") for " + spec.path + ".");
            long length = connection.getContentLengthLong();
            if (length > spec.maxBytes) throw new IllegalStateException("The server returned an unexpected size for " + spec.path + ". The file was not installed.");
            byte[] buffer = new byte[65536];
            long written = 0;
            try (InputStream in = connection.getInputStream(); FileOutputStream out = new FileOutputStream(target)) {
                int n;
                while ((n = in.read(buffer)) != -1) {
                    if (downloadCancelRequested.get()) throw new DownloadCancelledException();
                    written += n;
                    if (written > spec.maxBytes) throw new IllegalStateException("The server returned more data than expected for " + spec.path + ".");
                    out.write(buffer, 0, n);
                    progressState[0] += n;
                    long now = System.currentTimeMillis();
                    if (now - progressState[1] >= 200) {
                        progressState[1] = now;
                        long shown = Math.min(progressState[0], expectedTotal);
                        JSObject progress = new JSObject();
                        progress.put("modelId", SUPERTONIC); progress.put("downloadedBytes", shown);
                        progress.put("totalBytes", expectedTotal); progress.put("progress", (int) Math.min(99, shown * 100 / expectedTotal));
                        notifyListeners("downloadProgress", progress);
                    }
                }
                out.getFD().sync();
            }
            if (length > 0 && written != length) throw new IllegalStateException("The download of " + spec.path + " ended before all expected bytes arrived.");
            if (written < spec.minBytes) throw new IllegalStateException("The server returned a file that is too small for " + spec.path + ".");
            if (spec.sha256 != null && !spec.sha256.equals(sha256(target))) throw new IllegalStateException(spec.path + " checksum verification failed; the downloaded file was discarded.");
        } finally {
            activeDownloadConnection = null;
            if (connection != null) connection.disconnect();
        }
    }

    private void exportSupertonicZip(Uri uri) throws Exception {
        File dir = supertonicDir();
        try (java.io.OutputStream raw = getContext().getContentResolver().openOutputStream(uri)) {
            if (raw == null) throw new IllegalStateException("Android could not open the selected export location.");
            try (ZipOutputStream zip = new ZipOutputStream(new BufferedOutputStream(raw))) {
                zip.setLevel(Deflater.NO_COMPRESSION); // ONNX weights do not compress; keep export fast
                byte[] buffer = new byte[65536];
                for (SupertonicFile spec : SUPERTONIC_FILES) {
                    zip.putNextEntry(new ZipEntry(spec.path));
                    try (InputStream in = new FileInputStream(new File(dir, spec.path))) {
                        int n;
                        while ((n = in.read(buffer)) != -1) zip.write(buffer, 0, n);
                    }
                    zip.closeEntry();
                }
                zip.finish();
            }
        }
    }

    private void importSupertonicZip(Uri uri) throws Exception {
        File partial = new File(modelDir(), SUPERTONIC_PARTIAL_DIR);
        deleteRecursively(partial);
        Set<String> seen = new HashSet<>();
        long total = 0;
        try (InputStream raw = getContext().getContentResolver().openInputStream(uri)) {
            if (raw == null) throw new IllegalStateException("Android could not read the selected model file.");
            try (ZipInputStream zip = new ZipInputStream(new BufferedInputStream(raw))) {
                byte[] buffer = new byte[65536];
                ZipEntry entry;
                while ((entry = zip.getNextEntry()) != null) {
                    if (entry.isDirectory()) continue;
                    // Only exact, known entry names are extracted, and the destination path comes from the
                    // manifest rather than the archive, so a crafted archive cannot write outside the model folder.
                    SupertonicFile spec = supertonicSpec(entry.getName());
                    if (spec == null) continue;
                    if (!seen.add(spec.path)) throw new IllegalStateException("The archive contains the same model file twice.");
                    File target = new File(partial, spec.path);
                    File parent = target.getParentFile();
                    if (parent != null && !parent.isDirectory() && !parent.mkdirs()) throw new IllegalStateException("Could not create the model folder.");
                    long written = 0;
                    try (FileOutputStream out = new FileOutputStream(target)) {
                        int n;
                        while ((n = zip.read(buffer)) != -1) {
                            written += n; total += n;
                            if (written > spec.maxBytes || total > SUPERTONIC_MAX_IMPORT_BYTES) throw new IllegalArgumentException("The selected archive is larger than the Supertonic model.");
                            out.write(buffer, 0, n);
                        }
                        out.getFD().sync();
                    }
                }
            }
        }
        if (seen.size() != SUPERTONIC_FILES.length) throw new IllegalStateException("This archive does not contain the complete Supertonic model (export it from SpeakCoach).");
        installSupertonicDirectory(partial);
    }

    private boolean hasSupportedAbi() {
        for (String abi : Build.SUPPORTED_64_BIT_ABIS) {
            if ("arm64-v8a".equals(abi) || "x86_64".equals(abi)) return true;
        }
        return false;
    }

    private boolean isKnownModel(String model) { return "phonon".equals(model) || SUPERTONIC.equals(model) || "pocket".equals(model); }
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
    private File supertonicDir() { return new File(modelDir(), SUPERTONIC_DIR); }
    private File pocketFile() { return new File(modelDir(), POCKET); }
    private File modelFile(String model) {
        if ("phonon".equals(model)) return phononFile();
        if (SUPERTONIC.equals(model)) return supertonicDir();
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
        if (SUPERTONIC.equals(model)) return isSupertonicInstalled();
        if (!file.isFile()) return false;
        String fingerprint = modelFingerprint(file);
        if (fingerprint.equals(verificationPrefs().getString(model, null))) return true;
        boolean valid;
        if ("phonon".equals(model)) valid = PHONON_SHA.equals(safeSha256(file));
        else valid = "pocket".equals(model) && isValidPocketFile(file);
        if (valid) markModelVerified(model, file); else clearModelVerification(model);
        return valid;
    }
    private void validateModelFile(String model, File file) throws Exception {
        if ("phonon".equals(model)) {
            if (file.length() < PHONON_MIN_BYTES || file.length() > PHONON_MAX_BYTES || !PHONON_SHA.equals(sha256(file))) throw new IllegalStateException("This is not the verified Phonon English model bundle.");
        } else if ("pocket".equals(model)) {
            if (!isPocketFileSizeValid(file)) throw new IllegalStateException("This is not a valid PocketTTS English model size.");
        } else throw new IllegalArgumentException("Unsupported model type.");
        String voice = "phonon".equals(model) ? "freya" : "alba";
        // Hold engineLock and unload the shared engine first, so two large models are never
        // resident at once and validation cannot race a running synthesis.
        synchronized (engineLock) {
            closeEngine();
            TextToSpeech candidate = createEngine(file, voice, "en-US", 1.0f, Delegate.CPU);
            try { if (candidate.listVoices() == null || candidate.listVoices().isEmpty()) throw new IllegalStateException("The selected file does not contain a compatible voice bundle."); }
            finally { try { candidate.close(); } catch (Exception ignored) {} }
        }
    }

    private File resolveModel(String model) throws Exception {
        File file = modelFile(model);
        return isInstalledModelValid(model, file) ? file : null;
    }

    private TextToSpeech getEngine(String model, File file, String voice, String locale, float rate, String delegateMode) {
        synchronized (engineLock) {
            // Playback speed is applied by the WebView player; never reload the model when rate changes.
            String key = model + "|" + voice + "|" + locale + "|" + delegateMode;
            if (engine != null && key.equals(engineKey)) return engine;
            closeEngine();
            engine = createEngine(file, voice, locale, 1.0f, Delegate.CPU);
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
        engine = null;
        SupertonicEngine onnx = supertonicEngine;
        if (onnx != null) try { onnx.close(); } catch (Exception ignored) {}
        supertonicEngine = null;
        engineKey = "";
    }

    private SupertonicEngine getSupertonicEngine() throws Exception {
        synchronized (engineLock) {
            if (supertonicEngine != null) return supertonicEngine;
            closeEngine(); // never keep a MediaPipe bundle and the ONNX model resident together
            supertonicEngine = SupertonicEngine.open(supertonicDir());
            engineKey = SUPERTONIC + "|";
            return supertonicEngine;
        }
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
        return wavFromPcm16(pcm.toByteArray(), sampleRate, sampleCount);
    }

    private WavData wavFromFloats(float[] samples, int sampleRate) throws Exception {
        if (samples == null || samples.length == 0) return new WavData(new byte[0], 0, 0);
        ByteBuffer pcm = ByteBuffer.allocate(samples.length * 2).order(ByteOrder.LITTLE_ENDIAN);
        for (float sample : samples) {
            float clamped = Math.max(-1.0f, Math.min(1.0f, sample));
            pcm.putShort((short)Math.round(clamped * (clamped < 0 ? 32768.0f : 32767.0f)));
        }
        return wavFromPcm16(pcm.array(), sampleRate, samples.length);
    }

    private WavData wavFromPcm16(byte[] raw, int sampleRate, int sampleCount) throws Exception {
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
        synchronized (engineLock) { closeEngine(); }
        worker.shutdownNow();
        statusWorker.shutdownNow();
        downloadWorker.shutdownNow();
        super.handleOnDestroy();
    }
}
