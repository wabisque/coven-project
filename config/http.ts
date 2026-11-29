import { env } from "@hex-js/hex";

// The HTTP server (H42), as Laravel's TrustProxies and the server's own settings. Behind nginx every connection is the proxy's, so say which proxies to believe about who the
// client is and whether it came by HTTPS: TRUSTED_PROXIES=loopback (nginx on the same machine), or its address, or a list (`loopback,10.0.0.5`); `*` only if nothing but the proxy can reach
// the server. Left empty, `request.ip()` is the connection's own address — right in development, and behind a proxy wrong: the login throttle, the rate limiter and the log would see
// one client. The timeouts are milliseconds: nginx's keep-alive is 60 s, so the server's is 65 s, and `shutdown` is how long a stopping server lets requests finish.
export default {
  trustedProxies: env("TRUSTED_PROXIES", ""),
  maxBodyBytes: env("MAX_BODY_BYTES", 1_048_576),
  timeouts: {
    headers: env("HTTP_HEADERS_TIMEOUT", 66_000),
    request: env("HTTP_REQUEST_TIMEOUT", 120_000),
    keepAlive: env("HTTP_KEEP_ALIVE_TIMEOUT", 65_000),
    shutdown: env("HTTP_SHUTDOWN_TIMEOUT", 25_000),
  },
};
