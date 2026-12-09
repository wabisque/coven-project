// What the config files export, so config() is typed by them. A declaration, so it isn't loaded as one: add a line here for each config file you add.
declare module "@coven-js/coven" {
  interface CovenConfig {
    app: typeof import("./app.ts").default;
    cache: typeof import("./cache.ts").default;
    cors: typeof import("./cors.ts").default;
    database: typeof import("./database.ts").default;
    filesystems: typeof import("./filesystems.ts").default;
    health: typeof import("./health.ts").default;
    http: typeof import("./http.ts").default;
    logging: typeof import("./logging.ts").default;
    mail: typeof import("./mail.ts").default;
    queue: typeof import("./queue.ts").default;
    security: typeof import("./security.ts").default;
    session: typeof import("./session.ts").default;
    view: typeof import("./view.ts").default;
    // @coven:config
  }
}

export {};
