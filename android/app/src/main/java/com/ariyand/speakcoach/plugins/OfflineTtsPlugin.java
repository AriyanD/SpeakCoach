package com.ariyand.speakcoach.plugins;

import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioTrack;
import android.os.Build;
import android.os.StatFs;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.mediapipe.tasks.audio.texttospeech.AudioChunk;
import com.google.mediapipe.tasks.audio.texttospeech.TtsStream;
import com.google.mediapipe.tasks.audio.texttospeech.TextToSpeech;
import com.google.mediapipe.tasks.audio.texttospeech.TextToSpeechOptions;
import com.google.mediapipe.tasks.core.BaseOptions;
import com.google.mediapipe.tasks.core.Delegate;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "OfflineTts")
public class OfflineTtsPlugin extends Plugin {
    private static final String PHONON = "phonon_int8.litertlm";
    private static final String KOKORO = "kokoro_int8_fp16.litertlm";
    private static final String KOKORO_URL = "https://huggingface.co/litert-community/Kokoro-82M/resolve/bf1c2405642aa310bd210205c22d3ae1abc253fb/kokoro_int8_fp16.litertlm";
    private static final String KOKORO_SHA = "e7b931ee5d4b7104012a838c9eee240d19ea69cb3ca269041a3274f83dbb7fa1";
    private static final String PHONON_SHA = "b33a9a0d65acec36762db38a2bff6d899f4aab34b196bb56d89fab5665eabebe";
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final ExecutorService downloadWorker = Executors.newSingleThreadExecutor();
    private final Object engineLock = new Object();
    private volatile TextToSpeech engine;
    private volatile AudioTrack track;
    private volatile int playbackGeneration = 0;
    private String engineKey = "";

    @PluginMethod public void getStatus(PluginCall call) {
        JSObject out = new JSObject();
        boolean supported = Build.VERSION.SDK_INT >= 28 && hasSupportedAbi();
        File kokoro = kokoroFile();
        out.put("supported", supported);
        out.put("androidApi", Build.VERSION.SDK_INT);
        out.put("phononInstalled", supported && hasAsset(PHONON));
        out.put("kokoroInstalled", supported && kokoro.isFile() && kokoro.length() > 0);
        out.put("kokoroBytes", kokoro.isFile() ? kokoro.length() : 0);
        out.put("phononBytes", 84L * 1024L * 1024L);
        call.resolve(out);
    }

    @PluginMethod public void downloadModel(PluginCall call) {
        if (!"kokoro".equals(call.getString("modelId", ""))) { call.reject("Only Kokoro is an optional download."); return; }
        if (Build.VERSION.SDK_INT < 28 || !hasSupportedAbi()) { call.reject("Offline neural TTS requires Android 9.0+ (API 28) and a supported 64-bit Android processor."); return; }
        downloadWorker.execute(() -> {
            File dest = kokoroFile();
            File tmp = new File(dest.getParentFile(), dest.getName() + ".download");
            HttpURLConnection connection = null;
            try {
                dest.getParentFile().mkdirs();
                if (dest.isFile() && KOKORO_SHA.equals(sha256(dest))) {
                    call.resolve(new JSObject().put("installed", true).put("bytes", dest.length())); return;
                }
                if (dest.exists() && !dest.delete()) throw new IllegalStateException("Could not replace the existing incomplete Kokoro model.");
                long freeBytes = new StatFs(getContext().getFilesDir().getAbsolutePath()).getAvailableBytes();
                if (freeBytes < 330L * 1024L * 1024L) throw new IllegalStateException("Kokoro needs about 330 MB of free app storage. Free up space and try again.");
                tmp.delete();
                connection = (HttpURLConnection) new URL(KOKORO_URL).openConnection();
                connection.setInstanceFollowRedirects(true);
                connection.setConnectTimeout(20000);
                connection.setReadTimeout(120000);
                connection.setRequestProperty("User-Agent", "SpeakCoach-Offline-TTS");
                int status = connection.getResponseCode();
                if (status < 200 || status >= 300) throw new IllegalStateException("Kokoro download failed (HTTP " + status + ").");
                long total = connection.getContentLengthLong(), downloaded = 0;
                byte[] buffer = new byte[65536];
                try (InputStream in = connection.getInputStream(); FileOutputStream out = new FileOutputStream(tmp)) {
                    int n;
                    while ((n = in.read(buffer)) != -1) {
                        out.write(buffer, 0, n); downloaded += n;
                        JSObject progress = new JSObject();
                        progress.put("modelId", "kokoro"); progress.put("downloadedBytes", downloaded);
                        progress.put("totalBytes", total); progress.put("progress", total > 0 ? (int)(downloaded * 100 / total) : -1);
                        notifyListeners("downloadProgress", progress);
                    }
                    out.getFD().sync();
                }
                if (!KOKORO_SHA.equals(sha256(tmp))) throw new IllegalStateException("Kokoro checksum verification failed; the downloaded file was discarded.");
                replaceFile(tmp, dest);
                call.resolve(new JSObject().put("installed", true).put("bytes", dest.length()));
            } catch (Exception e) {
                tmp.delete(); call.reject(e.getMessage() == null ? "Kokoro download failed." : e.getMessage(), e);
            } finally { if (connection != null) connection.disconnect(); }
        });
    }

