package com.yamam.pharmacy;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.provider.DocumentsContract;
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

/**
 * Saves a file where the person chooses (Downloads, Drive…). A WebView cannot download blob: links by itself.
 * The page first sends the file in pieces (write), then asks where to put it (save). The pieces go to a temporary file and not
 * into the save call, because Android keeps that call's data while the chooser is open and crashes when it is large.
 */
@CapacitorPlugin(name = "FileSaver")
public class FileSaverPlugin extends Plugin {

    private File part() {
        return new File(getContext().getCacheDir(), "file-saver.part");
    }

    /** { data: base64, first: true for the first piece } */
    @PluginMethod
    public void write(PluginCall call) {
        String data = call.getString("data", "");
        try (OutputStream out = new FileOutputStream(part(), !Boolean.TRUE.equals(call.getBoolean("first", false)))) {
            out.write(Base64.decode(data, Base64.DEFAULT));
            call.resolve();
        } catch (Exception e) {
            call.reject("write: " + e.getMessage());
        }
    }

    /** { name, type } → { saved: false when the person went back without choosing } */
    @PluginMethod
    public void save(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType(call.getString("type", "application/octet-stream"));
        intent.putExtra(Intent.EXTRA_TITLE, call.getString("name", "file"));
        try {
            startActivityForResult(call, intent, "picked");
        } catch (ActivityNotFoundException e) {
            call.reject("no file chooser");
        }
    }

    @ActivityCallback
    private void picked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        Uri uri = data == null ? null : data.getData();
        if (result.getResultCode() != Activity.RESULT_OK || uri == null) {
            part().delete();
            call.resolve(new JSObject().put("saved", false));
            return;
        }
        Context context = getContext();
        // not on the screen's thread: the chosen place can be slow (Drive)
        new Thread(() -> {
            try (InputStream in = new FileInputStream(part()); OutputStream out = context.getContentResolver().openOutputStream(uri, "wt")) {
                if (out == null) throw new java.io.IOException("cannot open");
                byte[] buffer = new byte[65536];
                for (int n; (n = in.read(buffer)) > 0; ) out.write(buffer, 0, n);
            } catch (Exception e) {
                try {
                    DocumentsContract.deleteDocument(context.getContentResolver(), uri); // no half file that looks like a backup
                } catch (Exception ignored) {
                    // the place does not allow deleting
                }
                part().delete();
                call.reject("save: " + e.getMessage());
                return;
            }
            part().delete();
            call.resolve(new JSObject().put("saved", true));
        }).start();
    }
}
