"use strict";

const http = require("http");
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

const PORT = Number(process.env.PORT) || 8080;
const ROOT = __dirname;

const PUBLIC_FILES = new Set([
  "/index.html",
  "/style.css",
  "/script.js",
  "/firebase.js",
  "/manifest.json",
  "/sw.js",
  "/offline.html"
]);

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".apk": "application/vnd.android.package-archive"
};

const ASSET_LINKS_JSON = JSON.stringify([
  {
    relation: ["delegate_permission/common.handle_all_urls"],
    target: {
      namespace: "android_app",
      package_name: "app.dineflow.restaurant",
      sha256_cert_fingerprints: [
        "97:4A:C0:95:18:89:95:2A:B1:93:A8:58:01:CA:2A:6F:AA:99:DC:29:15:E2:B1:9F:02:3E:6C:83:94:22:6F:9F"
      ]
    }
  }
], null, 2);

const COMPRESSIBLE_EXTS = new Set([".html", ".css", ".js", ".mjs", ".json", ".svg"]);
const fileCache = new Map();

function loadCachedAsset(filePath, callback) {
  const cached = fileCache.get(filePath);
  if (cached) {
    callback(null, cached);
    return;
  }
  fs.readFile(filePath, (err, raw) => {
    if (err) {
      callback(err);
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    const shouldGzip = COMPRESSIBLE_EXTS.has(ext) && raw.length >= 1024;
    if (!shouldGzip) {
      const entry = { raw, gzip: null };
      fileCache.set(filePath, entry);
      callback(null, entry);
      return;
    }
    zlib.gzip(raw, { level: 6 }, (gzErr, gzBuf) => {
      const entry = {
        raw,
        gzip: !gzErr && gzBuf && gzBuf.length < raw.length ? gzBuf : null
      };
      fileCache.set(filePath, entry);
      callback(null, entry);
    });
  });
}

const CSP_POLICY = [
  "default-src 'self'",
  "script-src 'self' https://www.gstatic.com https://unpkg.com https://cdnjs.cloudflare.com https://apis.google.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: blob: https:",
  "connect-src 'self' https://*.googleapis.com https://*.firebaseio.com https://*.firebaseapp.com https://*.gstatic.com wss://*.firebaseio.com",
  "frame-src 'self' https://majestic-text-p4flp.firebaseapp.com https://accounts.google.com",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "upgrade-insecure-requests"
].join("; ");

const BASE_SECURITY_HEADERS = {
  "Content-Security-Policy": CSP_POLICY,
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(self), geolocation=(), microphone=(), payment=(), usb=(), magnetometer=(), gyroscope=(), accelerometer=()",
  "Cross-Origin-Opener-Policy": "same-origin-allow-popups",
  "Cross-Origin-Resource-Policy": "same-origin",
  "X-Permitted-Cross-Domain-Policies": "none"
};

function send(res, status, contentType, body, extraHeaders = {}) {
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(String(body), "utf8");
  res.writeHead(status, {
    ...BASE_SECURITY_HEADERS,
    "Content-Type": contentType,
    "Content-Length": String(buf.length),
    "Cache-Control": "no-cache",
    ...extraHeaders
  });
  res.end(buf);
}

const server = http.createServer((req, res) => {
  const reqMethod = req.method || "GET";
  if (reqMethod !== "GET" && reqMethod !== "HEAD") {
    send(res, 405, "text/plain; charset=utf-8", "Method Not Allowed", { "Cache-Control": "no-store" });
    return;
  }

  const rawUrl = req.url || "/";
  if (rawUrl.length > 4096) {
    send(res, 414, "text/plain; charset=utf-8", "URI Too Long", { "Cache-Control": "no-store" });
    return;
  }

  let pathname = "/";
  try {
    pathname = decodeURIComponent(new URL(rawUrl, "http://localhost").pathname);
  } catch (_) {
    send(res, 400, "text/plain; charset=utf-8", "Bad Request", { "Cache-Control": "no-store" });
    return;
  }

  if (pathname.includes("\0") || pathname.includes("..")) {
    send(res, 400, "text/plain; charset=utf-8", "Bad Request", { "Cache-Control": "no-store" });
    return;
  }

  if (pathname === "/.well-known/assetlinks.json") {
    const buf = Buffer.from(ASSET_LINKS_JSON, "utf8");
    const extra = {
      "Cross-Origin-Resource-Policy": "cross-origin",
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "public, max-age=3600"
    };
    if (reqMethod === "HEAD") {
      res.writeHead(200, {
        ...BASE_SECURITY_HEADERS,
        "Content-Type": "application/json; charset=utf-8",
        "Content-Length": String(buf.length),
        ...extra
      });
      res.end();
      return;
    }
    send(res, 200, "application/json; charset=utf-8", buf, extra);
    return;
  }

  if (pathname === "/favicon.ico") {
    pathname = "/assets/dineflow-cloche-192.png";
  }

  if (pathname === "/") pathname = "/index.html";

  const isAllowedAsset =
    pathname.startsWith("/assets/") &&
    /^\/assets\/[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp|svg)$/i.test(pathname);
  const isApkDownload = pathname === "/download/DineFlow.apk";

  if (!PUBLIC_FILES.has(pathname) && !isAllowedAsset && !isApkDownload) {
    send(res, 404, "text/plain; charset=utf-8", "Not Found", { "Cache-Control": "no-store" });
    return;
  }

  const filePath = path.resolve(ROOT, "." + pathname);
  if (!filePath.startsWith(ROOT + path.sep)) {
    send(res, 403, "text/plain; charset=utf-8", "Forbidden", { "Cache-Control": "no-store" });
    return;
  }

  loadCachedAsset(filePath, (err, entry) => {
    if (err) {
      send(
        res,
        err.code === "ENOENT" ? 404 : 500,
        "text/plain; charset=utf-8",
        err.code === "ENOENT" ? "Not Found" : "Internal Error",
        { "Cache-Control": "no-store" }
      );
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    let mime = MIME_TYPES[ext] || "application/octet-stream";
    const extraHeaders = {};

    if (pathname === "/manifest.json") {
      mime = "application/manifest+json; charset=utf-8";
      extraHeaders["Cache-Control"] = "no-cache, must-revalidate";
    } else if (pathname === "/sw.js") {
      extraHeaders["Service-Worker-Allowed"] = "/";
      extraHeaders["Cache-Control"] = "no-cache, no-store, must-revalidate";
    } else if (isApkDownload) {
      mime = "application/vnd.android.package-archive";
      extraHeaders["Content-Disposition"] = 'attachment; filename="DineFlow.apk"';
      extraHeaders["Cache-Control"] = "no-cache, must-revalidate";
    } else if (isAllowedAsset) {
      extraHeaders["Cache-Control"] = "public, max-age=86400";
    } else if (pathname === "/style.css" || pathname === "/script.js" || pathname === "/firebase.js") {
      extraHeaders["Cache-Control"] = rawUrl.includes("?v=") ? "public, max-age=86400" : "no-cache, must-revalidate";
    } else {
      extraHeaders["Cache-Control"] = "no-cache, must-revalidate";
    }

    const acceptEncoding = String(req.headers["accept-encoding"] || "");
    const useGzip = Boolean(entry.gzip && /\bgzip\b/i.test(acceptEncoding));
    const payload = useGzip ? entry.gzip : entry.raw;
    if (entry.gzip) {
      extraHeaders["Vary"] = "Accept-Encoding";
    }
    if (useGzip) {
      extraHeaders["Content-Encoding"] = "gzip";
    }

    if (reqMethod === "HEAD") {
      res.writeHead(200, {
        ...BASE_SECURITY_HEADERS,
        "Content-Type": mime,
        "Content-Length": String(payload.length),
        ...extraHeaders
      });
      res.end();
      return;
    }
    send(res, 200, mime, payload, extraHeaders);
  });
});

server.headersTimeout = 15000;
server.requestTimeout = 30000;
server.keepAliveTimeout = 5000;

server.listen(PORT, "0.0.0.0", () => {
  console.log(`DineFlow serving on port ${PORT}`);
});
