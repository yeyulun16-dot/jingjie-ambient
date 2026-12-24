package app.jingjie.ambient;

import android.app.Activity;
import android.content.*;
import android.graphics.*;
import android.net.Uri;
import android.os.*;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import java.io.*;
import java.lang.ref.WeakReference;
import java.nio.charset.StandardCharsets;

public final class MainActivity extends Activity {
    private static final String ORIGIN = "https://appassets.androidplatform.net/";
    private static final int PICK = 21, SAVE = 22;
    private static WeakReference<MainActivity> active = new WeakReference<>(null);
    private WebView web;
    private ValueCallback<Uri[]> selection;
    private String export;

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        active = new WeakReference<>(this);
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.rgb(11, 12, 14));
        web = new WebView(this);
        web.setBackgroundColor(Color.TRANSPARENT);
        root.addView(web, new FrameLayout.LayoutParams(-1, -1));
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener((v, insets) -> {
                Insets safe = insets.getInsets(WindowInsets.Type.systemBars()
                        | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(safe.left, safe.top, safe.right, safe.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        setContentView(root);
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(0, this::handleBack);
        }

        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setBlockNetworkLoads(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !request.getUrl().toString().equals(ORIGIN + "index.html");
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String path = uri.getPath();
                if (uri.toString().startsWith(ORIGIN) && path != null &&
                        path.matches("/(index[.]html|app-icon[.]png|favicon[.]ico|(assets|scenes)/[A-Za-z0-9_.-]+)")) {
                    String ext = path.substring(path.lastIndexOf('.') + 1);
                    String mime = "js".equals(ext) ? "application/javascript"
                            : "css".equals(ext) ? "text/css" : MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
                    try {
                        return new WebResourceResponse(mime, mime != null && mime.startsWith("image/") ? null : "UTF-8",
                                getAssets().open(path.substring(1)));
                    } catch (IOException ignored) { }
                }
                return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", null, null);
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> result, FileChooserParams params) {
                if (selection != null) selection.onReceiveValue(null);
                selection = result;
                boolean photo = String.join(",", params.getAcceptTypes()).contains("image");
                Intent open = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                        .setType(photo ? "image/*" : "*/*");
                try { startActivityForResult(open, PICK); }
                catch (ActivityNotFoundException e) { selection = null; return false; }
                return true;
            }
        });
        web.addJavascriptInterface(new Host(), "JingjieHost");
        web.loadUrl(ORIGIN + "index.html");
    }

    private final class Host {
        @JavascriptInterface public void sheetFeedback() {
            runOnUiThread(() -> {
                if (!isDestroyed()) web.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY);
            });
        }

        @JavascriptInterface public void update(boolean playing, String title) {
            runOnUiThread(() -> {
                if (isDestroyed() || isFinishing()) return;
                if (!playing) {
                    PlaybackService.pauseFromPage();
                    return;
                }
                Intent service = new Intent(MainActivity.this, PlaybackService.class).putExtra("title", title);
                try { startForegroundService(service); }
                catch (IllegalStateException denied) {
                    sendPlayback(false);
                    toast("请返回静界后再开始播放");
                }
            });
        }

        @JavascriptInterface public void saveJson(String filename, String json) {
            runOnUiThread(() -> {
                if (export != null || isDestroyed() || json == null) return;
                if (json.getBytes(StandardCharsets.UTF_8).length > 33554432) {
                    toast("备份超过 32 MB，请减少数据后再试");
                    return;
                }
                export = json;
                Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                        .setType("application/json").putExtra(Intent.EXTRA_TITLE, filename);
                try { startActivityForResult(intent, SAVE); }
                catch (ActivityNotFoundException e) { export = null; toast("未找到文件管理器"); }
            });
        }
    }

    @Override protected void onActivityResult(int code, int result, Intent intent) {
        super.onActivityResult(code, result, intent);
        Uri uri = result == RESULT_OK && intent != null ? intent.getData() : null;
        if (uri != null && !"content".equals(uri.getScheme())) uri = null;
        if (code == PICK && selection != null) {
            selection.onReceiveValue(uri == null ? null : new Uri[]{uri});
            selection = null;
        } else if (code == SAVE) {
            final String data = export;
            export = null;
            final Uri destination = uri;
            if (destination == null || data == null) return;
            new Thread(() -> {
                try (OutputStream out = getContentResolver().openOutputStream(destination, "wt")) {
                    if (out == null) throw new IOException();
                    out.write(data.getBytes(StandardCharsets.UTF_8));
                } catch (IOException | RuntimeException e) { toast("备份保存失败"); return; }
                toast("备份已保存");
            }).start();
        }
    }

    private void toast(String message) {
        runOnUiThread(() -> Toast.makeText(getApplicationContext(), message, Toast.LENGTH_SHORT).show());
    }

    static void sendPlayback(boolean playing) {
        MainActivity activity = active.get();
        if (activity != null && !activity.isDestroyed()) {
            activity.web.evaluateJavascript("window.dispatchEvent(new CustomEvent('jingjie-play',{detail:" + playing + "}))", null);
        }
    }

    private void handleBack() {
        web.evaluateJavascript("window.jingjieBack?.() === true", handled -> {
            if (!"true".equals(handled)) moveTaskToBack(true);
        });
    }

    @Override public void onBackPressed() { handleBack(); }

    @Override protected void onDestroy() {
        if (active.get() == this) {
            active.clear();
            stopService(new Intent(this, PlaybackService.class));
        }
        if (selection != null) selection.onReceiveValue(null);
        ((ViewGroup)web.getParent()).removeView(web);
        web.destroy();
        super.onDestroy();
    }
}
