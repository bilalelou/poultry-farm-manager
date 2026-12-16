package com.dajajati.app;

import android.app.DownloadManager;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.text.TextUtils;
import android.util.Base64;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.URLUtil;
import android.webkit.WebView;
import android.widget.Toast;
import androidx.activity.OnBackPressedCallback;
import androidx.core.content.FileProvider;
import com.getcapacitor.BridgeActivity;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {

    private static final String JS_BRIDGE_NAME = "DajajatiAndroid";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        configureWebView();
        configureBackNavigation();
    }

    @Override
    public void onPause() {
        super.onPause();
        CookieManager.getInstance().flush();
    }

    @Override
    public void onStop() {
        super.onStop();
        CookieManager.getInstance().flush();
    }

    private void configureWebView() {
        if (getBridge() == null || getBridge().getWebView() == null) {
            return;
        }
        WebView webView = getBridge().getWebView();

        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        cookieManager.setAcceptThirdPartyCookies(webView, true);

        webView.addJavascriptInterface(new DownloadBridge(), JS_BRIDGE_NAME);
        webView.setDownloadListener((url, userAgent, contentDisposition, mimetype, contentLength) -> {
            if (TextUtils.isEmpty(url)) {
                return;
            }
            String guessedName = URLUtil.guessFileName(url, contentDisposition, mimetype);
            if (url.startsWith("http://") || url.startsWith("https://")) {
                enqueueHttpDownload(url, userAgent, mimetype, guessedName);
            } else if (url.startsWith("blob:")) {
                fetchBlobAndSave(webView, url, guessedName, mimetype);
            } else if (url.startsWith("data:")) {
                saveDataUrl(url, guessedName, mimetype);
            }
        });
    }

    private void configureBackNavigation() {
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView webView = getBridge() != null ? getBridge().getWebView() : null;
                if (webView != null && webView.canGoBack()) {
                    String currentUrl = webView.getUrl();
                    if (currentUrl == null || !currentUrl.endsWith("/offline.html")) {
                        webView.goBack();
                        return;
                    }
                }
                setEnabled(false);
                getOnBackPressedDispatcher().onBackPressed();
                setEnabled(true);
            }
        });
    }

    private void enqueueHttpDownload(String url, String userAgent, String mimetype, String fileName) {
        try {
            DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url));
            if (!TextUtils.isEmpty(mimetype)) {
                request.setMimeType(mimetype);
            }
            String cookies = CookieManager.getInstance().getCookie(url);
            if (!TextUtils.isEmpty(cookies)) {
                request.addRequestHeader("Cookie", cookies);
            }
            if (!TextUtils.isEmpty(userAgent)) {
                request.addRequestHeader("User-Agent", userAgent);
            }
            request.setTitle(fileName);
            request.setDescription("تنزيل ملف من تطبيق دجاجتي");
            request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, sanitizeFileName(fileName));

            DownloadManager dm = (DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
            if (dm != null) {
                dm.enqueue(request);
                showToast("جاري تنزيل: " + fileName);
            }
        } catch (Exception ex) {
            showToast("تعذر تنزيل الملف");
        }
    }

    private void fetchBlobAndSave(WebView webView, String blobUrl, String fileName, String mimeType) {
        String safeUrl = JSONObject.quote(blobUrl);
        String safeFile = JSONObject.quote(sanitizeFileName(fileName));
        String safeMime = JSONObject.quote(TextUtils.isEmpty(mimeType) ? "application/octet-stream" : mimeType);
        String js = "(function(){"
            + "fetch(" + safeUrl + ")"
            + ".then(function(r){return r.blob();})"
            + ".then(function(b){"
            + "var reader=new FileReader();"
            + "reader.onloadend=function(){window." + JS_BRIDGE_NAME + ".saveBase64File(reader.result," + safeFile + ",b.type||" + safeMime + ");};"
            + "reader.readAsDataURL(b);"
            + "})"
            + ".catch(function(){window." + JS_BRIDGE_NAME + ".notifyDownloadError();});"
            + "})();";
        webView.evaluateJavascript(js, null);
    }

    private void saveDataUrl(String dataUrl, String fileName, String mimeType) {
        new DownloadBridge().saveBase64File(dataUrl, sanitizeFileName(fileName), mimeType);
    }

    private String sanitizeFileName(String name) {
        if (TextUtils.isEmpty(name)) {
            return "dajajati-export";
        }
        String cleaned = name.replaceAll("[\\\\/:*?\"<>|]", "_").trim();
        return TextUtils.isEmpty(cleaned) ? "dajajati-export" : cleaned;
    }

    private void showToast(String message) {
        runOnUiThread(() -> Toast.makeText(MainActivity.this, message, Toast.LENGTH_SHORT).show());
    }

    private class DownloadBridge {

        @JavascriptInterface
        public void notifyDownloadError() {
            showToast("تعذر تصدير الملف");
        }

        @JavascriptInterface
        public void saveBase64File(String dataUrl, String fileName, String mimeType) {
            try {
                if (TextUtils.isEmpty(dataUrl)) {
                    showToast("بيانات الملف فارغة");
                    return;
                }
                int commaIdx = dataUrl.indexOf(',');
                String base64Part = commaIdx >= 0 ? dataUrl.substring(commaIdx + 1) : dataUrl;
                byte[] bytes = Base64.decode(base64Part, Base64.DEFAULT);
                String safeName = sanitizeFileName(fileName);
                String resolvedMime = TextUtils.isEmpty(mimeType) ? "application/octet-stream" : mimeType;

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.Downloads.DISPLAY_NAME, safeName);
                    values.put(MediaStore.Downloads.MIME_TYPE, resolvedMime);
                    values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);

                    ContentResolver resolver = getContentResolver();
                    Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                    if (uri == null) {
                        showToast("تعذر حفظ الملف");
                        return;
                    }
                    try (OutputStream out = resolver.openOutputStream(uri)) {
                        if (out != null) {
                            out.write(bytes);
                        }
                    }
                    showToast("تم حفظ الملف في التنزيلات: " + safeName);
                } else {
                    File outFile = new File(getCacheDir(), safeName);
                    try (FileOutputStream fos = new FileOutputStream(outFile)) {
                        fos.write(bytes);
                    }
                    Uri contentUri = FileProvider.getUriForFile(
                        MainActivity.this,
                        getPackageName() + ".fileprovider",
                        outFile
                    );
                    Intent shareIntent = new Intent(Intent.ACTION_SEND);
                    shareIntent.setType(resolvedMime);
                    shareIntent.putExtra(Intent.EXTRA_STREAM, contentUri);
                    shareIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    runOnUiThread(() ->
                        startActivity(Intent.createChooser(shareIntent, "حفظ أو مشاركة الملف"))
                    );
                }
            } catch (Exception ex) {
                showToast("تعذر حفظ الملف");
            }
        }
    }
}
