"use strict";

const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = Number(process.env.PORT) || 8080;
const ROOT = __dirname;

const PUBLIC_FILES = new Set([
  "/index.html",
  "/style.css",
  "/script.js",
  "/firebase.js",
  "/firebase-applet-config.json",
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
  ".ico": "image/x-icon"
};

function send(res, status, contentType, body, extraHeaders = {}) {
  res.writeHead(status, {
    "Content-Type": contentType,
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Cache-Control": "no-cache",
    ...extraHeaders
  });
  res.end(body);
}

const server = http.createServer((req, res) => {
  const reqMethod = req.method || "GET";
  if (reqMethod !== "GET" && reqMethod !== "HEAD") {
    send(res, 405, "text/plain; charset=utf-8", "Method Not Allowed", { "Cache-Control": "no-store" });
    return;
  }

  let pathname = "/";
  try {
    pathname = decodeURIComponent(new URL(req.url || "/", "http://localhost").pathname);
  } catch (_) {
    send(res, 400, "text/plain; charset=utf-8", "Bad Request", { "Cache-Control": "no-store" });
    return;
  }

  if (pathname === "/favicon.ico") {
    pathname = "/assets/icon-192.png";
  }

  if (pathname === "/") pathname = "/index.html";

  const isAllowedAsset =
    pathname.startsWith("/assets/") &&
    /^\/assets\/[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp|svg)$/i.test(pathname);

  if (!PUBLIC_FILES.has(pathname) && !isAllowedAsset) {
    send(res, 404, "text/plain; charset=utf-8", "Not Found", { "Cache-Control": "no-store" });
    return;
  }

  const filePath = path.resolve(ROOT, "." + pathname);
  if (!filePath.startsWith(ROOT + path.sep)) {
    send(res, 403, "text/plain; charset=utf-8", "Forbidden", { "Cache-Control": "no-store" });
    return;
  }

  fs.readFile(filePath, (err, data) => {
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
    } else if (isAllowedAsset) {
      extraHeaders["Cache-Control"] = "public, max-age=86400";
    } else {
      extraHeaders["Cache-Control"] = "no-cache";
    }

    if (reqMethod === "HEAD") {
      res.writeHead(200, {
        "Content-Type": mime,
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "strict-origin-when-cross-origin",
        ...extraHeaders
      });
      res.end();
      return;
    }
    send(res, 200, mime, data, extraHeaders);
  });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Food Rate serving on port ${PORT}`);
});
