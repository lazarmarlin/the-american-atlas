package com.lazarmarlin.americanatlas;

import android.Manifest;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.os.Bundle;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebView;
import androidx.core.content.ContextCompat;
import androidx.lifecycle.Lifecycle;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;
import com.getcapacitor.WebViewListener;
import java.util.Arrays;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(MessageWatchPlugin.class);
        registerPlugin(SpeechPlugin.class);
        registerPlugin(TrackNotePlugin.class);
        registerPlugin(ApkUpdaterPlugin.class);
        registerPlugin(PhotoLibraryPlugin.class);
        registerPlugin(PowerPlugin.class);
        registerPlugin(WidgetPlugin.class);
        registerPlugin(GalleryPlugin.class);
        registerPlugin(MicPlugin.class);
        registerPlugin(RealArPlugin.class);
        registerPlugin(FolderPlugin.class);
        registerPlugin(ShareInPlugin.class);
        registerPlugin(HapticPlugin.class);
        registerPlugin(NowPlayingPlugin.class);
        super.onCreate(savedInstanceState);
        // The web view asks again for the microphone even after this app was
        // allowed to use it, and that second ask always fails. If the app
        // already has the microphone, hand it straight to the page.
        WebView web = getBridge().getWebView();
        web.setWebChromeClient(new BridgeWebChromeClient(getBridge()) {
            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                String[] resources = request.getResources();
                boolean audio = Arrays.asList(resources).contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE);
                boolean video = Arrays.asList(resources).contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE);
                boolean already = ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED;
                if (audio && !video && already) {
                    request.grant(resources);
                    return;
                }
                super.onPermissionRequest(request);
            }
        });
        // Android may close the web view's own process to free memory, most
        // often while the app is in the background. Left unhandled, Android
        // then kills the whole app, the location service included, so tracking
        // stopped until the app was opened again. Handle it instead: rebuild
        // the screen if it's showing, otherwise close just the screen and let
        // the location service keep running (it logs every fix, and the app
        // catches up when it's opened).
        getBridge().addWebViewListener(new WebViewListener() {
            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                runOnUiThread(() -> {
                    if (isFinishing() || isDestroyed()) return;
                    if (getLifecycle().getCurrentState().isAtLeast(Lifecycle.State.STARTED)) recreate();
                    else finish();
                });
                return true;
            }
        });
    }

    /**
     * Coming back to the app, Android shows the screen's own background for a moment before the page
     * draws again. That was the dark color the app starts with (capacitor.config.ts), so a light page
     * (an open chat) flashed dark for half a second. Going to the background, take the page's color,
     * so what shows for that moment is the page's own.
     */
    @Override
    public void onPause() {
        super.onPause();
        try {
            WebView web = getBridge().getWebView();
            web.evaluateJavascript(
                "(function(){var s=function(e){return e?getComputedStyle(e).backgroundColor:''};var c=s(document.body);if(!c||/rgba\\(.*,\\s*0\\)$/.test(c))c=s(document.documentElement);return c||''})()",
                value -> runOnUiThread(() -> keepColor(web, value)));
        } catch (Throwable ignored) {
            // No page yet: nothing to match.
        }
    }

    private void keepColor(WebView web, String value) {
        if (value == null || isFinishing() || isDestroyed()) return;
        java.util.regex.Matcher m = java.util.regex.Pattern
            .compile("rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)(?:,\\s*([\\d.]+))?\\)")
            .matcher(value);
        if (!m.find()) return;
        // See-through (the camera's showing behind the page): leave it.
        if (m.group(4) != null && Float.parseFloat(m.group(4)) < 0.99f) return;
        int color = Color.rgb(Integer.parseInt(m.group(1)), Integer.parseInt(m.group(2)), Integer.parseInt(m.group(3)));
        web.setBackgroundColor(color);
        getWindow().setBackgroundDrawable(new ColorDrawable(color));
    }
}
