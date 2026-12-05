package com.lazarmarlin.americanatlas;

import android.content.ContentResolver;
import android.content.Intent;
import android.net.Uri;
import android.database.Cursor;
import android.os.Parcelable;
import android.provider.OpenableColumns;
import android.util.Base64;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;

/**
 * Things shared to the app from Android's share menu (a link from Instagram or YouTube, some text,
 * photos, videos, other files): kept until the page asks for them (take), and announced if the app was already open
 * ("shared"). The page then asks which chat to send them to (src/lib/share-in.ts).
 */
@CapacitorPlugin(name = "ShareIn")
public class ShareInPlugin extends Plugin {
    /** Photos bigger than this aren't read (the chat shrinks them anyway). */
    private static final int MAX_BYTES = 20 * 1024 * 1024;
    /** Videos are shrunk on the phone before they go, so a big one is fine; other files go as they are. */
    private static final long MAX_VIDEO = 1024L * 1024 * 1024;
    private static final long MAX_FILE = 200L * 1024 * 1024;
    private JSObject pending;

    @Override
    public void load() {
        if (getActivity() != null) take(getActivity().getIntent());
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        if (take(intent) && pending != null) notifyListeners("shared", pending, true);
    }

    /** What the share brought, if it's a share; the intent is then cleared so it isn't taken twice. */
    private boolean take(Intent intent) {
        if (intent == null) return false;
        String action = intent.getAction();
        if (!Intent.ACTION_SEND.equals(action) && !Intent.ACTION_SEND_MULTIPLE.equals(action)) return false;
        JSObject out = new JSObject();
        String text = intent.getStringExtra(Intent.EXTRA_TEXT);
        String subject = intent.getStringExtra(Intent.EXTRA_SUBJECT);
        if (text != null) out.put("text", text);
        if (subject != null) out.put("subject", subject);
        ArrayList<Uri> uris = new ArrayList<>();
        if (Intent.ACTION_SEND.equals(action)) {
            Parcelable one = intent.getParcelableExtra(Intent.EXTRA_STREAM);
            if (one instanceof Uri) uris.add((Uri) one);
        } else {
            ArrayList<Parcelable> many = intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
            if (many != null) for (Parcelable p : many) if (p instanceof Uri) uris.add((Uri) p);
        }
        JSArray images = new JSArray();
        JSArray files = new JSArray();
        ContentResolver resolver = getContext().getContentResolver();
        File folder = new File(getContext().getCacheDir(), "share-in");
        // Last share's copies: not needed any more.
        File[] old = folder.listFiles();
        if (old != null) for (File f : old) f.delete();
        for (Uri uri : uris) {
            String type = resolver.getType(uri);
            if (type == null) type = intent.getType();
            if (type == null || !type.startsWith("image/") || type.equals("image/gif")) {
                // A video or any other file: copied where the page can read it, too big to pass as text.
                if (files.length() >= 10) continue;
                JSObject file = copyOut(resolver, uri, type, folder);
                if (file != null) files.put(file);
                continue;
            }
            if (images.length() >= 10) continue;
            try (InputStream in = resolver.openInputStream(uri)) {
                if (in == null) continue;
                ByteArrayOutputStream bytes = new ByteArrayOutputStream();
                byte[] buf = new byte[64 * 1024];
                int n;
                boolean tooBig = false;
                while ((n = in.read(buf)) > 0) {
                    bytes.write(buf, 0, n);
                    if (bytes.size() > MAX_BYTES) {
                        tooBig = true;
                        break;
                    }
                }
                if (tooBig) continue;
                images.put("data:" + type + ";base64," + Base64.encodeToString(bytes.toByteArray(), Base64.NO_WRAP));
            } catch (Exception ignored) {
                // Not readable: left out.
            }
        }
        if (images.length() > 0) out.put("images", images);
        if (files.length() > 0) out.put("files", files);
        if (text == null && images.length() == 0 && files.length() == 0) return false;
        pending = out;
        if (getActivity() != null) getActivity().setIntent(new Intent(Intent.ACTION_MAIN));
        return true;
    }

    /** Copies a shared video or file into the app's cache: its path, name, type and size, or null. */
    private JSObject copyOut(ContentResolver resolver, Uri uri, String type, File folder) {
        String name = null;
        long size = -1;
        try (Cursor c = resolver.query(uri, new String[] { OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE }, null, null, null)) {
            if (c != null && c.moveToFirst()) {
                int n = c.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                int z = c.getColumnIndex(OpenableColumns.SIZE);
                if (n >= 0) name = c.getString(n);
                if (z >= 0 && !c.isNull(z)) size = c.getLong(z);
            }
        } catch (Exception ignored) {
            // No name: one is made up below.
        }
        if (name == null || name.isEmpty()) name = uri.getLastPathSegment() != null ? uri.getLastPathSegment() : "file";
        boolean video = type != null && type.startsWith("video/");
        long max = video ? MAX_VIDEO : MAX_FILE;
        if (size > max) return null;
        folder.mkdirs();
        String safe = name.replaceAll("[^A-Za-z0-9._ -]", "_");
        if (safe.length() > 80) safe = safe.substring(safe.length() - 80);
        File dest = new File(folder, System.nanoTime() + "-" + safe);
        long copied = 0;
        try (InputStream in = resolver.openInputStream(uri); OutputStream outFile = new FileOutputStream(dest)) {
            if (in == null) return null;
            byte[] buf = new byte[256 * 1024];
            int n;
            while ((n = in.read(buf)) > 0) {
                outFile.write(buf, 0, n);
                copied += n;
                if (copied > max) {
                    outFile.close();
                    dest.delete();
                    return null;
                }
            }
        } catch (Exception e) {
            dest.delete();
            return null;
        }
        JSObject file = new JSObject();
        file.put("path", dest.getAbsolutePath());
        file.put("name", name);
        file.put("type", type != null ? type : "application/octet-stream");
        file.put("size", copied);
        return file;
    }

    /** The share waiting for the page (once), or nothing. */
    @PluginMethod
    public void take(PluginCall call) {
        JSObject got = pending;
        pending = null;
        call.resolve(got != null ? got : new JSObject());
    }
}
