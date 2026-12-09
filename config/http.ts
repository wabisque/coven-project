import { fileURLToPath } from "node:url";
import { env } from "@coven-js/coven";

// The HTTP server, as Laravel's TrustProxies and the server's own settings. Behind nginx every connection is the proxy's, so say which proxies to believe about who the
// client is and whether it came by HTTPS: TRUSTED_PROXIES=loopback (nginx on the same machine), or its address, or a list (`loopback,10.0.0.5`); `*` only if nothing but the proxy can reach
// the server. Left empty, `request.ip()` is the connection's own address — right in development, and behind a proxy wrong: the login throttle, the rate limiter and the log would see
// one client. The timeouts are milliseconds: nginx's keep-alive is 60 s, so the server's is 65 s, and `shutdown` is how long a stopping server lets requests finish.
//
// `uploads` is what a form with files (multipart/form-data) may be: `maxBytes` the whole request, files included (nginx's `client_max_body_size` is set to match in deploy/nginx.conf, if you
// have the Deployment option) — a visitor who isn't signed in can send up to this much before the app refuses them, so keep it as small as your biggest upload; `memoryBytes` the most a file may
// be to be held in memory (a larger one is written to a temporary file as it arrives); `maxFiles` how many one request may carry. The temporary files are in storage/framework/tmp, on the
// app's own disk (a server's /tmp can be memory), and are removed when the request has been answered: keep a file with `file.store()` in the action that gets it.
export default {
  trustedProxies: env("TRUSTED_PROXIES", ""),
  maxBodyBytes: env("MAX_BODY_BYTES", 1_048_576),
  uploads: {
    maxBytes: env("UPLOAD_MAX_BYTES", 20 * 1_048_576),
    memoryBytes: env("UPLOAD_MEMORY_BYTES", 1_048_576),
    maxFiles: env("UPLOAD_MAX_FILES", 20),
    tempPath: fileURLToPath(new URL("../storage/framework/tmp", import.meta.url)),
  },
  timeouts: {
    headers: env("HTTP_HEADERS_TIMEOUT", 66_000),
    request: env("HTTP_REQUEST_TIMEOUT", 120_000),
    keepAlive: env("HTTP_KEEP_ALIVE_TIMEOUT", 65_000),
    shutdown: env("HTTP_SHUTDOWN_TIMEOUT", 25_000),
  },
};
