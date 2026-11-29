// What the config files export, so config() is typed by them (H6). A declaration, so it isn't loaded as one.
declare module "@hex-js/hex" {
  interface HexConfig {
    app: typeof import("./app.ts").default;
    auth: typeof import("./auth.ts").default;
    broadcasting: typeof import("./broadcasting.ts").default;
    cache: typeof import("./cache.ts").default;
    database: typeof import("./database.ts").default;
    logging: typeof import("./logging.ts").default;
    mail: typeof import("./mail.ts").default;
    queue: typeof import("./queue.ts").default;
    session: typeof import("./session.ts").default;
  }
}

export {};
