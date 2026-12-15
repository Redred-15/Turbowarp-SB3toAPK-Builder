package com.ink.apkbuilder;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.IOException;

/**
 * 承载 scratch-gui embed 页面的 WebView 壳。
 *
 * 页面和作品都在 apk 的 assets/embed/ 里，但不用 file:// 打开 —— 那样 embed.js 去 fetch 作品
 * 会被判成跨域（真机报 "A cross-origin error was thrown"）。这里起一个只监听 127.0.0.1 的
 * 静态文件服务，页面和作品同源，顺带拿到 secure context。
 */
public class MainActivity extends Activity {

    /**
     * 由打包器在构建时写入的播放参数，拼在 embed.html 的查询串后面。
     * 目前包含 size=宽x高 和 addons=id1,id2（addons 参数即便为空也必须存在才会启用插件系统）。
     */
    private static final String PLAYER_OPTIONS = "";

    private WebView webView;
    private AssetHttpServer server;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // 全屏沉浸，去掉状态栏占用
        requestWindowFeature(Window.FEATURE_NO_TITLE);
        getWindow().setFlags(
                WindowManager.LayoutParams.FLAG_FULLSCREEN,
                WindowManager.LayoutParams.FLAG_FULLSCREEN);
        hideSystemUi();

        webView = new WebView(this);
        setContentView(webView);

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setJavaScriptCanOpenWindowsAutomatically(true);

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                // 只允许在本机回环服务里跳转
                String url = request.getUrl().toString();
                return !url.startsWith("http://127.0.0.1:");
            }
        });
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                // 摄像头 / 麦克风：AR、视频侦测类作品需要
                runOnUiThread(() -> request.grant(request.getResources()));
            }
        });

        try {
            server = new AssetHttpServer(getAssets(), "embed");
            server.start();
            // embed.js 会把非 http/https/data 开头的 project_url 强行拼上 https://，
            // 所以这里必须给出完整地址（同源的 127.0.0.1:<port>）。
            String projectUrl = server.baseUrl() + "project.sb3";
            String url = server.baseUrl() + "embed.html"
                    + "?project_url=" + java.net.URLEncoder.encode(projectUrl, "UTF-8")
                    + "&autoplay=true"
                    + (PLAYER_OPTIONS.isEmpty() ? "" : "&" + PLAYER_OPTIONS);
            android.util.Log.i("InkAPK", "loading " + url);
            webView.loadUrl(url);
        } catch (IOException e) {
            // 起服务失败时退回到 file:// 方案，至少能显示错误页
            webView.loadUrl("file:///android_asset/embed/embed.html");
        }
    }

    private void hideSystemUi() {
        getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                        | View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onDestroy() {
        if (server != null) {
            server.stop();
            server = null;
        }
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