    @PluginMethod public void deleteModel(PluginCall call) {
        if (!"kokoro".equals(call.getString("modelId", ""))) { call.reject("The bundled Phonon model cannot be removed."); return; }
        worker.execute(() -> {
            synchronized (engineLock) { if (engineKey.startsWith("kokoro|")) closeEngine(); }
            File file = kokoroFile();
            if (file.exists() && !file.delete()) { call.reject("Android could not remove the Kokoro model."); return; }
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
        if (Build.VERSION.SDK_INT < 26 || !hasSupportedAbi()) { call.reject("Offline neural TTS requires Android 8.0+ and a supported 64-bit Android processor."); return; }
        if (!"phonon".equals(model) && !"kokoro".equals(model)) { call.reject("Unknown offline TTS model."); return; }
        stopped = true;
        TextToSpeech previousEngine = engine;
        if (previousEngine != null) try { previousEngine.cancel(); } catch (Exception ignored) {}
        AudioTrack previousTrack = track;
        if (previousTrack != null) try { previousTrack.pause(); previousTrack.flush(); } catch (Exception ignored) {}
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
                if (modelFile == null || !modelFile.isFile() || modelFile.length() == 0) throw new IllegalStateException("Selected offline voice model is not installed.");
                TextToSpeech tts = getEngine(model, modelFile, voice, rate, delegate);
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

    private File resolveModel(String model) throws Exception {
        if ("kokoro".equals(model)) { File f = kokoroFile(); return f.isFile() && f.length() > 0 ? f : null; }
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
        TextToSpeechOptions options = new TextToSpeechOptions(base, voice, null, rate, 64,
                new File(getContext().getCacheDir(), "offline_tts").getAbsolutePath());
        return TextToSpeech.create(options);
    }
    private void closeEngine() {
        if (engine != null) try { engine.close(); } catch (Exception ignored) {}
        engine = null; engineKey = "";
    }

    private void playStream(TtsStream stream, int requestGeneration) throws Exception {
        AudioTrack output = null;
        int sampleRate = 0;
        boolean receivedAudio = false;
        try {
            while (requestGeneration == playbackGeneration) {
                AudioChunk chunk = stream.readNext();
                if (chunk == null) break;
                float[] samples = chunk.getSamples();
                if (samples == null || samples.length == 0) continue;
                if (output == null) {
                    sampleRate = chunk.getSampleRateHz();
                    int min = AudioTrack.getMinBufferSize(sampleRate, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_FLOAT);
                    if (min <= 0) throw new IllegalStateException("Android audio output is unavailable.");
                    output = new AudioTrack.Builder()
                            .setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
                            .setAudioFormat(new AudioFormat.Builder().setEncoding(AudioFormat.ENCODING_PCM_FLOAT).setSampleRate(sampleRate).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
                            .setBufferSizeInBytes(Math.max(min, sampleRate * 4))
                            .setTransferMode(AudioTrack.MODE_STREAM)
                            .build();
                    if (output.getState() != AudioTrack.STATE_INITIALIZED) throw new IllegalStateException("Could not initialize Android audio playback.");
                    track = output;
                    output.play();
                    notifyListeners("playbackStarted", new JSObject());
                } else if (sampleRate != chunk.getSampleRateHz()) {
                    throw new IllegalStateException("Offline TTS changed its sample rate during playback.");
                }
                receivedAudio = true;
                int offset = 0;
                while (offset < samples.length && requestGeneration == playbackGeneration) {
                    int written = output.write(samples, offset, Math.min(4096, samples.length - offset), AudioTrack.WRITE_BLOCKING);
                    if (written < 0) throw new IllegalStateException("Android audio playback failed (" + written + ").");
                    if (written > 0) offset += written;
                }
            }
            if (!receivedAudio && requestGeneration == playbackGeneration) throw new IllegalStateException("Offline TTS returned empty audio.");
            if (output != null && requestGeneration == playbackGeneration) output.stop();
        } finally {
            track = null;
            if (output != null) try { output.release(); } catch (Exception ignored) {}
        }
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
