// What the config files export, so config() is typed by them (H6). A declaration, so it isn't loaded as one.
declare module "@hex-js/hex" {
  interface HexConfig {
    app: typeof import("./app.ts").default;
    auth: typeof import("./auth.ts").default;
    broadcasting: typeof import("./broadcasting.ts").default;
    backup: typeof import("./backup.ts").default;
    cache: typeof import("./cache.ts").default;
    cors: typeof import("./cors.ts").default;
    exports: typeof import("./exports.ts").default;
    health: typeof import("./health.ts").default;
    http: typeof import("./http.ts").default;
    database: typeof import("./database.ts").default;
    logging: typeof import("./logging.ts").default;
    mail: typeof import("./mail.ts").default;
    pdf: typeof import("./pdf.ts").default;
    queue: typeof import("./queue.ts").default;
    security: typeof import("./security.ts").default;
    session: typeof import("./session.ts").default;
  }
}

export {};
