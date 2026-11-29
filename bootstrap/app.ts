import { fileURLToPath } from "node:url";
import {
  Application,
  AuthServiceProvider,
  BackupServiceProvider,
  BroadcastServiceProvider,
  CacheServiceProvider,
  DatabaseServiceProvider,
  HealthServiceProvider,
  LogServiceProvider,
  MailServiceProvider,
  NotificationServiceProvider,
  QueueServiceProvider,
  RoutingServiceProvider,
  ScheduleServiceProvider,
  SessionServiceProvider,
} from "@hex-js/hex";
import ErrorServiceProvider from "#app/Providers/ErrorServiceProvider";
import AppEventServiceProvider from "#app/Providers/AppEventServiceProvider";
import AppServiceProvider from "#app/Providers/AppServiceProvider";
import RouteServiceProvider from "#app/Providers/RouteServiceProvider";

// Makes Ledger's API, as Laravel's bootstrap/app.php does: the app, its base path this project's folder (where
// `.env` and config/ are), and its providers. server.ts serves it, hex.ts runs its commands, and each test
// file makes its own.
export function createApp(): Application {
  return new Application({
    basePath: fileURLToPath(new URL("..", import.meta.url)),
    providers: [
      LogServiceProvider,
      ErrorServiceProvider,
      QueueServiceProvider,
      ScheduleServiceProvider,
      RoutingServiceProvider,
      DatabaseServiceProvider,
      SessionServiceProvider,
      CacheServiceProvider,
      AuthServiceProvider,
      MailServiceProvider,
      NotificationServiceProvider,
      BroadcastServiceProvider,
      BackupServiceProvider,
      HealthServiceProvider,
      AppEventServiceProvider,
      AppServiceProvider,
      RouteServiceProvider,
    ],
  });
}
