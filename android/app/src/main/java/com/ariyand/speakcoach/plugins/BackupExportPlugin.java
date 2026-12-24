package com.ariyand.speakcoach.plugins;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.util.Base64;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

@CapacitorPlugin(name = "BackupExport")
public class BackupExportPlugin extends Plugin {
    @PluginMethod
    public void saveFile(PluginCall call) {
        String fileName = call.getString("fileName");
        if (fileName == null || fileName.trim().isEmpty()) {
            call.reject("A file name is required.");
            return;
        }
        String contents = call.getString("contents");
        if (contents == null) {
            call.reject("Backup contents are missing.");
            return;
        }

        // Capacitor writes the pending call's data into the Activity's saved instance state
        // while the file picker is open. A large backup there exceeds Android's Binder limit
        // (TransactionTooLargeException), so stage it on disk and drop it from the call.
        try (OutputStream staged = new FileOutputStream(backupTempFile())) {
            staged.write(contents.getBytes(StandardCharsets.UTF_8));
        } catch (Exception error) {
            backupTempFile().delete();
            call.reject("Could not prepare the backup: " + error.getMessage(), error);
            return;
        }
        call.getData().remove("contents");

        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("application/json");
        intent.putExtra(Intent.EXTRA_TITLE, fileName);
        startActivityForResult(call, intent, "handleSaveResult");
    }

    @ActivityCallback
    private void handleSaveResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            backupTempFile().delete();
            call.reject("Save cancelled.");
            return;
        }
        Uri uri = result.getData().getData();
        if (uri == null) {
            backupTempFile().delete();
            call.reject("No destination was selected.");
            return;
        }
        // Open the staged file first so a missing file never leaves a partial write behind.
        try (InputStream input = new FileInputStream(backupTempFile());
             OutputStream output = getContext().getContentResolver().openOutputStream(uri)) {
            if (output == null) throw new IllegalStateException("Could not open the selected destination.");
            byte[] buffer = new byte[65536];
            int read;
            while ((read = input.read(buffer)) != -1) output.write(buffer, 0, read);
            output.flush();
            JSObject resultData = new JSObject();
            resultData.put("uri", uri.toString());
            resultData.put("saved", true);
            call.resolve(resultData);
        } catch (Exception error) {
            call.reject("Could not save the backup: " + error.getMessage(), error);
        } finally {
            // AI-settings backups can contain API keys; do not keep the staged copy.
            backupTempFile().delete();
        }
    }

    private File backupTempFile() {
        return new File(getContext().getCacheDir(), "backup-export.json");
    }

    private File audioTempFile() {
        return new File(getContext().getCacheDir(), "ielts-recording.wav");
    }

    @PluginMethod
    public void appendAudio(PluginCall call) {
        boolean append = !call.getBoolean("first", false);
        try (OutputStream output = new FileOutputStream(audioTempFile(), append)) {
            output.write(Base64.decode(call.getString("chunk", ""), Base64.DEFAULT));
            call.resolve();
        } catch (Exception error) {
            call.reject("Could not prepare the recording: " + error.getMessage(), error);
        }
    }

    @PluginMethod
    public void saveAudio(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("audio/wav");
        intent.putExtra(Intent.EXTRA_TITLE, call.getString("fileName", "speakcoach-answers.wav"));
        startActivityForResult(call, intent, "handleAudioResult");
    }

    @ActivityCallback
    private void handleAudioResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            call.reject("Save cancelled.");
            return;
        }
        Uri uri = result.getData().getData();
        try (InputStream input = new FileInputStream(audioTempFile());
             OutputStream output = getContext().getContentResolver().openOutputStream(uri)) {
            if (output == null) throw new IllegalStateException("Could not open the selected destination.");
            byte[] buffer = new byte[65536];
            int read;
            while ((read = input.read(buffer)) != -1) output.write(buffer, 0, read);
            output.flush();
            call.resolve();
        } catch (Exception error) {
            call.reject("Could not save the recording: " + error.getMessage(), error);
        }
    }
}
