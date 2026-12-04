package com.lazarmarlin.americanatlas;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.InputStream;
import java.util.ArrayDeque;

/**
 * Pick a whole folder (Android's folder picker) and read the files in it: for Signal's on-device
 * backups, which are a SignalBackups folder (a "files" folder and a signal-backup-… folder per
 * snapshot), not one file. The web page's own folder picking doesn't work inside the app.
 * Used by src/lib/folder-pick.ts.
 */
@CapacitorPlugin(name = "Folder")
public class FolderPlugin extends Plugin {

    @PluginMethod
    public void pick(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        startActivityForResult(call, intent, "picked");
    }

    @ActivityCallback
    private void picked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        if (result.getResultCode() != Activity.RESULT_OK || data == null || data.getData() == null) {
            call.reject("No folder picked");
            return;
        }
        Uri tree = data.getData();
        // A big folder takes a moment to list: off the main thread.
        new Thread(() -> {
            try {
                ContentResolver resolver = getContext().getContentResolver();
                String rootId = DocumentsContract.getTreeDocumentId(tree);
                JSArray files = new JSArray();
                ArrayDeque<String[]> todo = new ArrayDeque<>();
                todo.add(new String[] { rootId, "" });
                int count = 0;
                while (!todo.isEmpty() && count < 300000) {
                    String[] dir = todo.poll();
                    Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, dir[0]);
                    try (Cursor c = resolver.query(children, new String[] {
                        DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                        DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                        DocumentsContract.Document.COLUMN_MIME_TYPE,
                        DocumentsContract.Document.COLUMN_SIZE,
                    }, null, null, null)) {
                        if (c == null) continue;
                        while (c.moveToNext()) {
                            String id = c.getString(0);
                            String name = c.getString(1);
                            String mime = c.getString(2);
                            long size = c.isNull(3) ? 0 : c.getLong(3);
                            String path = dir[1].isEmpty() ? name : dir[1] + "/" + name;
                            if (DocumentsContract.Document.MIME_TYPE_DIR.equals(mime)) {
                                todo.add(new String[] { id, path });
                            } else {
                                JSObject f = new JSObject();
                                f.put("path", path);
                                f.put("uri", DocumentsContract.buildDocumentUriUsingTree(tree, id).toString());
                                f.put("size", size);
                                files.put(f);
                                count++;
                            }
                        }
                    }
                }
                String rootName = "folder";
                try (Cursor n = resolver.query(DocumentsContract.buildDocumentUriUsingTree(tree, rootId), new String[] { DocumentsContract.Document.COLUMN_DISPLAY_NAME }, null, null, null)) {
                    if (n != null && n.moveToFirst()) rootName = n.getString(0);
                }
                JSObject ok = new JSObject();
                ok.put("name", rootName);
                ok.put("files", files);
                call.resolve(ok);
            } catch (Exception e) {
                call.reject(e.getMessage() == null ? "Couldn't read that folder" : e.getMessage());
            }
        }).start();
    }

    /** A piece of a picked file, as base64: { uri, offset, length }. */
    @PluginMethod
    public void read(PluginCall call) {
        String uri = call.getString("uri", "");
        // optLong/optInt: a JS number may arrive as an Integer, a Long or a Double.
        long offset = call.getData().optLong("offset", 0L);
        int length = call.getData().optInt("length", 4 * 1024 * 1024);
        new Thread(() -> {
            try (InputStream in = getContext().getContentResolver().openInputStream(Uri.parse(uri))) {
                if (in == null) throw new Exception("Couldn't open that file");
                long skipped = 0;
                while (skipped < offset) {
                    long n = in.skip(offset - skipped);
                    if (n <= 0) break;
                    skipped += n;
                }
                byte[] buf = new byte[Math.max(0, length)];
                int got = 0;
                while (got < buf.length) {
                    int n = in.read(buf, got, buf.length - got);
                    if (n < 0) break;
                    got += n;
                }
                JSObject ok = new JSObject();
                ok.put("data", Base64.encodeToString(buf, 0, got, Base64.NO_WRAP));
                call.resolve(ok);
            } catch (Exception e) {
                call.reject(e.getMessage() == null ? "Couldn't read that file" : e.getMessage());
            }
        }).start();
    }
}
