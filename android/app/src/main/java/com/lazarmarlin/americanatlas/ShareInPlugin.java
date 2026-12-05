package com.lazarmarlin.americanatlas;

import android.content.ContentResolver;
import android.content.Intent;
import android.net.Uri;
import android.os.Parcelable;
import android.util.Base64;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.util.ArrayList;

/**
 * Things shared to the app from Android's share menu (a link from Instagram or YouTube, some text,
 * photos): kept until the page asks for them (take), and announced if the app was already open
 * ("shared"). The page then asks which chat to send them to (src/lib/share-in.ts).
 */
@CapacitorPlugin(name = "ShareIn")
public class ShareInPlugin extends Plugin {
    /** Photos bigger than this aren't read (the chat shrinks them anyway). */
    private static final int MAX_BYTES = 20 * 1024 * 1024;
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
        ContentResolver resolver = getContext().getContentResolver();
        for (Uri uri : uris) {
            if (images.length() >= 10) break;
            String type = resolver.getType(uri);
            if (type == null || !type.startsWith("image/")) continue;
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
        if (text == null && images.length() == 0) return false;
        pending = out;
        if (getActivity() != null) getActivity().setIntent(new Intent(Intent.ACTION_MAIN));
        return true;
    }

    /** The share waiting for the page (once), or nothing. */
    @PluginMethod
    public void take(PluginCall call) {
        JSObject got = pending;
        pending = null;
        call.resolve(got != null ? got : new JSObject());
    }
}
