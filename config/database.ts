import { env } from "@coven-js/coven";

// The database: the connection used unless another is named, and each connection, read from `.env`.
export default {
  default: env("DB_CONNECTION", "mysql"),
  connections: {
    mysql: {
      driver: "mysql",
      host: env("DB_HOST", "127.0.0.1"),
      port: env("DB_PORT", 3306),
      database: env("DB_DATABASE", "coven_starter"),
      username: env("DB_USERNAME", "root"),
      password: env("DB_PASSWORD", ""),
    },
  },
  // The table the migrations that have run are kept in.
  migrations: "migrations",
};
