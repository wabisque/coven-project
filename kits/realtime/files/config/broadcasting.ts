import { env } from "@coven-js/coven";

// Broadcasting, as Laravel's config/broadcasting.php: what happens in the app pushed to the pages open at the time, instead of
// the pages asking (the bell's count, first). BROADCAST_CONNECTION says where it goes: `null` pushes nothing, and the front end asks now and then instead (what a first run uses); `websockets` publishes to Coven's own WebSocket server, a process of its own
// (`npm run coven websockets:start`, as `npm run dev:all` does), which the pages connect to at `/ws` and listen on a private channel
// to, the app having signed that they may (`POST /api/broadcasting/auth`); `log` writes it to the log; `array` keeps it, for tests.
// The server's secret is APP_KEY, hashed, unless BROADCAST_SECRET says otherwise; `allowedOrigins` are the pages that may connect.
export default {
  default: env("BROADCAST_CONNECTION", "null"),
  connections: {
    websockets: {
      driver: "websockets",
      key: env("BROADCAST_KEY", "coven_starter"),
      secret: env("BROADCAST_SECRET", null),
      host: env("BROADCAST_HOST", "127.0.0.1"),
      port: env("BROADCAST_PORT", 7778),
      publishUrl: env("BROADCAST_PUBLISH_URL", null),
      path: "/ws",
      activityTimeout: env("BROADCAST_ACTIVITY_TIMEOUT", 30),
      allowedOrigins: [env("FRONTEND_URL", "http://localhost:5173")],
    },
    log: { driver: "log" },
    array: { driver: "array" },
    null: { driver: "null" },
  },
  channels: "routes/channels.ts",
};
