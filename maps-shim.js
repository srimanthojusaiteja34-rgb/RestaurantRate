// Minimal browser shim for @googlemaps/js-api-loader (avoids inline scripts under strict CSP)
if (typeof window !== "undefined" && !window.process) {
  window.process = { env: { NODE_ENV: "production" } };
}
