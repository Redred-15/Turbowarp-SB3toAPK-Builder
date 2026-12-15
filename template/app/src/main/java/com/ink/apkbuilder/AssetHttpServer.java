package com.ink.apkbuilder;

import android.content.res.AssetManager;

import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * 极简静态文件服务器：把 apk 里的 assets/<root>/ 通过 http://127.0.0.1:<port>/ 暴露出去。
 *
 * 为什么需要它：WebView 用 file:// 打开页面时，embed.js 去 fetch 作品会被判定为跨域并失败
 * （真机上报 "A cross-origin error was thrown"）。起一个只监听回环地址的 HTTP 服务，
 * 页面和作品就同源了，顺带还能拿到 secure context（SharedArrayBuffer 等）。
 */
public class AssetHttpServer {

    private static final Map<String, String> MIME = new HashMap<>();

    static {
        MIME.put("html", "text/html; charset=utf-8");
        MIME.put("js", "application/javascript; charset=utf-8");
        MIME.put("mjs", "application/javascript; charset=utf-8");
        MIME.put("css", "text/css; charset=utf-8");
        MIME.put("json", "application/json; charset=utf-8");
        MIME.put("webmanifest", "application/manifest+json");
        MIME.put("svg", "image/svg+xml");
        MIME.put("png", "image/png");
        MIME.put("jpg", "image/jpeg");
        MIME.put("jpeg", "image/jpeg");
        MIME.put("gif", "image/gif");
        MIME.put("ico", "image/x-icon");
        MIME.put("wav", "audio/wav");
        MIME.put("mp3", "audio/mpeg");
        MIME.put("woff", "font/woff");
        MIME.put("woff2", "font/woff2");
        MIME.put("ttf", "font/ttf");
        MIME.put("wasm", "application/wasm");
        MIME.put("hex", "application/octet-stream");
        MIME.put("sb3", "application/octet-stream");
        MIME.put("map", "application/json");
    }

    private final AssetManager assets;
    private final String root;
    private final ExecutorService pool = Executors.newFixedThreadPool(4);
    private ServerSocket socket;
    private volatile boolean running;

    public AssetHttpServer(AssetManager assets, String root) {
        this.assets = assets;
        this.root = root;
    }

    public void start() throws IOException {
        socket = new ServerSocket(0, 16, InetAddress.getByName("127.0.0.1"));
        running = true;
        Thread accept = new Thread(() -> {
            while (running) {
                try {
                    final Socket client = socket.accept();
                    pool.submit(() -> handle(client));
                } catch (IOException e) {
                    if (running) {
                        // 端口被关闭时会走到这里，忽略
                        e.printStackTrace();
                    }
                }
            }
        }, "asset-http-accept");
        accept.setDaemon(true);
        accept.start();
    }

    public int getPort() {
        return socket.getLocalPort();
    }

    public void stop() {
        running = false;
        try {
            if (socket != null) socket.close();
        } catch (IOException ignored) {
        }
        pool.shutdownNow();
    }

    public String baseUrl() {
        return "http://127.0.0.1:" + getPort() + "/";
    }

    private void handle(Socket client) {
        try (Socket s = client) {
            s.setSoTimeout(15000);
            BufferedReader reader = new BufferedReader(new InputStreamReader(s.getInputStream(), StandardCharsets.ISO_8859_1));
            String requestLine = reader.readLine();
            if (requestLine == null) return;

            // 读掉请求头，直到空行
            String line;
            while ((line = reader.readLine()) != null && !line.isEmpty()) {
                // 忽略请求头内容
            }

            String[] parts = requestLine.split(" ");
            if (parts.length < 2) return;
            String method = parts[0];
            String rawPath = parts[1];
            if (!"GET".equals(method) && !"HEAD".equals(method)) {
                writeResponse(s.getOutputStream(), 405, "text/plain", "Method Not Allowed".getBytes(StandardCharsets.UTF_8), false);
                return;
            }

            int q = rawPath.indexOf('?');
            if (q >= 0) rawPath = rawPath.substring(0, q);
            if (rawPath.startsWith("/")) rawPath = rawPath.substring(1);
            String path = URLDecoder.decode(rawPath, "UTF-8");
            if (path.isEmpty()) path = "embed.html";

            byte[] body = readAsset(path);
            if (body == null) {
                writeResponse(s.getOutputStream(), 404, "text/plain; charset=utf-8",
                        ("Not found: " + path).getBytes(StandardCharsets.UTF_8), "HEAD".equals(method));
                return;
            }
            String ext = path.contains(".") ? path.substring(path.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT) : "";
            String type = MIME.containsKey(ext) ? MIME.get(ext) : "application/octet-stream";
            writeResponse(s.getOutputStream(), 200, type, body, "HEAD".equals(method));
        } catch (IOException e) {
            // 连接异常（页面取消请求等）直接丢弃
        }
    }

    private byte[] readAsset(String path) {
        // 防止目录穿越
        if (path.contains("..")) return null;
        String full = root + "/" + path;
        try (InputStream in = assets.open(full)) {
            ByteArrayOutputStream out = new ByteArrayOutputStream(Math.max(4096, in.available()));
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            return out.toByteArray();
        } catch (IOException e) {
            return null;
        }
    }

    private void writeResponse(OutputStream out, int status, String type, byte[] body, boolean headOnly) throws IOException {
        StringBuilder header = new StringBuilder();
        header.append("HTTP/1.1 ").append(status).append(status == 200 ? " OK" : " Error").append("\r\n");
        header.append("Content-Type: ").append(type).append("\r\n");
        header.append("Content-Length: ").append(body.length).append("\r\n");
        header.append("Cache-Control: no-cache\r\n");
        header.append("Access-Control-Allow-Origin: *\r\n");
        header.append("Connection: close\r\n\r\n");
        out.write(header.toString().getBytes(StandardCharsets.ISO_8859_1));
        if (!headOnly) out.write(body);
        out.flush();
    }
}
